import {
  IconChatBubble,
  IconCheck,
  IconClock,
  IconShield,
  StatRing,
} from './Icons'
import { StatusBadge } from './StatusBadge'

interface PreviewParticipant {
  name: string
  initials: string
  online: boolean
  completed: number
  total: number
  stepLabel: string
  needsHelp?: boolean
}

const PREVIEW_PARTICIPANTS: readonly PreviewParticipant[] = [
  {
    name: 'Ada Okonkwo',
    initials: 'AO',
    online: true,
    completed: 5,
    total: 5,
    stepLabel: 'All tasks done',
  },
  {
    name: 'Tunde Balogun',
    initials: 'TB',
    online: true,
    completed: 3,
    total: 5,
    stepLabel: 'Needs help · Step 4',
    needsHelp: true,
  },
  {
    name: 'Mei Lin',
    initials: 'ML',
    online: true,
    completed: 4,
    total: 5,
    stepLabel: 'Working on Step 5',
  },
  {
    name: 'Sam Okafor',
    initials: 'SO',
    online: false,
    completed: 2,
    total: 5,
    stepLabel: 'Away · 2m',
  },
]

const PREVIEW_TASKS = [
  { label: 'Set up starter project', state: 'done' as const },
  { label: 'Create /users route', state: 'done' as const },
  { label: 'Return sample JSON', state: 'done' as const },
  { label: 'Add a POST route', state: 'next' as const },
  { label: 'Test with sample payloads', state: 'upcoming' as const },
]

/**
 * Illustrative product card mirroring the approved BridgeLab reference layout:
 * participants, task checklist, circular amber progress rings, help bubble, and
 * a timed read-only permission card. Clearly marked as a sample preview.
 */
export function InstructorBoardPreview() {
  return (
    <figure
      className="preview-card-shell"
      aria-label="Sample workshop preview showing participants, today's tasks checklist, circular amber progress rings, a help bubble, and an approved read-only permission card"
    >
      <div className="preview-card__top">
        <div className="preview-card__session">
          <span className="preview-live-pill">
            <span className="preview-live-pill__dot" aria-hidden="true" />
            LIVE SAMPLE
          </span>
          <div>
            <div className="preview-card__title">
              Python: Build a REST API
            </div>
            <div className="preview-card__subline">
              Join code <strong className="preview-code-inline">K7M4-Q9PX</strong> · Instructor-led
            </div>
          </div>
        </div>

        <div className="preview-card__meta">
          <div className="avatar-stack" aria-hidden="true">
            {PREVIEW_PARTICIPANTS.map((p) => (
              <span
                key={p.initials}
                className={
                  p.needsHelp
                    ? 'avatar-stack__item avatar-stack__item--amber'
                    : 'avatar-stack__item'
                }
              >
                {p.initials}
              </span>
            ))}
          </div>
          <StatusBadge tone="ready" dot>
            3 of 4 active
          </StatusBadge>
        </div>
      </div>

      <div className="preview-card__grid preview-card__grid--three">
        {/* Left column: Participants + amber progress bars + permission footer */}
        <div className="preview-col preview-subpanel">
          <div className="preview-col__head">
            <span className="mono-label">Participants</span>
            <span className="mono-label tabular">4 joined</span>
          </div>

          <div className="preview-participant-list">
            {PREVIEW_PARTICIPANTS.map((person) => {
              const pct = Math.round((person.completed / person.total) * 100)
              return (
                <div
                  key={person.name}
                  className={
                    person.needsHelp
                      ? 'preview-participant preview-participant--attention'
                      : 'preview-participant'
                  }
                >
                  <div className="preview-participant__row-top">
                    <div className="preview-participant__left">
                      <span
                        className={
                          person.needsHelp
                            ? 'avatar-circle avatar-circle--amber'
                            : 'avatar-circle'
                        }
                        aria-hidden="true"
                      >
                        {person.initials}
                        <span
                          className={
                            person.online
                              ? 'avatar-circle__dot'
                              : 'avatar-circle__dot avatar-circle__dot--idle'
                          }
                        />
                      </span>
                      <div className="preview-participant__info">
                        <span className="preview-participant__name">
                          {person.name}
                        </span>
                        <span className="preview-participant__sub">
                          {person.stepLabel}
                        </span>
                      </div>
                    </div>
                    <span className="ring-label">
                      {person.completed}/{person.total}
                    </span>
                  </div>

                  <div className="progress-bar" aria-hidden="true">
                    <div
                      className="progress-bar__fill"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          <div className="preview-permission-foot">
            <span className="preview-permission-foot__text">
              Tunde shared read-only notes
            </span>
            <span className="badge badge--warning">
              <IconShield size={13} />
              With permission
            </span>
          </div>
        </div>

        {/* Middle column: Today's tasks checklist */}
        <div className="preview-col preview-subpanel">
          <div className="preview-col__head">
            <span className="preview-col__title">Today&apos;s tasks</span>
            <span className="badge badge--warning tabular">3 of 5 done</span>
          </div>

          <div className="preview-task-list">
            {PREVIEW_TASKS.map((item) => (
              <div
                key={item.label}
                className={
                  item.state === 'done'
                    ? 'preview-task-row preview-task-row--done'
                    : 'preview-task-row'
                }
              >
                <span
                  className={
                    item.state === 'done'
                      ? 'check-square check-square--done'
                      : 'check-square'
                  }
                  aria-hidden="true"
                >
                  {item.state === 'done' && <IconCheck size={13} />}
                </span>
                <span className="preview-task-row__label">{item.label}</span>
                {item.state === 'next' && (
                  <span className="preview-next-pill">Next</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right column: Session progress rings + help bubble + consent timer card */}
        <div className="preview-col">
          <div className="preview-subpanel">
            <div className="preview-col__head">
              <span className="preview-col__title">Session progress</span>
            </div>
            <div className="stat-rings-row">
              <StatRing percent={80} label="Tasks" size={64} />
              <StatRing percent={60} label="Questions" size={64} />
              <StatRing percent={75} label="Active" size={64} />
            </div>
          </div>

          <div className="help-bubble help-bubble--lifted">
            <div className="help-bubble__head">
              <span className="help-bubble__author">
                <IconChatBubble size={16} />
                Tunde B.
              </span>
              <span className="mono-label tabular">2m ago</span>
            </div>
            <div className="help-bubble__row">
              <p className="help-bubble__quote">
                Need a hand with the POST route — getting a validation error.
              </p>
              <span className="preview-help-chip">Help</span>
            </div>
          </div>

          <div className="permission-preview-card">
            <div className="permission-preview-card__top">
              <span className="permission-preview-card__title">
                <IconShield size={17} style={{ color: 'var(--accent)' }} />
                Read-only help active
              </span>
              <span className="countdown-pill countdown-pill--compact">
                <IconClock size={14} />
                14:22 left
              </span>
            </div>
            <p className="permission-preview-card__desc">
              Scoped to task statuses &amp; notes. Tunde can revoke anytime.
            </p>
          </div>
        </div>
      </div>
    </figure>
  )
}
