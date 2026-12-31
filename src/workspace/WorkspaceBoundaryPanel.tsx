import { IconChevronDown, IconClock, IconShield } from '../components/Icons'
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
}: WorkspaceBoundaryPanelProps) {
  const provider = useWorkspaceProvider()
  const resolvedPermissionState =
    permissionState ?? provider.getPermissionStatus()

  const snapshotActive =
    activeSnapshot !== null &&
    nowMs !== undefined &&
    isPermissionGrantCurrentlyActive(activeSnapshot.grant, nowMs)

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
              read-only grant from the participant to inspect their progress
              again.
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
              ? 'Approved grants share a timed, read-only view of the participant’s task progress, notes, and help messages. Live remote desktop, terminal, and code execution runtimes are not yet connected.'
              : 'Approving a request grants your instructor a timed 15-minute read-only assistance view of your task statuses, notes, and help messages. Access expires automatically after 15 minutes and can be revoked anytime. Live remote desktop and terminal runtimes are not yet connected.'}
          </p>
          <div className="capability-row">
            <StatusBadge tone={provider.connected ? 'ready' : 'unconnected'} dot>
              {provider.connected
                ? 'Read-only progress snapshots connected'
                : 'Workspace not yet connected'}
            </StatusBadge>
            <StatusBadge tone="neutral">
              External runtime: not yet connected
            </StatusBadge>
          </div>
        </div>
      </details>
    </div>
  )
}
