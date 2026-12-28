import { BrandLogoMark, IconClock, IconLock, IconShield } from './Icons'

interface WindowParticipant {
  name: string
  initials: string
  online: boolean
  completed: number
  total: number
  statusLabel: string
  note: string
  helpActive?: boolean
}

const PARTICIPANTS: readonly WindowParticipant[] = [
  {
    name: 'Adaeze O.',
    initials: 'AO',
    online: true,
    completed: 5,
    total: 5,
    statusLabel: 'Done',
    note: 'All endpoints passing curl checks',
  },
  {
    name: 'Tunde B.',
    initials: 'TB',
    online: true,
    completed: 3,
    total: 5,
    statusLabel: 'Help requested',
    note: 'POST /users returns 422 on JSON body',
    helpActive: true,
  },
  {
    name: 'Kemi A.',
    initials: 'KA',
    online: true,
    completed: 4,
    total: 5,
    statusLabel: 'In progress',
    note: 'Testing validation rules on step 4',
  },
  {
    name: 'Chidi E.',
    initials: 'CE',
    online: true,
    completed: 2,
    total: 5,
    statusLabel: 'In progress',
    note: 'Setting up /users route handler',
  },
  {
    name: 'Ngozi I.',
    initials: 'NI',
    online: false,
    completed: 4,
    total: 5,
    statusLabel: 'Away · 3m',
    note: 'Returned sample JSON payload',
  },
]

const FEATURED_PARTICIPANT = PARTICIPANTS[1]

/**
 * Realistic BridgeLab session window showing the actual product structure:
 * desktop renders browser chrome, session sidebar, aligned participant table
 * with a highlighted help request row, and an active read-only permission card.
 * Mobile (375px) renders a focused view: one highlighted participant row and
 * the permission card without squeezing the full dashboard.
 */
export function InstructorBoardPreview() {
  return (
    <figure
      className="product-window"
      aria-label="BridgeLab live workshop view showing participant progress, a highlighted help request from Tunde B., and a timed read-only permission card"
    >
      {/* Browser chrome bar */}
      <div className="product-window__chrome" aria-hidden="true">
        <div className="product-window__dots">
          <span />
          <span />
          <span />
        </div>
        <div className="product-window__url">
          <IconLock size={12} />
          <span className="product-window__url-text mono-text">
            app.bridgelab.dev/sessions/k7m4-q9px
          </span>
        </div>
        <div className="product-window__chrome-spacer" />
      </div>

      {/* Desktop full workspace view */}
      <div className="product-window__body product-window__body--desktop">
        <aside className="pw-sidebar" aria-hidden="true">
          <div className="pw-sidebar__brand">
            <BrandLogoMark size={20} />
            <span>BridgeLab</span>
          </div>

          <div className="pw-segmented">
            <span className="pw-segmented__item pw-segmented__item--active">
              Instructor
            </span>
            <span className="pw-segmented__item">Participant</span>
          </div>

          <div className="pw-nav-group">
            <span className="pw-nav-group__label">Sessions</span>
            <div className="pw-nav-item pw-nav-item--active">
              <span className="pw-nav-item__title">Python REST API Lab</span>
              <span className="pw-nav-item__meta mono-text">K7M4-Q9PX</span>
            </div>
            <div className="pw-nav-item">
              <span className="pw-nav-item__title">PostgreSQL RLS Basics</span>
              <span className="pw-nav-item__meta">Ended · Tue</span>
            </div>
            <div className="pw-nav-item">
              <span className="pw-nav-item__title">Git &amp; PR Workflows</span>
              <span className="pw-nav-item__meta">Ended · Mon</span>
            </div>
          </div>

          <div className="pw-nav-group pw-nav-group--bottom">
            <span className="pw-nav-group__label">Room views</span>
            <div className="pw-subnav-item pw-subnav-item--active">
              <span>Class progress</span>
              <span className="tabular">5</span>
            </div>
            <div className="pw-subnav-item">
              <span>Help queue</span>
              <span className="pw-count-amber tabular">1</span>
            </div>
            <div className="pw-subnav-item">
              <span>Permissions</span>
              <span className="tabular">1</span>
            </div>
          </div>
        </aside>

        <div className="pw-main">
          <div className="pw-header">
            <div className="pw-header__title-group">
              <div className="pw-header__title-row">
                <span className="pw-header__title">Python REST API Lab</span>
                <span className="pw-live-indicator">
                  <span className="presence-dot" aria-hidden="true" />
                  4 of 5 active
                </span>
              </div>
              <span className="pw-header__sub">
                Join code <span className="mono-text pw-code">K7M4-Q9PX</span> ·
                5 workshop tasks
              </span>
            </div>
            <span className="pw-header__cta" aria-hidden="true">
              + New task
            </span>
          </div>

          <div
            className="pw-table"
            role="table"
            aria-label="Workshop participants"
          >
            <div className="pw-table__head" role="row">
              <span role="columnheader">Participant</span>
              <span role="columnheader">Progress</span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Latest note</span>
            </div>

            {PARTICIPANTS.map((person) => {
              const pct = Math.round((person.completed / person.total) * 100)
              return (
                <div
                  key={person.name}
                  role="row"
                  className={
                    person.helpActive
                      ? 'pw-table__row pw-table__row--help'
                      : 'pw-table__row'
                  }
                >
                  <div className="pw-cell-person" role="cell">
                    <span
                      className={
                        person.helpActive
                          ? 'pw-avatar pw-avatar--amber'
                          : 'pw-avatar'
                      }
                      aria-hidden="true"
                    >
                      {person.initials}
                      <span
                        className={
                          person.online
                            ? 'pw-avatar__dot'
                            : 'pw-avatar__dot pw-avatar__dot--away'
                        }
                      />
                    </span>
                    <span className="pw-person-name">{person.name}</span>
                  </div>

                  <div className="pw-cell-progress" role="cell">
                    <div className="pw-bar" aria-hidden="true">
                      <div
                        className="pw-bar__fill"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="pw-bar__count tabular">
                      {person.completed}/{person.total}
                    </span>
                  </div>

                  <div className="pw-cell-status" role="cell">
                    <span
                      className={
                        person.helpActive
                          ? 'pw-status pw-status--amber'
                          : person.completed === person.total
                            ? 'pw-status pw-status--done'
                            : 'pw-status'
                      }
                    >
                      {person.statusLabel}
                    </span>
                  </div>

                  <div className="pw-cell-note" role="cell">
                    <span className="pw-cell-note__text">{person.note}</span>
                    {person.helpActive && (
                      <span className="pw-review-pill">Inspect</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="pw-permission-card">
            <div className="pw-permission-card__left">
              <span className="pw-permission-card__icon" aria-hidden="true">
                <IconShield size={16} />
              </span>
              <div className="pw-permission-card__copy">
                <span className="pw-permission-card__title">
                  Read-only access active · Tunde B.
                </span>
                <span className="pw-permission-card__sub">
                  Viewing task statuses and notes · Approved{' '}
                  <span className="mono-text">10:42</span> · Revocable anytime
                </span>
              </div>
            </div>
            <div className="pw-permission-card__right">
              <span className="pw-timer mono-text">
                <IconClock size={13} />
                13:48 left
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Deliberate mobile-only simplified product visual (375px) */}
      <div className="product-window__body product-window__body--mobile">
        <div className="pw-mobile-head">
          <div>
            <div className="pw-header__title">Python REST API Lab</div>
            <div className="pw-header__sub">
              Code <span className="mono-text pw-code">K7M4-Q9PX</span> · 4 of 5 active
            </div>
          </div>
          <span className="presence-dot" aria-hidden="true" />
        </div>

        <div className="pw-mobile-row">
          <div className="pw-mobile-row__top">
            <div className="pw-cell-person">
              <span className="pw-avatar pw-avatar--amber" aria-hidden="true">
                {FEATURED_PARTICIPANT.initials}
                <span className="pw-avatar__dot" />
              </span>
              <div>
                <div className="pw-person-name">{FEATURED_PARTICIPANT.name}</div>
                <div className="pw-mobile-row__step">Step 4 of 5</div>
              </div>
            </div>
            <span className="pw-status pw-status--amber">
              {FEATURED_PARTICIPANT.statusLabel}
            </span>
          </div>

          <div className="pw-cell-progress">
            <div className="pw-bar" aria-hidden="true">
              <div className="pw-bar__fill" style={{ width: '60%' }} />
            </div>
            <span className="pw-bar__count tabular">3/5</span>
          </div>

          <p className="pw-mobile-row__note">{FEATURED_PARTICIPANT.note}</p>
        </div>

        <div className="pw-permission-card pw-permission-card--mobile">
          <div className="pw-permission-card__left">
            <span className="pw-permission-card__icon" aria-hidden="true">
              <IconShield size={16} />
            </span>
            <div className="pw-permission-card__copy">
              <span className="pw-permission-card__title">
                Read-only access active
              </span>
              <span className="pw-permission-card__sub">
                Task progress &amp; notes only · Tunde can revoke anytime
              </span>
            </div>
          </div>
          <span className="pw-timer mono-text">
            <IconClock size={13} />
            13:48 left
          </span>
        </div>
      </div>
    </figure>
  )
}
