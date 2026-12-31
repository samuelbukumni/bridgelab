import { useMemo, useState, type FormEvent } from 'react'
import {
  IconCheck,
  IconChevronDown,
  IconClock,
  IconSend,
  IconShield,
  IconTerminal,
} from '../components/Icons'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import { formatClockTime, formatCountdown, shortId } from '../lib/format'
import { isPermissionGrantCurrentlyActive } from '../lib/permissions'
import { useWorkspaceProvider } from './context'
import { formatPromptCwd } from './practiceShell'
import type {
  WorkspaceAssistanceSnapshot,
  WorkspacePermissionState,
  WorkspaceRole,
} from './types'

interface WorkspaceBoundaryPanelProps {
  role: WorkspaceRole
  permissionState?: WorkspacePermissionState
  activeSnapshot?: WorkspaceAssistanceSnapshot | null
  nowMs?: number
  onCloseSnapshot?: () => void
  onSendAssistanceNote?: (params: {
    participantId: string
    body: string
    taskId?: string | null
  }) => Promise<boolean>
  isSendingNote?: boolean
}

function progressTone(status: string): BadgeTone {
  switch (status) {
    case 'done':
      return 'ready'
    case 'in_progress':
      return 'info'
    case 'stuck':
      return 'warning'
    default:
      return 'neutral'
  }
}

function progressLabel(status: string): string {
  switch (status) {
    case 'done':
      return 'Done'
    case 'in_progress':
      return 'In progress'
    case 'stuck':
      return 'Stuck'
    default:
      return 'Not started'
  }
}

function permissionStateLabel(state: WorkspacePermissionState): string {
  switch (state) {
    case 'approved':
      return 'Read-only access active'
    case 'requested':
      return 'Awaiting participant approval'
    case 'revoked':
      return 'Revoked'
    case 'expired':
      return 'Expired'
    case 'denied':
      return 'Declined'
    default:
      return 'No active grant'
  }
}

export function WorkspaceBoundaryPanel({
  role,
  permissionState,
  activeSnapshot = null,
  nowMs,
  onCloseSnapshot,
  onSendAssistanceNote,
  isSendingNote = false,
}: WorkspaceBoundaryPanelProps) {
  const provider = useWorkspaceProvider()
  const resolvedPermissionState =
    permissionState ?? provider.getPermissionStatus()

  const [noteBody, setNoteBody] = useState('')
  const [noteTaskId, setNoteTaskId] = useState('')
  const [noteError, setNoteError] = useState<string | null>(null)

  const snapshotActive =
    activeSnapshot !== null &&
    nowMs !== undefined &&
    isPermissionGrantCurrentlyActive(activeSnapshot.grant, nowMs)

  const taskTitleById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const task of activeSnapshot?.tasks ?? []) {
      map[task.id] = task.title
    }
    return map
  }, [activeSnapshot?.tasks])

  const handleNoteSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!activeSnapshot || !onSendAssistanceNote) return
    setNoteError(null)

    const trimmed = noteBody.trim()
    if (!trimmed) {
      setNoteError('Write a helpful tip or next step before sending.')
      return
    }

    const ok = await onSendAssistanceNote({
      participantId: activeSnapshot.participantId,
      body: trimmed,
      taskId: noteTaskId || null,
    })

    if (ok) {
      setNoteBody('')
      setNoteTaskId('')
    }
  }

  return (
    <div className="stack">
      {role === 'instructor' && activeSnapshot && (
        <section
          className="panel panel--attention"
          id="instructor-readonly-assistance-view"
          aria-labelledby="readonly-snapshot-heading"
        >
          <div className="panel__header">
            <div className="consent-card__head">
              <span className="consent-icon-wrap" aria-hidden="true">
                <IconShield size={18} />
              </span>
              <div>
                <p className="eyebrow">Read-only assistance view</p>
                <h2 id="readonly-snapshot-heading" className="panel__title">
                  {activeSnapshot.participantName ??
                    shortId(activeSnapshot.participantId, 12)}
                </h2>
              </div>
            </div>

            <div className="cell-actions">
              {snapshotActive && nowMs !== undefined ? (
                <span className="countdown-pill mono-text">
                  <IconClock size={14} />
                  {formatCountdown(activeSnapshot.grant.expires_at, nowMs)} left
                </span>
              ) : (
                <StatusBadge tone="danger">Grant inactive</StatusBadge>
              )}
              {onCloseSnapshot && (
                <button
                  type="button"
                  className="btn-text"
                  onClick={onCloseSnapshot}
                >
                  Close view
                </button>
              )}
            </div>
          </div>

          {!snapshotActive ? (
            <div className="callout callout--warning" role="status">
              This permission grant has expired or been revoked. Request a new
              read-only grant from the participant to inspect their progress or
              practice terminal log again.
            </div>
          ) : (
            <>
              {activeSnapshot.tasks.length === 0 ? (
                <p className="muted-copy">
                  No tasks published in this session yet.
                </p>
              ) : (
                <div
                  className="snapshot-list"
                  role="list"
                  aria-label="Participant task progress and notes"
                >
                  {activeSnapshot.tasks.map((task, idx) => {
                    const row = activeSnapshot.progressByTaskId[task.id]
                    const status = row?.status ?? 'not_started'
                    const noteText = row?.note?.trim() ?? ''

                    return (
                      <div
                        key={task.id}
                        role="listitem"
                        className={
                          status === 'stuck'
                            ? 'snapshot-item snapshot-item--attention'
                            : 'snapshot-item'
                        }
                      >
                        <div className="snapshot-item__top">
                          <div className="snapshot-item__title-wrap">
                            <span className="step-num-inline tabular">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="snapshot-item__title">
                              {task.title}
                            </span>
                          </div>
                          <div className="snapshot-item__meta">
                            <StatusBadge
                              tone={progressTone(status)}
                              dot={status === 'done'}
                            >
                              {progressLabel(status)}
                            </StatusBadge>
                            {row && (
                              <span className="timestamp-text mono-text">
                                {formatClockTime(row.updated_at)}
                              </span>
                            )}
                          </div>
                        </div>
                        {noteText ? (
                          <p className="task-note-text">{noteText}</p>
                        ) : (
                          <p className="task-note-text--empty">No note added</p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Live read-only Practice Terminal Log (polling every 4s while grant is active) */}
              <div
                className="stack stack--sm"
                id="instructor-practice-terminal-log"
              >
                <div className="subpanel-head-row">
                  <div className="subpanel-title-with-icon">
                    <IconTerminal size={15} />
                    <h3 className="subpanel-heading">
                      Practice terminal log ({activeSnapshot.terminalLogs.length})
                    </h3>
                  </div>
                  <StatusBadge tone="neutral">
                    Simulated · Read-only · 4s polling
                  </StatusBadge>
                </div>
                <p className="muted-copy">
                  Live read-only feed of the learner&apos;s simulated practice
                  terminal (not a real remote shell or remote control). Stops
                  immediately if access is revoked or expires.
                </p>

                {activeSnapshot.terminalLogs.length === 0 ? (
                  <div className="practice-log-empty">
                    No simulated practice terminal commands recorded yet for
                    this learner.
                  </div>
                ) : (
                  <div
                    className="practice-terminal__screen practice-terminal__screen--readonly"
                    role="log"
                    aria-label="Participant simulated practice terminal log"
                  >
                    {activeSnapshot.terminalLogs.map((entry) => (
                      <div key={entry.id} className="practice-terminal__entry">
                        <div className="practice-terminal__cmd-row mono-text">
                          <span className="practice-terminal__prompt">
                            learner@practice:{formatPromptCwd(entry.cwd)}$
                          </span>
                          <span className="practice-terminal__cmd">
                            {entry.command}
                          </span>
                          <span className="practice-terminal__time">
                            {formatClockTime(entry.created_at)}
                          </span>
                        </div>
                        {entry.output && (
                          <pre
                            className={
                              entry.exit_code !== 0
                                ? 'practice-terminal__output practice-terminal__output--error'
                                : 'practice-terminal__output'
                            }
                          >
                            {entry.output}
                          </pre>
                        )}
                        {entry.auto_checked_task_id && (
                          <div className="practice-terminal__autocheck mono-text">
                            <IconCheck size={13} />
                            <span>
                              Auto-checked:{' '}
                              {taskTitleById[entry.auto_checked_task_id] ??
                                shortId(entry.auto_checked_task_id)}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Instructor Assistance Notes composer (delivered to participant workspace) */}
              {onSendAssistanceNote && (
                <div
                  className="stack stack--sm assistance-note-box"
                  id="instructor-assistance-note-panel"
                >
                  <div className="subpanel-head-row">
                    <h3 className="subpanel-heading">
                      Assistance notes ({activeSnapshot.assistanceNotes.length})
                    </h3>
                    <span className="muted-copy">
                      Appears in the participant&apos;s workspace
                    </span>
                  </div>

                  <form
                    className="stack stack--sm"
                    onSubmit={handleNoteSubmit}
                    noValidate
                  >
                    {activeSnapshot.tasks.length > 0 && (
                      <div className="field">
                        <label htmlFor="snapshot-note-task-select">
                          <span>Related step</span>
                          <span className="field__optional">Optional</span>
                        </label>
                        <select
                          id="snapshot-note-task-select"
                          className="select"
                          value={noteTaskId}
                          onChange={(e) => setNoteTaskId(e.target.value)}
                          disabled={isSendingNote}
                        >
                          <option value="">General guidance</option>
                          {activeSnapshot.tasks.map((task, idx) => (
                            <option key={task.id} value={task.id}>
                              Step {idx + 1}: {task.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="field">
                      <label htmlFor="snapshot-assistance-note-input">
                        Send guidance to{' '}
                        {activeSnapshot.participantName ?? 'participant'}
                      </label>
                      <textarea
                        id="snapshot-assistance-note-input"
                        className={
                          noteError ? 'textarea input--error' : 'textarea'
                        }
                        placeholder="Share a command hint, explanation, or next step…"
                        value={noteBody}
                        onChange={(e) => {
                          setNoteBody(e.target.value)
                          if (noteError) setNoteError(null)
                        }}
                        aria-invalid={Boolean(noteError)}
                        aria-describedby={
                          noteError ? 'snapshot-note-error' : undefined
                        }
                        maxLength={2000}
                        disabled={isSendingNote}
                      />
                      {noteError && (
                        <p
                          id="snapshot-note-error"
                          className="field__error"
                          role="alert"
                        >
                          {noteError}
                        </p>
                      )}
                    </div>

                    <div>
                      <button
                        type="submit"
                        id="snapshot-send-note-btn"
                        className="btn btn--subtle btn--sm"
                        disabled={isSendingNote}
                      >
                        <IconSend size={14} />
                        {isSendingNote ? 'Sending note…' : 'Send assistance note'}
                      </button>
                    </div>
                  </form>

                  {activeSnapshot.assistanceNotes.length > 0 && (
                    <div className="stack stack--xs">
                      {activeSnapshot.assistanceNotes.map((note) => (
                        <div key={note.id} className="row-item">
                          <div className="row-item__top">
                            <div className="cell-actions">
                              <StatusBadge tone="info">Sent note</StatusBadge>
                              {note.task_id && (
                                <StatusBadge tone="neutral">
                                  {taskTitleById[note.task_id] ??
                                    shortId(note.task_id)}
                                </StatusBadge>
                              )}
                            </div>
                            <span className="timestamp-text mono-text">
                              {formatClockTime(note.created_at)}
                            </span>
                          </div>
                          <p className="row-item__body">{note.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeSnapshot.helpRequests.length > 0 && (
                <div className="stack stack--sm">
                  <h3 className="subpanel-heading">
                    Help messages ({activeSnapshot.helpRequests.length})
                  </h3>
                  {activeSnapshot.helpRequests.map((hr) => (
                    <div key={hr.id} className="row-item">
                      <div className="row-item__top">
                        <StatusBadge
                          tone={
                            hr.status === 'resolved'
                              ? 'ready'
                              : hr.status === 'claimed'
                                ? 'info'
                                : 'warning'
                          }
                          dot={hr.status === 'resolved'}
                        >
                          {hr.status}
                        </StatusBadge>
                        <span className="timestamp-text mono-text">
                          {formatClockTime(hr.created_at)}
                        </span>
                      </div>
                      <p className="row-item__body">{hr.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      <details className="disclosure-card">
        <summary className="disclosure-card__summary">
          <div className="disclosure-card__left">
            <span className="disclosure-card__title">Workspace sharing</span>
            <span className="disclosure-card__meta">
              {permissionStateLabel(resolvedPermissionState)} · External live
              workspace not yet connected
            </span>
          </div>
          <IconChevronDown size={16} className="disclosure-card__chevron" />
        </summary>
        <div className="disclosure-card__body">
          <p className="panel__description">
            {role === 'instructor'
              ? 'Approved grants share a timed, read-only view of the participant’s task progress, notes, help messages, and simulated practice terminal log via polling. Real remote desktop, real remote shell, and code execution runtimes are not yet connected.'
              : 'Instructors can only inspect your task progress, notes, and simulated practice terminal log after you approve a request. Access expires automatically after 15 minutes and can be revoked anytime. Real remote desktop and remote shell runtimes are not yet connected.'}
          </p>
          <div className="capability-row">
            <StatusBadge tone={provider.connected ? 'ready' : 'unconnected'} dot>
              {provider.connected
                ? 'Read-only snapshots & simulated practice log connected'
                : 'Workspace not yet connected'}
            </StatusBadge>
            <StatusBadge tone="neutral">
              Real remote desktop / remote shell: not yet connected
            </StatusBadge>
          </div>
        </div>
      </details>
    </div>
  )
}
