import { StatusBadge } from '../components/StatusBadge'
import { WorkspaceBoundaryPanel } from '../workspace/WorkspaceBoundaryPanel'

export function ParticipantDashboard() {
  return (
    <div className="dashboard" id="participant-dashboard">
      <div className="dashboard__header">
        <div>
          <p className="eyebrow">Participant view</p>
          <h1 className="dashboard__title">Participant Learning Space</h1>
          <p className="dashboard__subtitle">
            Join an instructor&apos;s session with a join code, work through
            assigned tasks, ask for help when stuck, and control permission to
            your workspace.
          </p>
        </div>
        <StatusBadge tone="unconnected">
          Backend features not connected yet
        </StatusBadge>
      </div>

      <section className="panel" aria-labelledby="participant-join-heading">
        <div className="panel__header">
          <div>
            <p className="panel__kicker">Session enrollment</p>
            <h2 id="participant-join-heading" className="panel__title">
              Join a live session
            </h2>
          </div>
          <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
        </div>
        <p className="panel__description">
          Enter the join code shared by your instructor to attach your account
          to a live session.
        </p>

        <div className="join-placeholder">
          <label htmlFor="participant-join-code" className="sr-only">
            Session join code
          </label>
          <input
            id="participant-join-code"
            type="text"
            placeholder="e.g. LAB-4821 (not connected yet)"
            disabled
          />
          <button
            type="button"
            id="participant-join-submit"
            className="btn btn--primary btn--sm"
            disabled
          >
            Join session
          </button>
        </div>
      </section>

      <div className="dashboard-grid dashboard-grid--two">
        <section className="panel" aria-labelledby="participant-tasks-heading">
          <div className="panel__header">
            <div>
              <p className="panel__kicker">Hands-on progress</p>
              <h2 id="participant-tasks-heading" className="panel__title">
                Assigned tasks
              </h2>
            </div>
            <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
          </div>
          <p className="panel__description">
            Tasks published by your instructor will appear here with progress
            status updates (not started, in progress, done).
          </p>
          <div className="empty-placeholder">
            No session tasks loaded yet. Task fetching and progress mutations
            are waiting on the Postgres + RLS backend.
          </div>
        </section>

        <section
          className="panel"
          aria-labelledby="participant-presence-heading"
        >
          <div className="panel__header">
            <div>
              <p className="panel__kicker">Polling heartbeat &amp; help</p>
              <h2 id="participant-presence-heading" className="panel__title">
                Presence &amp; ask for help
              </h2>
            </div>
            <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
          </div>
          <p className="panel__description">
            Your browser will send periodic presence heartbeats via polling
            while active in a session, and let you signal the instructor if you
            get stuck.
          </p>
          <div className="placeholder-actions">
            <button
              type="button"
              id="participant-request-help-btn"
              className="btn btn--secondary btn--sm"
              disabled
            >
              Request instructor help
            </button>
            <span className="placeholder-hint">
              Heartbeat &amp; help queue are not connected yet
            </span>
          </div>
        </section>
      </div>

      <section
        className="panel"
        aria-labelledby="participant-permissions-heading"
      >
        <div className="panel__header">
          <div>
            <p className="panel__kicker">Consent &amp; audit trail</p>
            <h2 id="participant-permissions-heading" className="panel__title">
              Workspace access permissions
            </h2>
          </div>
          <StatusBadge tone="unconnected">Not yet connected</StatusBadge>
        </div>
        <p className="panel__description">
          When an instructor asks to inspect your workspace, the request will
          appear here so you can explicitly approve or revoke access at any
          time. Every approval and revocation will be logged for transparency.
        </p>
        <div className="placeholder-actions">
          <button
            type="button"
            id="participant-approve-perm-btn"
            className="btn btn--secondary btn--sm"
            disabled
          >
            Approve request
          </button>
          <button
            type="button"
            id="participant-revoke-perm-btn"
            className="btn btn--ghost btn--sm"
            disabled
          >
            Revoke active access
          </button>
          <span className="placeholder-hint">
            Permission workflow &amp; audit log are not connected yet
          </span>
        </div>
      </section>

      <WorkspaceBoundaryPanel role="participant" />
    </div>
  )
}
