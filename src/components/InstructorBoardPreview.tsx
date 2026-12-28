import { StatusBadge } from './StatusBadge'

interface PreviewParticipant {
  handle: string
  id: string
  online: boolean
  lastSeen: string
  segments: readonly ('done' | 'active' | 'stuck' | 'empty')[]
  state: 'done' | 'in_progress' | 'stuck' | 'not_started'
  stateLabel: string
  tone: 'ready' | 'info' | 'warning' | 'neutral'
}

const PREVIEW_PARTICIPANTS: readonly PreviewParticipant[] = [
  {
    handle: 'ada.okonkwo',
    id: 'usr_9f41a',
    online: true,
    lastSeen: '2s ago',
    segments: ['done', 'done', 'done', 'done'],
    state: 'done',
    stateLabel: '4/4 done',
    tone: 'ready',
  },
  {
    handle: 'tunde.balogun',
    id: 'usr_3c82e',
    online: true,
    lastSeen: '4s ago',
    segments: ['done', 'done', 'stuck', 'empty'],
    state: 'stuck',
    stateLabel: 'stuck · T03',
    tone: 'warning',
  },
  {
    handle: 'mei.lin',
    id: 'usr_7b10d',
    online: true,
    lastSeen: '3s ago',
    segments: ['done', 'done', 'active', 'empty'],
    state: 'in_progress',
    stateLabel: 'in_progress',
    tone: 'info',
  },
  {
    handle: 'sam.okafor',
    id: 'usr_5a64c',
    online: false,
    lastSeen: '2m ago',
    segments: ['done', 'empty', 'empty', 'empty'],
    state: 'not_started',
    stateLabel: 'idle · 1/4',
    tone: 'neutral',
  },
]

/**
 * Static illustrative UI preview of the BridgeLab Instructor Session Console.
 * Explicitly labelled as a product preview so it never implies fabricated live data.
 */
export function InstructorBoardPreview() {
  return (
    <figure
      className="preview-frame"
      aria-label="Illustrative product preview of the BridgeLab Instructor Session Board"
    >
      <div className="preview-chrome">
        <div className="preview-chrome__left">
          <span className="preview-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="preview-session-id">
            session / PostgreSQL RLS &amp; PostgREST Lab
          </span>
          <span className="preview-code-pill">JOIN CODE: K7M4-Q9PX</span>
        </div>

        <div className="preview-chrome__right">
          <StatusBadge tone="ready" dot>
            polling 4s
          </StatusBadge>
          <span className="preview-disclaimer">
            Product preview · illustrative data
          </span>
        </div>
      </div>

      <div className="preview-body">
        <div className="preview-pane">
          <div className="preview-pane__head">
            <span className="preview-pane__title">
              Class progress &amp; presence
            </span>
            <span className="mono-label tabular">3 online / 4 joined</span>
          </div>

          <div className="table-wrap">
            <table className="preview-table">
              <thead>
                <tr>
                  <th>Participant</th>
                  <th>Tasks (4)</th>
                  <th>State</th>
                  <th>Heartbeat</th>
                </tr>
              </thead>
              <tbody>
                {PREVIEW_PARTICIPANTS.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div className="preview-table__name">
                        <span
                          className={
                            row.online
                              ? 'presence-dot'
                              : 'presence-dot presence-dot--idle'
                          }
                          aria-hidden="true"
                        />
                        <span>{row.handle}</span>
                      </div>
                    </td>
                    <td>
                      <div
                        className="progress-track"
                        aria-label={`${row.handle} task progress`}
                      >
                        {row.segments.map((seg, idx) => (
                          <span
                            key={`${row.id}-${idx}`}
                            className={
                              seg === 'empty'
                                ? 'progress-seg'
                                : `progress-seg progress-seg--${seg}`
                            }
                          />
                        ))}
                      </div>
                    </td>
                    <td>
                      <StatusBadge tone={row.tone}>{row.stateLabel}</StatusBadge>
                    </td>
                    <td className="cell-mono tabular">{row.lastSeen}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="preview-pane">
          <div className="preview-pane__head">
            <span className="preview-pane__title">
              Help queue &amp; consent grant
            </span>
            <span className="mono-label">1 open · 1 active grant</span>
          </div>

          <div className="preview-card">
            <div className="preview-card__top">
              <span className="mono-label">HELP REQUEST · T03</span>
              <StatusBadge tone="warning">open</StatusBadge>
            </div>
            <p className="preview-card__msg">
              &ldquo;PostgREST returns <code>42501</code> when upserting{' '}
              <code>task_progress</code> after enabling RLS on the table.&rdquo;
            </p>
            <div className="preview-card__meta">
              <span>tunde.balogun · usr_3c82e</span>
              <span>task: Verify JWT policy</span>
            </div>
          </div>

          <div className="preview-card preview-card--consent">
            <div className="preview-card__top">
              <span className="mono-label mono-label--accent">
                PERMISSION GRANT · READ_ONLY
              </span>
              <span className="countdown-pill">14:22 left</span>
            </div>
            <p className="preview-card__msg">
              Participant approved scoped read-only task &amp; progress snapshot.
              Participant retains immediate revoke control.
            </p>
            <div className="preview-audit">
              <div className="preview-audit__line">
                <span className="preview-audit__action">
                  permission.approved
                </span>
                <span className="tabular">09:41:18 UTC</span>
              </div>
              <div className="preview-audit__line">
                <span className="preview-audit__action">
                  permission.requested
                </span>
                <span className="tabular">09:41:04 UTC</span>
              </div>
              <div className="preview-audit__line">
                <span className="preview-audit__action">help.requested</span>
                <span className="tabular">09:40:49 UTC</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </figure>
  )
}
