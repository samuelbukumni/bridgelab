import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { IconCheck, IconTerminal } from '../components/Icons'
import { StatusBadge } from '../components/StatusBadge'
import type { PracticeTerminalLogRow, TaskRow } from '../lib/database.types'
import { formatClockTime } from '../lib/format'
import {
  appendPracticeTerminalLog,
  clearOwnPracticeTerminalLogs,
} from '../lib/practiceTerminal'
import { dataApiConfig } from '../lib/postgrest'
import {
  findAutoCheckedTask,
  resolveTaskAutoCheckRule,
  type TaskAutoCheckRule,
} from './practiceAutoCheck'
import {
  createInitialPracticeShellState,
  executePracticeCommand,
  formatPromptCwd,
  type PracticeShellState,
} from './practiceShell'

interface TerminalDisplayEntry {
  id: string
  cwd: string
  command: string
  output: string
  exitCode: number
  createdAt: string
  autoCheckedTaskTitle?: string | null
  syncState: 'synced' | 'local' | 'saving'
}

interface PracticeTerminalPanelProps {
  sessionId: string
  participantId: string
  sessionActive: boolean
  tasks: readonly TaskRow[]
  activeTask: TaskRow | null
  completedTaskIds: ReadonlySet<string>
  hasActivePermissionGrant: boolean
  persistedLogs: readonly PracticeTerminalLogRow[]
  onTaskAutoChecked: (
    task: TaskRow,
    rule: TaskAutoCheckRule,
    command: string,
  ) => Promise<boolean>
  onLogPersisted?: () => void
}

const QUICK_COMMANDS = [
  'pwd',
  'ls -la',
  'cat README.txt',
  'mkdir lab',
  'ssh-keygen -t ed25519',
  'help',
] as const

export function PracticeTerminalPanel({
  sessionId,
  participantId,
  sessionActive,
  tasks,
  activeTask,
  completedTaskIds,
  hasActivePermissionGrant,
  persistedLogs,
  onTaskAutoChecked,
  onLogPersisted,
}: PracticeTerminalPanelProps) {
  const [shellState, setShellState] = useState<PracticeShellState>(() =>
    createInitialPracticeShellState(),
  )
  const [localEntries, setLocalEntries] = useState<TerminalDisplayEntry[]>([])
  const [screenClearedAt, setScreenClearedAt] = useState<string | null>(null)
  const [inputValue, setInputValue] = useState('')
  const [historyCursor, setHistoryCursor] = useState<number | null>(null)
  const [syncNotice, setSyncNotice] = useState<string | null>(null)
  const [autoCheckBanner, setAutoCheckBanner] = useState<string | null>(null)
  const [isClearingServer, setIsClearingServer] = useState(false)

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const taskTitleById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const task of tasks) {
      map[task.id] = task.title
    }
    return map
  }, [tasks])

  const activeTaskRule = useMemo(
    () => (activeTask ? resolveTaskAutoCheckRule(activeTask) : null),
    [activeTask],
  )
  const activeTaskDone = activeTask ? completedTaskIds.has(activeTask.id) : false

  const computeClearCutoff = () => {
    let cutoff = new Date().toISOString()
    for (const row of persistedLogs) {
      if (row.created_at > cutoff) {
        cutoff = row.created_at
      }
    }
    return cutoff
  }

  // Merge persisted server logs with in-session local entries (deduped by id)
  const displayedEntries = useMemo<TerminalDisplayEntry[]>(() => {
    const byId = new Map<string, TerminalDisplayEntry>()

    for (const row of persistedLogs) {
      if (screenClearedAt && row.created_at <= screenClearedAt) continue
      byId.set(row.id, {
        id: row.id,
        cwd: row.cwd,
        command: row.command,
        output: row.output,
        exitCode: row.exit_code,
        createdAt: row.created_at,
        autoCheckedTaskTitle: row.auto_checked_task_id
          ? (taskTitleById[row.auto_checked_task_id] ?? 'Task')
          : null,
        syncState: 'synced',
      })
    }

    for (const entry of localEntries) {
      if (screenClearedAt && entry.createdAt <= screenClearedAt) continue
      if (!byId.has(entry.id)) {
        byId.set(entry.id, entry)
      }
    }

    return Array.from(byId.values()).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    )
  }, [localEntries, persistedLogs, screenClearedAt, taskTitleById])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    viewport.scrollTop = viewport.scrollHeight
  }, [displayedEntries.length])

  const runCommand = async (rawCommand: string) => {
    const trimmed = rawCommand.trim()
    if (!trimmed) return

    setSyncNotice(null)
    const result = executePracticeCommand(shellState, trimmed)
    setShellState(result.nextState)
    setHistoryCursor(null)

    if (result.clearScreen) {
      setScreenClearedAt(computeClearCutoff())
      setLocalEntries([])
      setAutoCheckBanner(null)
      return
    }

    const matchedAutoCheck = findAutoCheckedTask({
      tasks,
      completedTaskIds,
      activeTaskId: activeTask?.id ?? null,
      result,
    })

    const createdAt = new Date().toISOString()
    const tempId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const initialEntry: TerminalDisplayEntry = {
      id: tempId,
      cwd: result.cwdBefore,
      command: result.command,
      output: result.output,
      exitCode: result.exitCode,
      createdAt,
      autoCheckedTaskTitle: null,
      syncState: dataApiConfig.isConfigured && sessionActive ? 'saving' : 'local',
    }

    setLocalEntries((prev) => [...prev, initialEntry])

    let savedAutoCheckTaskId: string | null = null
    if (matchedAutoCheck) {
      const saved = await onTaskAutoChecked(
        matchedAutoCheck.task,
        matchedAutoCheck.rule,
        result.command,
      )
      if (saved) {
        savedAutoCheckTaskId = matchedAutoCheck.task.id
        setAutoCheckBanner(
          `Auto-check passed for "${matchedAutoCheck.task.title}" (${matchedAutoCheck.rule.label}).`,
        )
        setLocalEntries((prev) =>
          prev.map((item) =>
            item.id === tempId
              ? { ...item, autoCheckedTaskTitle: matchedAutoCheck.task.title }
              : item,
          ),
        )
      }
    }

    if (dataApiConfig.isConfigured && sessionActive) {
      const saveRes = await appendPracticeTerminalLog({
        sessionId,
        participantId,
        taskId: activeTask?.id ?? null,
        cwd: result.cwdBefore,
        command: result.command,
        output: result.output,
        exitCode: result.exitCode,
        autoCheckedTaskId: savedAutoCheckTaskId,
      })

      if (saveRes.ok) {
        setLocalEntries((prev) =>
          prev.map((item) =>
            item.id === tempId
              ? {
                  ...item,
                  id: saveRes.data.id,
                  createdAt: saveRes.data.created_at,
                  syncState: 'synced',
                }
              : item,
          ),
        )
        onLogPersisted?.()
      } else {
        setLocalEntries((prev) =>
          prev.map((item) =>
            item.id === tempId ? { ...item, syncState: 'local' } : item,
          ),
        )
        if (!saveRes.notConnected) {
          setSyncNotice(
            `Command ran locally, but the practice log could not sync: ${saveRes.error}`,
          )
        }
      }
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const cmd = inputValue
    setInputValue('')
    void runCommand(cmd)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const history = shellState.history
    if (history.length === 0) return

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      const nextIndex =
        historyCursor === null
          ? history.length - 1
          : Math.max(0, historyCursor - 1)
      setHistoryCursor(nextIndex)
      setInputValue(history[nextIndex] ?? '')
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (historyCursor === null) return
      if (historyCursor >= history.length - 1) {
        setHistoryCursor(null)
        setInputValue('')
      } else {
        const nextIndex = historyCursor + 1
        setHistoryCursor(nextIndex)
        setInputValue(history[nextIndex] ?? '')
      }
    }
  }

  const handleResetEnvironment = async () => {
    setShellState(createInitialPracticeShellState())
    setLocalEntries([])
    setScreenClearedAt(computeClearCutoff())
    setAutoCheckBanner(null)
    setSyncNotice(null)
    if (dataApiConfig.isConfigured) {
      setIsClearingServer(true)
      const res = await clearOwnPracticeTerminalLogs(sessionId, participantId)
      setIsClearingServer(false)
      if (!res.ok && !res.notConnected) {
        setSyncNotice(
          `Practice folder reset locally, but previous server log entries could not be cleared: ${res.error}`,
        )
      } else if (res.ok) {
        onLogPersisted?.()
      }
    }
  }

  const promptCwd = formatPromptCwd(shellState.cwd, shellState.home)

  return (
    <section
      className="panel practice-terminal-panel"
      id="participant-practice-terminal"
      aria-labelledby="practice-terminal-heading"
    >
      <div className="panel__header">
        <div className="practice-terminal__title-group">
          <span className="kpi-cell__icon" aria-hidden="true">
            <IconTerminal size={16} />
          </span>
          <div>
            <div className="practice-terminal__title-row">
              <h2 id="practice-terminal-heading" className="panel__title">
                Practice Terminal
              </h2>
              <StatusBadge tone="neutral">
                Simulated · Not a real shell
              </StatusBadge>
              {hasActivePermissionGrant && (
                <StatusBadge tone="warning" dot>
                  Shared read-only with host
                </StatusBadge>
              )}
            </div>
            <p className="panel__subtitle">
              Browser-only simulated Linux practice shell (not a real remote
              terminal or server). Commands auto-check matching steps and sync
              to your instructor only while read-only permission is active.
            </p>
          </div>
        </div>

        <div className="cell-actions">
          <button
            type="button"
            className="btn-text"
            onClick={() => {
              setScreenClearedAt(computeClearCutoff())
              setLocalEntries([])
              setAutoCheckBanner(null)
            }}
          >
            Clear view
          </button>
          <button
            type="button"
            className="btn-text"
            disabled={isClearingServer}
            onClick={() => void handleResetEnvironment()}
          >
            {isClearingServer ? 'Resetting…' : 'Reset lab'}
          </button>
        </div>
      </div>

      {/* Active task auto-check status */}
      {activeTask && (
        <div className="practice-autocheck-strip">
          <span className="practice-autocheck-strip__label">
            {activeTaskRule ? (
              <>
                <span className="practice-autocheck-strip__tag">
                  Task auto-check
                </span>
                <span>{activeTaskRule.label}</span>
              </>
            ) : (
              <span>
                No terminal auto-check configured for &ldquo;{activeTask.title}
                &rdquo; — mark it done manually in the checklist when ready.
              </span>
            )}
          </span>
          {activeTaskRule && (
            <StatusBadge tone={activeTaskDone ? 'ready' : 'neutral'} dot={activeTaskDone}>
              {activeTaskDone ? 'Passed' : 'Waiting'}
            </StatusBadge>
          )}
        </div>
      )}

      {autoCheckBanner && (
        <div className="callout callout--warning" role="status">
          <div className="callout__inline">
            <IconCheck size={16} className="callout__icon" />
            <span>{autoCheckBanner}</span>
          </div>
        </div>
      )}

      {syncNotice && (
        <div className="callout callout--error" role="alert">
          {syncNotice}
        </div>
      )}

      {/* Quick-tap practice commands (helpful on mobile 375px) */}
      <div
        className="practice-quick-chips"
        role="group"
        aria-label="Quick simulated Linux commands"
      >
        {QUICK_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            className="practice-chip mono-text"
            onClick={() => {
              void runCommand(cmd)
              inputRef.current?.focus()
            }}
          >
            {cmd}
          </button>
        ))}
      </div>

      {/* Terminal viewport */}
      <div
        ref={viewportRef}
        className="practice-terminal__screen"
        role="log"
        aria-live="polite"
        aria-label="Simulated practice terminal output"
        onClick={() => inputRef.current?.focus()}
      >
        <p className="practice-terminal__banner mono-text">
          BridgeLab Practice Shell (simulated Linux · in-browser only). Type{' '}
          <code>help</code> or tap a command above to start.
        </p>

        {displayedEntries.map((entry) => (
          <div key={entry.id} className="practice-terminal__entry">
            <div className="practice-terminal__cmd-row mono-text">
              <span className="practice-terminal__prompt">
                learner@practice:{formatPromptCwd(entry.cwd)}$
              </span>
              <span className="practice-terminal__cmd">{entry.command}</span>
              <span className="practice-terminal__time">
                {formatClockTime(entry.createdAt)}
              </span>
            </div>
            {entry.output && (
              <pre
                className={
                  entry.exitCode !== 0
                    ? 'practice-terminal__output practice-terminal__output--error'
                    : 'practice-terminal__output'
                }
              >
                {entry.output}
              </pre>
            )}
            {entry.autoCheckedTaskTitle && (
              <div className="practice-terminal__autocheck mono-text">
                <IconCheck size={13} />
                <span>Auto-checked task: {entry.autoCheckedTaskTitle}</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Command prompt form */}
      <form
        className="practice-terminal__form"
        onSubmit={handleSubmit}
        id="practice-terminal-form"
      >
        <label htmlFor="practice-terminal-input" className="sr-only">
          Simulated Linux command
        </label>
        <div className="practice-terminal__input-wrap">
          <span
            className="practice-terminal__input-prompt mono-text"
            aria-hidden="true"
          >
            {promptCwd}$
          </span>
          <input
            ref={inputRef}
            id="practice-terminal-input"
            type="text"
            className="practice-terminal__input mono-text"
            placeholder="Try pwd, ls -la, cat README.txt, ssh-keygen..."
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={500}
          />
        </div>
        <button
          type="submit"
          id="practice-terminal-run-btn"
          className="btn btn--subtle btn--sm"
        >
          Run
        </button>
      </form>

      <p className="practice-terminal__foot">
        {dataApiConfig.isConfigured
          ? hasActivePermissionGrant
            ? 'Practice log is syncing to your session and visible read-only to your instructor until access expires or is revoked.'
            : 'Practice log saves privately to your session. Your instructor cannot see it unless you approve a read-only access request.'
          : 'Running locally in your browser — backend log sync is not yet connected.'}
      </p>
    </section>
  )
}
