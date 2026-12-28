import { IconClock } from '../components/Icons'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import { formatClockTime, formatCountdown, shortId } from '../lib/format'
import { isPermissionGrantCurrentlyActive } from '../lib/permissions'
import { useWorkspaceProvider } from './context'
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

export function WorkspaceBoundaryPanel({
  role,
  permissionState,
  activeSnapshot = null,
  nowMs,
  onCloseSnapshot,
}: WorkspaceBoundaryPanelProps) {
  const provider = useWorkspaceProvider()
  const resolvedPermissionState =
    permissionState ?? provider.getPermissionStatus()

  const snapshotActive =
    activeSnapshot !== null &&
    nowMs !== undefined &&
    isPermissionGrantCurrentlyActive(activeSnapshot.grant, nowMs)

  return (
    <section
      className="panel panel--boundary"
      aria-labelledby={`workspace-boundary-heading-${role}`}
    >
      <div className="panel__header">
        <div>
          <p className="mono-label">Workspace Provider Boundary</p>
          <h3 id={`workspace-boundary-heading-${role}`} className="panel__title">
            {provider.displayName}
          </h3>
        </div>
        <div className="cell-actions">
          <StatusBadge tone={provider.connected ? 'ready' : 'unconnected'} dot>
            {provider.connected
              ? 'Read-only snapshot ready'
              : 'Not yet connected'}
          </StatusBadge>
          <StatusBadge tone="neutral">External runtime: not connected</StatusBadge>
        </div>
      </div>

      <p className="panel__description">{provider.summary}</p>

      {role === 'instructor' && activeSnapshot && (
        <div className="snapshot-box" id="instructor-readonly-assistance-view">
          <div className="snapshot-box__head">
            <div>
              <p className="mono-label mono-label--amber">
                Scoped read-only assistance view
              </p>
              <h4 className="panel__title">
                Participant:{' '}
                {activeSnapshot.participantName ?? (
                  <code>{shortId(activeSnapshot.participantId, 12)}</code>
                )}
              </h4>
            </div>

            <div className="cell-actions">
              {snapshotActive && nowMs !== undefined ? (
                <span className="countdown-pill">
                  <IconClock size={16} />
                  {formatCountdown(activeSnapshot.grant.expires_at, nowMs)} left
                </span>
              ) : (
                <StatusBadge tone="danger">Grant inactive / expired</StatusBadge>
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
              This permission grant is no longer active (revoked or expired).
              Request a fresh read-only grant from the participant to inspect
              their progress again.
            </div>
          ) : (
            <>
              {activeSnapshot.tasks.length === 0 ? (
                <p className="row-item__meta">
                  No tasks published in this session yet.
                </p>
              ) : (
                <div className="stack" role="list" aria-label="Participant task progress and notes">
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
                            ? 'participant-task-item participant-task-item--attention'
                            : 'participant-task-item'
                        }
                      >
                        <div className="participant-task-item__top">
                          <div className="participant-task-item__left">
                            <span className="mono-label">
                              Step {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="participant-task-item__title">
                              {task.title}
                            </span>
                            <StatusBadge
                              tone={progressTone(status)}
                              dot={status === 'done'}
                            >
                              {progressLabel(status)}
                            </StatusBadge>
                          </div>
                          <span className="row-item__meta tabular">
                            {row ? formatClockTime(row.updated_at) : '—'}
                          </span>
                        </div>
                        {noteText ? (
                          <p className="task-note-text">{noteText}</p>
                        ) : (
                          <span className="task-note-text--empty">
                            No note added
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {activeSnapshot.helpRequests.length > 0 && (
                <div className="stack">
                  <span className="mono-label">
                    Participant help context (
                    {activeSnapshot.helpRequests.length})
                  </span>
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
                        <span className="row-item__meta tabular">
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
        </div>
      )}

      <div className="boundary-meta">
        <div className="boundary-meta__item">
          <span className="boundary-meta__label">Provider ID</span>
          <code>{provider.id}</code>
        </div>
        <div className="boundary-meta__item">
          <span className="boundary-meta__label">Grant state</span>
          <code>{resolvedPermissionState}</code>
        </div>
        <div className="boundary-meta__item">
          <span className="boundary-meta__label">Perspective</span>
          <code>{role}</code>
        </div>
      </div>

      <p className="panel__footnote">
        {role === 'instructor'
          ? 'Modular boundary: approved grants expose scoped read-only task progress and notes only. Remote desktop, embedded terminal, co-editing, and remote code execution are not connected or simulated.'
          : 'Consent boundary: instructors cannot inspect your progress snapshot until you approve their read-only request. Grants expire automatically after 15 minutes and can be revoked anytime. No remote desktop or terminal access exists in this build.'}
      </p>
    </section>
  )
}
