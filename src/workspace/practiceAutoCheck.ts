/**
 * Task auto-check engine for BridgeLab's simulated practice terminal.
 *
 * Evaluates either:
 * 1. An explicit `task.check_command` set by the instructor:
 *    - `file:~/.ssh/id_ed25519.pub`  (virtual file exists)
 *    - `dir:~/lab`                   (virtual directory exists)
 *    - `output:hello`                (command exited 0 and output contains text)
 *    - `command:ssh-keygen` or `ssh-keygen` (command exited 0 and matches tokens)
 * 2. Or inferred backticked/known Linux commands in the task title/instructions
 *    (only for supported practice commands — never fabricates a pass).
 */
import type { TaskRow } from '../lib/database.types'
import {
  resolveVirtualPath,
  SUPPORTED_PRACTICE_COMMANDS,
  type PracticeCommandResult,
  type PracticeShellState,
} from './practiceShell'

export type TaskAutoCheckRule =
  | {
      kind: 'file'
      target: string
      label: string
      source: 'explicit' | 'inferred'
    }
  | {
      kind: 'dir'
      target: string
      label: string
      source: 'explicit' | 'inferred'
    }
  | {
      kind: 'output'
      substring: string
      label: string
      source: 'explicit'
    }
  | {
      kind: 'command'
      expectedTokens: string[]
      label: string
      source: 'explicit' | 'inferred'
    }

const SUPPORTED_SET = new Set<string>(SUPPORTED_PRACTICE_COMMANDS)

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function parseExplicitRule(rawRule: string): TaskAutoCheckRule | null {
  const trimmed = rawRule.trim()
  if (!trimmed) return null

  const lower = trimmed.toLowerCase()
  if (lower.startsWith('file:')) {
    const target = trimmed.slice('file:'.length).trim()
    if (!target) return null
    return {
      kind: 'file',
      target,
      label: `Create file ${target}`,
      source: 'explicit',
    }
  }

  if (lower.startsWith('dir:')) {
    const target = trimmed.slice('dir:'.length).trim()
    if (!target) return null
    return {
      kind: 'dir',
      target,
      label: `Create folder ${target}`,
      source: 'explicit',
    }
  }

  if (lower.startsWith('output:')) {
    const substring = trimmed.slice('output:'.length).trim()
    if (!substring) return null
    return {
      kind: 'output',
      substring,
      label: `Output contains "${substring}"`,
      source: 'explicit',
    }
  }

  const commandSpec = lower.startsWith('command:')
    ? trimmed.slice('command:'.length).trim()
    : trimmed

  const tokens = normalizeWhitespace(commandSpec)
    .split(' ')
    .map((t) => t.replace(/^['"]|['"]$/g, ''))
    .filter(Boolean)

  if (tokens.length === 0) return null

  return {
    kind: 'command',
    expectedTokens: tokens,
    label: `Run ${normalizeWhitespace(commandSpec)}`,
    source: 'explicit',
  }
}

function inferRuleFromTaskText(task: Pick<TaskRow, 'title' | 'instructions'>): TaskAutoCheckRule | null {
  const combined = `${task.title}\n${task.instructions}`

  // Prefer explicit backticked commands like `ssh-keygen`, `ls -la`, `pwd`, `mkdir lab`
  const backtickMatches = combined.matchAll(/`([^`\n]{2,80})`/g)
  for (const match of backtickMatches) {
    const snippet = normalizeWhitespace(match[1] ?? '')
    if (!snippet) continue
    const tokens = snippet.split(' ').filter(Boolean)
    const base = tokens[0]?.toLowerCase() ?? ''
    if (SUPPORTED_SET.has(base) && base !== 'help' && base !== 'clear') {
      return {
        kind: 'command',
        expectedTokens: tokens,
        label: `Run ${snippet}`,
        source: 'inferred',
      }
    }
  }

  // Fallback for unmistakable SSH keygen tasks even without backticks
  if (/\bssh-keygen\b/i.test(combined)) {
    return {
      kind: 'command',
      expectedTokens: ['ssh-keygen'],
      label: 'Run ssh-keygen',
      source: 'inferred',
    }
  }

  return null
}

export function resolveTaskAutoCheckRule(
  task: Pick<TaskRow, 'title' | 'instructions' | 'check_command'>,
): TaskAutoCheckRule | null {
  const explicit = parseExplicitRule(task.check_command ?? '')
  if (explicit) return explicit
  return inferRuleFromTaskText(task)
}

export function evaluateTaskAutoCheck(
  rule: TaskAutoCheckRule,
  result: PracticeCommandResult,
): boolean {
  if (result.exitCode !== 0) {
    return false
  }

  const state: PracticeShellState = result.nextState

  if (rule.kind === 'file') {
    const abs = resolveVirtualPath(rule.target, state.cwd, state.home)
    return state.fs[abs]?.type === 'file'
  }

  if (rule.kind === 'dir') {
    const abs = resolveVirtualPath(rule.target, state.cwd, state.home)
    return state.fs[abs]?.type === 'dir'
  }

  if (rule.kind === 'output') {
    return result.output.toLowerCase().includes(rule.substring.toLowerCase())
  }

  // Command rule: match base command + every expected token present in command
  const ranTokens = normalizeWhitespace(result.command)
    .split(' ')
    .map((t) => t.replace(/^['"]|['"]$/g, ''))
    .filter(Boolean)

  if (ranTokens.length === 0 || rule.expectedTokens.length === 0) {
    return false
  }

  if (ranTokens[0].toLowerCase() !== rule.expectedTokens[0].toLowerCase()) {
    return false
  }

  const ranLower = ranTokens.map((t) => t.toLowerCase())
  return rule.expectedTokens
    .slice(1)
    .every((expected) => ranLower.includes(expected.toLowerCase()))
}

export function findAutoCheckedTask(params: {
  tasks: readonly TaskRow[]
  completedTaskIds: ReadonlySet<string>
  activeTaskId: string | null
  result: PracticeCommandResult
}): { task: TaskRow; rule: TaskAutoCheckRule } | null {
  // Check the currently selected task first so its rule takes precedence
  const orderedTasks = [...params.tasks].sort((a, b) => {
    if (a.id === params.activeTaskId) return -1
    if (b.id === params.activeTaskId) return 1
    return a.sort_order - b.sort_order
  })

  for (const task of orderedTasks) {
    if (params.completedTaskIds.has(task.id)) continue
    const rule = resolveTaskAutoCheckRule(task)
    if (!rule) continue
    if (evaluateTaskAutoCheck(rule, params.result)) {
      return { task, rule }
    }
  }

  return null
}
