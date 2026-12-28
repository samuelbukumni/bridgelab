import { StatusBadge } from '../components/StatusBadge'
import { WorkspaceBoundaryPanel } from '../workspace/WorkspaceBoundaryPanel'

export function InstructorDashboard() {
  return (
    <div className="dashboard" id="instructor-dashboard">
      <div className="dashboard__header">
        <div>
          <p className="eyebrow">Instructor view</p>
          <h1 className="dashboard__title">Instructor Session Console</h1>
          <p className="dashboard__subtitle">
            Run live technical sessions, publish tasks, monitor class progress
            and presence via polling, and request revocable assistance access.
          </p>
        </div>
        <StatusBadge tone="unconnected">
          Backend features not connected yet
        </StatusBadge>
      </div>

      <div className="dashboard-grid dashboard-grid--two">
        <section className="panel" aria-labelledby="instructor-sessions-heading">
          <div className="panel__header">
            <div>
              <p className="panel__kicker">Sessions &amp; join codes</p>
              <h2 id="instructor-sessions-heading" className="panel__title">
                Live session control
              </h2>
            </div>
            <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
          </div>
          <p className="panel__description">
            Create a session to generate a unique join code for participants.
            Requires PostgreSQL tables and RLS policies in Amplify Gen 3.
          </p>
          <div className="placeholder-actions">
            <button
              type="button"
              id="instructor-create-session-btn"
              className="btn btn--primary btn--sm"
              disabled
            >
              Create live session
            </button>
            <span className="placeholder-hint">
              Disabled until the sessions backend is wired
            </span>
          </div>
        </section>

        <section className="panel" aria-labelledby="instructor-tasks-heading">
          <div className="panel__header">
            <div>
              <p className="panel__kicker">Task distribution</p>
              <h2 id="instructor-tasks-heading" className="panel__title">
                Session tasks
              </h2>
            </div>
            <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
          </div>
          <p className="panel__description">
            Publish ordered lab exercises and checklists to participants in the
            active session.
          </p>
          <div className="placeholder-actions">
            <button
              type="button"
              id="instructor-add-task-btn"
              className="btn btn--secondary btn--sm"
              disabled
            >
              Add task
            </button>
            <span className="placeholder-hint">
              Disabled until the tasks API is wired
            </span>
          </div>
        </section>
      </div>

      <div className="dashboard-grid dashboard-grid--two">
        <section className="panel" aria-labelledby="instructor-progress-heading">
          <div className="panel__header">
            <div>
              <p className="panel__kicker">Polling sync</p>
              <h2 id="instructor-progress-heading" className="panel__title">
                Class progress &amp; presence heartbeat
              </h2>
            </div>
            <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
          </div>
          <p className="panel__description">
            Will poll PostgREST for participant task completion status and
            recent presence heartbeats without relying on realtime WebSockets.
          </p>
          <div className="empty-placeholder">
            No live session data. Progress and presence polling will appear here
            once the Postgres + RLS backend is connected.
          </div>
        </section>

        <section className="panel" aria-labelledby="instructor-help-heading">
          <div className="panel__header">
            <div>
              <p className="panel__kicker">Triage</p>
              <h2 id="instructor-help-heading" className="panel__title">
                Help request queue
              </h2>
            </div>
            <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
          </div>
          <p className="panel__description">
            Participants who get stuck can raise a help request so you can
            assist them without interrupting the rest of the class.
          </p>
          <div className="empty-placeholder">
            No help requests loaded. Waiting on backend help-request queries and
            RLS policies.
          </div>
        </section>
      </div>

      <section className="panel" aria-labelledby="instructor-permissions-heading">
        <div className="panel__header">
          <div>
            <p className="panel__kicker">Consent &amp; accountability</p>
            <h2 id="instructor-permissions-heading" className="panel__title">
              Permission requests &amp; audit log
            </h2>
          </div>
          <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
        </div>
        <p className="panel__description">
          Track requested, approved, and revoked workspace assistance grants.
          Every permission transition will be persisted to an append-only audit
          log enforced by PostgreSQL RLS.
        </p>
        <div className="empty-placeholder">
          Permission request, revoke controls, and audit log rows are not yet
          connected to the backend.
        </div>
      </section>

      <WorkspaceBoundaryPanel role="instructor" />
    </div>
  )
}
