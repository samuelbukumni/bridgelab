import { describe, expect, it } from 'vitest'
import type { TaskRow } from '../lib/database.types'
import {
  evaluateTaskAutoCheck,
  findAutoCheckedTask,
  resolveTaskAutoCheckRule,
  type TaskAutoCheckRule,
} from './practiceAutoCheck'
import {
  createInitialPracticeShellState,
  executePracticeCommand,
} from './practiceShell'

function makeTask(overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    id: overrides.id ?? 'task-1',
    session_id: overrides.session_id ?? 'session-1',
    title: overrides.title ?? 'Practice step',
    instructions: overrides.instructions ?? '',
    check_command: overrides.check_command ?? '',
    sort_order: overrides.sort_order ?? 1,
    created_at: overrides.created_at ?? '2027-01-02T00:00:00.000Z',
  }
}

describe('resolveTaskAutoCheckRule', () => {
  it('parses explicit file:, dir:, output:, command:, and bare command rules', () => {
    expect(
      resolveTaskAutoCheckRule({
        title: 'Generate SSH key',
        instructions: '',
        check_command: '  FILE: ~/.ssh/id_ed25519.pub  ',
      }),
    ).toEqual({
      kind: 'file',
      target: '~/.ssh/id_ed25519.pub',
      label: 'Create file ~/.ssh/id_ed25519.pub',
      source: 'explicit',
    })

    expect(
      resolveTaskAutoCheckRule({
        title: 'Create lab dir',
        instructions: '',
        check_command: 'dir:~/lab',
      }),
    ).toEqual({
      kind: 'dir',
      target: '~/lab',
      label: 'Create folder ~/lab',
      source: 'explicit',
    })

    expect(
      resolveTaskAutoCheckRule({
        title: 'Print greeting',
        instructions: '',
        check_command: 'Output:  BridgeLab Ready ',
      }),
    ).toEqual({
      kind: 'output',
      substring: 'BridgeLab Ready',
      label: 'Output contains "BridgeLab Ready"',
      source: 'explicit',
    })

    expect(
      resolveTaskAutoCheckRule({
        title: 'Echo phrase',
        instructions: '',
        check_command: 'command: echo "hello"',
      }),
    ).toEqual({
      kind: 'command',
      expectedTokens: ['echo', 'hello'],
      label: 'Run echo "hello"',
      source: 'explicit',
    })

    expect(
      resolveTaskAutoCheckRule({
        title: 'Inspect files',
        instructions: '',
        check_command: '  ls    -la  ',
      }),
    ).toEqual({
      kind: 'command',
      expectedTokens: ['ls', '-la'],
      label: 'Run ls -la',
      source: 'explicit',
    })
  })

  it('prefers explicit check_command over backticked commands in title or instructions', () => {
    const rule = resolveTaskAutoCheckRule({
      title: 'Run `pwd` first',
      instructions: 'Then run `ls -la`.',
      check_command: 'dir:~/workshop/lab',
    })

    expect(rule).toEqual({
      kind: 'dir',
      target: '~/workshop/lab',
      label: 'Create folder ~/workshop/lab',
      source: 'explicit',
    })
  })

  it('returns null for empty explicit prefixes when no fallback text rule exists', () => {
    for (const emptySpec of ['', '   ', 'file:', 'file:   ', 'dir:', 'output: ', 'command:   ']) {
      expect(
        resolveTaskAutoCheckRule({
          title: 'Discuss architecture with the cohort',
          instructions: 'Compare notes in the room.',
          check_command: emptySpec,
        }),
      ).toBeNull()
    }
  })

  it('falls back to inferred backticked commands when explicit check_command is empty or blank-prefixed', () => {
    const rule = resolveTaskAutoCheckRule({
      title: 'Check hidden files',
      instructions: 'Run `ls -la` inside your home directory.',
      check_command: 'file:   ',
    })

    expect(rule).toEqual({
      kind: 'command',
      expectedTokens: ['ls', '-la'],
      label: 'Run ls -la',
      source: 'inferred',
    })
  })

  it('ignores help, clear, unsupported commands, single-char, overlong, and multiline backticks when inferring', () => {
    // Skips `help`, `clear`, and unsupported `docker ps`, picking the first supported command `pwd`
    const pickedLater = resolveTaskAutoCheckRule({
      title: 'Orientation',
      instructions: 'Try `help`, `clear`, `docker ps`, and finally `pwd`.',
      check_command: '',
    })
    expect(pickedLater).toEqual({
      kind: 'command',
      expectedTokens: ['pwd'],
      label: 'Run pwd',
      source: 'inferred',
    })

    // Never fabricates a rule when only unsupported, help/clear, 1-char, >80-char, or multiline backticks appear
    expect(
      resolveTaskAutoCheckRule({
        title: 'Run `help` and `clear`',
        instructions: 'Also avoid `kubectl get pods` or ```\npwd\n```.',
        check_command: '',
      }),
    ).toBeNull()

    expect(
      resolveTaskAutoCheckRule({
        title: 'Single-character snippet `a` only',
        instructions: `Or overlong \`echo ${'x'.repeat(80)}\`.`,
        check_command: '',
      }),
    ).toBeNull()
  })

  it('infers ssh-keygen from plain prose on word boundaries only and prefers backticked commands', () => {
    expect(
      resolveTaskAutoCheckRule({
        title: 'Generate a practice key with SSH-KEYGEN',
        instructions: 'Follow the defaults.',
        check_command: '',
      }),
    ).toEqual({
      kind: 'command',
      expectedTokens: ['ssh-keygen'],
      label: 'Run ssh-keygen',
      source: 'inferred',
    })

    expect(
      resolveTaskAutoCheckRule({
        title: 'Check `pwd` before running ssh-keygen',
        instructions: '',
        check_command: '',
      }),
    ).toEqual({
      kind: 'command',
      expectedTokens: ['pwd'],
      label: 'Run pwd',
      source: 'inferred',
    })

    expect(
      resolveTaskAutoCheckRule({
        title: 'Avoid myssh-keygen or ssh-keygen2 typos',
        instructions: 'Plain note without a supported command.',
        check_command: '',
      }),
    ).toBeNull()
  })
})

describe('evaluateTaskAutoCheck', () => {
  it('passes and fails file: rules based on virtual file existence and type', () => {
    const initial = createInitialPracticeShellState()
    const rule: TaskAutoCheckRule = {
      kind: 'file',
      target: '~/.ssh/id_ed25519.pub',
      label: 'Create file ~/.ssh/id_ed25519.pub',
      source: 'explicit',
    }

    const beforeKeygen = executePracticeCommand(initial, 'pwd')
    expect(evaluateTaskAutoCheck(rule, beforeKeygen)).toBe(false)

    const afterKeygen = executePracticeCommand(initial, 'ssh-keygen -t ed25519')
    expect(evaluateTaskAutoCheck(rule, afterKeygen)).toBe(true)

    // A directory at the target path must NOT satisfy a file: rule
    const dirRule: TaskAutoCheckRule = {
      kind: 'file',
      target: '~/lab',
      label: 'Create file ~/lab',
      source: 'explicit',
    }
    const madeDir = executePracticeCommand(initial, 'mkdir lab')
    expect(evaluateTaskAutoCheck(dirRule, madeDir)).toBe(false)

    // Relative target resolves against nextState.cwd
    const intoWorkshop = executePracticeCommand(initial, 'cd workshop')
    const createdInWorkshop = executePracticeCommand(
      intoWorkshop.nextState,
      'touch env.local',
    )
    const relativeRule: TaskAutoCheckRule = {
      kind: 'file',
      target: 'env.local',
      label: 'Create file env.local',
      source: 'explicit',
    }
    expect(evaluateTaskAutoCheck(relativeRule, createdInWorkshop)).toBe(true)
  })

  it('passes and fails dir: rules based on virtual directory existence and type', () => {
    const initial = createInitialPracticeShellState()
    const rule: TaskAutoCheckRule = {
      kind: 'dir',
      target: '~/lab/nested',
      label: 'Create folder ~/lab/nested',
      source: 'explicit',
    }

    const madeFile = executePracticeCommand(initial, 'touch lab')
    expect(
      evaluateTaskAutoCheck(
        { kind: 'dir', target: '~/lab', label: 'Create folder ~/lab', source: 'explicit' },
        madeFile,
      ),
    ).toBe(false)

    const notYet = executePracticeCommand(initial, 'mkdir lab')
    expect(evaluateTaskAutoCheck(rule, notYet)).toBe(false)

    const nested = executePracticeCommand(notYet.nextState, 'mkdir -p lab/nested')
    expect(evaluateTaskAutoCheck(rule, nested)).toBe(true)
  })

  it('passes and fails output: rules with case-insensitive substring matching', () => {
    const initial = createInitialPracticeShellState()
    const rule: TaskAutoCheckRule = {
      kind: 'output',
      substring: 'port=3000',
      label: 'Output contains "port=3000"',
      source: 'explicit',
    }

    const catConfig = executePracticeCommand(initial, 'cat workshop/config.env.example')
    expect(evaluateTaskAutoCheck(rule, catConfig)).toBe(true)

    const catNotes = executePracticeCommand(initial, 'cat notes.md')
    expect(evaluateTaskAutoCheck(rule, catNotes)).toBe(false)

    // Redirecting output suppresses stdout, so an output: rule must fail
    const redirected = executePracticeCommand(
      initial,
      'echo PORT=3000 > redirected.txt',
    )
    expect(evaluateTaskAutoCheck(rule, redirected)).toBe(false)
  })

  it('passes and fails command: rules on base command, required args, and extra args', () => {
    const initial = createInitialPracticeShellState()
    const keygenRule: TaskAutoCheckRule = {
      kind: 'command',
      expectedTokens: ['ssh-keygen', '-t', 'ed25519'],
      label: 'Run ssh-keygen -t ed25519',
      source: 'explicit',
    }

    // Extra args and different casing pass
    const matchingWithExtras = executePracticeCommand(
      initial,
      'ssh-keygen -C "ada@bridgelab.dev" -t ED25519',
    )
    expect(evaluateTaskAutoCheck(keygenRule, matchingWithExtras)).toBe(true)

    // Wrong argument value fails
    const wrongAlgo = executePracticeCommand(initial, 'ssh-keygen -t rsa')
    expect(evaluateTaskAutoCheck(keygenRule, wrongAlgo)).toBe(false)

    // Missing required flags fails
    const bareLs = executePracticeCommand(initial, 'ls')
    expect(
      evaluateTaskAutoCheck(
        { kind: 'command', expectedTokens: ['ls', '-la'], label: 'Run ls -la', source: 'explicit' },
        bareLs,
      ),
    ).toBe(false)

    // Expected base command appearing as an argument to another command must fail
    const echoPwd = executePracticeCommand(initial, 'echo pwd')
    expect(
      evaluateTaskAutoCheck(
        { kind: 'command', expectedTokens: ['pwd'], label: 'Run pwd', source: 'explicit' },
        echoPwd,
      ),
    ).toBe(false)

    // Empty command input or empty expectedTokens fails
    const emptyCmd = executePracticeCommand(initial, '   ')
    expect(evaluateTaskAutoCheck(keygenRule, emptyCmd)).toBe(false)
    expect(
      evaluateTaskAutoCheck(
        { kind: 'command', expectedTokens: [], label: 'Empty', source: 'explicit' },
        executePracticeCommand(initial, 'pwd'),
      ),
    ).toBe(false)
  })

  it('always fails when exitCode is non-zero across file, dir, output, and command rules', () => {
    const initial = createInitialPracticeShellState()
    const withFileAndDir = executePracticeCommand(
      executePracticeCommand(initial, 'mkdir lab').nextState,
      'touch lab/ready.txt',
    ).nextState

    const failedCat = executePracticeCommand(withFileAndDir, 'cat missing-file.txt')
    expect(failedCat.exitCode).toBe(1)

    expect(
      evaluateTaskAutoCheck(
        { kind: 'file', target: '~/lab/ready.txt', label: 'file', source: 'explicit' },
        failedCat,
      ),
    ).toBe(false)

    expect(
      evaluateTaskAutoCheck(
        { kind: 'dir', target: '~/lab', label: 'dir', source: 'explicit' },
        failedCat,
      ),
    ).toBe(false)

    expect(
      evaluateTaskAutoCheck(
        { kind: 'output', substring: 'missing-file.txt', label: 'out', source: 'explicit' },
        failedCat,
      ),
    ).toBe(false)

    expect(
      evaluateTaskAutoCheck(
        { kind: 'command', expectedTokens: ['cat'], label: 'cmd', source: 'explicit' },
        failedCat,
      ),
    ).toBe(false)
  })
})

describe('findAutoCheckedTask', () => {
  it('prioritizes activeTaskId over lower sort_order tasks without mutating the input array', () => {
    const taskEarly = makeTask({
      id: 'task-early',
      title: 'Step 1',
      check_command: 'command:pwd',
      sort_order: 1,
    })
    const taskActive = makeTask({
      id: 'task-active',
      title: 'Step 2',
      check_command: 'output:/home/learner',
      sort_order: 2,
    })
    const tasks = [taskActive, taskEarly] as const
    const result = executePracticeCommand(createInitialPracticeShellState(), 'pwd')

    const matchActive = findAutoCheckedTask({
      tasks,
      completedTaskIds: new Set(),
      activeTaskId: 'task-active',
      result,
    })
    expect(matchActive?.task.id).toBe('task-active')
    expect(matchActive?.rule.kind).toBe('output')

    // Without activeTaskId, ascending sort_order selects taskEarly first
    const matchByOrder = findAutoCheckedTask({
      tasks,
      completedTaskIds: new Set(),
      activeTaskId: null,
      result,
    })
    expect(matchByOrder?.task.id).toBe('task-early')

    // Input array order was not mutated
    expect(tasks[0].id).toBe('task-active')
    expect(tasks[1].id).toBe('task-early')
  })

  it('skips completed tasks and tasks with no auto-check rule', () => {
    const proseTask = makeTask({
      id: 'task-prose',
      title: 'Read the slides',
      instructions: 'No shell check here.',
      sort_order: 1,
    })
    const completedTask = makeTask({
      id: 'task-done',
      title: 'Already completed',
      check_command: 'command:pwd',
      sort_order: 2,
    })
    const remainingTask = makeTask({
      id: 'task-next',
      title: 'Check path',
      instructions: 'Run `pwd` to confirm your location.',
      sort_order: 3,
    })

    const result = executePracticeCommand(createInitialPracticeShellState(), 'pwd')

    const matched = findAutoCheckedTask({
      tasks: [proseTask, completedTask, remainingTask],
      completedTaskIds: new Set(['task-done']),
      activeTaskId: 'task-done',
      result,
    })

    expect(matched?.task.id).toBe('task-next')
    expect(matched?.rule.source).toBe('inferred')
  })

  it('returns null when nothing matches, tasks are empty, or command fails', () => {
    const task = makeTask({
      id: 'task-1',
      title: 'Create key',
      check_command: 'file:~/.ssh/id_ed25519.pub',
      sort_order: 1,
    })
    const initial = createInitialPracticeShellState()

    expect(
      findAutoCheckedTask({
        tasks: [],
        completedTaskIds: new Set(),
        activeTaskId: null,
        result: executePracticeCommand(initial, 'pwd'),
      }),
    ).toBeNull()

    expect(
      findAutoCheckedTask({
        tasks: [task],
        completedTaskIds: new Set(),
        activeTaskId: 'task-1',
        result: executePracticeCommand(initial, 'pwd'),
      }),
    ).toBeNull()

    expect(
      findAutoCheckedTask({
        tasks: [task],
        completedTaskIds: new Set(['task-1']),
        activeTaskId: 'task-1',
        result: executePracticeCommand(initial, 'ssh-keygen'),
      }),
    ).toBeNull()

    expect(
      findAutoCheckedTask({
        tasks: [task],
        completedTaskIds: new Set(),
        activeTaskId: 'task-1',
        result: executePracticeCommand(initial, 'ssh-keygen -t dsa'),
      }),
    ).toBeNull()
  })
})
