import { InstructorBoardPreview } from '../components/InstructorBoardPreview'
import { Navbar } from '../components/Navbar'
import { StatusBadge } from '../components/StatusBadge'
import { authConfig, useAuthSession } from '../lib/auth'
import { dataApiConfig } from '../lib/postgrest'
import { Link } from '../lib/router'

export function LandingPage() {
  const { data } = useAuthSession()
  const backendReady = authConfig.isConfigured && dataApiConfig.isConfigured

  return (
    <div className="page-shell">
      <Navbar />

      <main>
        <div className="landing-hero-wrap">
          <div className="landing-container">
            <section className="hero" aria-labelledby="landing-headline">
              <div className="hero__top">
                <div className="hero__copy">
                  <p className="mono-label mono-label--accent">
                    BridgeLab · Live Technical Workshop Console
                  </p>
                  <h1 id="landing-headline" className="hero__title">
                    Bridging the gap between learning and doing.
                  </h1>
                  <p className="hero__lede">
                    Run hands-on labs where instructors distribute tasks, track
                    class progress through polling, triage help requests, and
                    request revocable read-only access to assist stuck
                    participants — without halting the room.
                  </p>

                  <div className="hero__actions">
                    {data ? (
                      <Link
                        to="/app"
                        id="hero-open-app"
                        className="btn btn--primary btn--lg"
                      >
                        Open workshop console
                      </Link>
                    ) : (
                      <>
                        <Link
                          to="/sign-up"
                          id="hero-create-account"
                          className="btn btn--primary btn--lg"
                        >
                          Create account
                        </Link>
                        <Link
                          to="/sign-in"
                          id="hero-sign-in"
                          className="btn btn--secondary btn--lg"
                        >
                          Sign in
                        </Link>
                      </>
                    )}
                    <Link
                      to="/app/instructor"
                      id="hero-protected-app"
                      className="btn btn--ghost btn--lg"
                    >
                      Open /app
                    </Link>
                  </div>
                </div>

                <aside
                  className="hero__specs"
                  aria-label="Technical architecture summary"
                >
                  <div className="hero__spec-row">
                    <span className="hero__spec-key">Runtime stack</span>
                    <span className="hero__spec-val">
                      AWS Amplify Gen 3 · Postgres 17 · PostgREST
                    </span>
                  </div>
                  <div className="hero__spec-row">
                    <span className="hero__spec-key">Authorization</span>
                    <span className="hero__spec-val">
                      Better Auth JWT + deny-by-default RLS
                    </span>
                  </div>
                  <div className="hero__spec-row">
                    <span className="hero__spec-key">Assistance boundary</span>
                    <span className="hero__spec-val">
                      15m read-only grant · participant revocable
                    </span>
                  </div>
                </aside>
              </div>

              <InstructorBoardPreview />
            </section>
          </div>
        </div>

        <section
          id="workflow"
          className="landing-section"
          aria-labelledby="workflow-heading"
        >
          <div className="landing-container">
            <div className="section-header">
              <div>
                <p className="mono-label mono-label--accent">01 — 03 Workflow</p>
                <h2 id="workflow-heading">
                  Built for live rooms, not passive course checklists.
                </h2>
              </div>
              <p className="section-header__desc">
                Every session runs through typed PostgreSQL RPCs and
                Row-Level Security policies. No WebSocket servers required in
                the MVP — predictable 4-second polling keeps the instructor
                console and participant views synchronized.
              </p>
            </div>

            <div className="workflow-sequence">
              <article className="workflow-step">
                <span className="workflow-step__num">01</span>
                <div className="workflow-step__body">
                  <h3>Open a session with a one-time join code</h3>
                  <p>
                    Instructors create a session and publish ordered exercises.
                    PostgreSQL generates an unambiguous 8-character code,
                    stores only its SHA-256 digest, and returns the plaintext
                    code once to share with the room.
                  </p>
                </div>
                <div className="workflow-artifact" aria-hidden="true">
                  <div className="workflow-artifact__head">
                    <span>POST /rest/rpc/create_session</span>
                    <span>SECURITY DEFINER</span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">join_code: </span>
                    <span className="workflow-artifact__accent">
                      &quot;K7M4-Q9PX&quot;
                    </span>
                    <span className="workflow-artifact__key"> (shown once)</span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">stored_as: </span>
                    <span className="workflow-artifact__val">
                      sha256(normalized_code)
                    </span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">session_ttl: </span>
                    <span className="workflow-artifact__val">8 hours</span>
                  </div>
                </div>
              </article>

              <article className="workflow-step">
                <span className="workflow-step__num">02</span>
                <div className="workflow-step__body">
                  <h3>Monitor progress, heartbeats, and queued blockers</h3>
                  <p>
                    Participants join with the code, update each task across{' '}
                    <code>not_started</code>, <code>in_progress</code>,{' '}
                    <code>done</code>, or <code>stuck</code>, send periodic
                    presence heartbeats, and submit scoped help requests linked
                    to the exact task blocking them.
                  </p>
                </div>
                <div className="workflow-artifact" aria-hidden="true">
                  <div className="workflow-artifact__head">
                    <span>POLLING LOOP · 4000ms</span>
                    <span>RLS SCOPED</span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">progress: </span>
                    <span className="workflow-artifact__val">
                      upsert(task_id, user_id, status, note)
                    </span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">presence: </span>
                    <span className="workflow-artifact__val">
                      rpc/heartbeat -&gt; last_seen_at
                    </span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">triage: </span>
                    <span className="workflow-artifact__accent">
                      open -&gt; claimed -&gt; resolved
                    </span>
                  </div>
                </div>
              </article>

              <article className="workflow-step">
                <span className="workflow-step__num">03</span>
                <div className="workflow-step__body">
                  <h3>Assist with explicit, revocable read-only consent</h3>
                  <p>
                    When a participant needs help, the instructor requests a{' '}
                    <code>read_only</code> grant. Only the target participant
                    can approve, deny, or revoke it. Approval grants a
                    15-minute read-only view of tasks and progress notes behind
                    the <code>WorkspaceProvider</code> boundary.
                  </p>
                </div>
                <div className="workflow-artifact" aria-hidden="true">
                  <div className="workflow-artifact__head">
                    <span>CONSENT &amp; AUDIT LOG</span>
                    <span>APPEND-ONLY</span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">scope: </span>
                    <span className="workflow-artifact__accent">read_only</span>
                    <span className="workflow-artifact__key">
                      {' '}
                      (task status + notes)
                    </span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">authority: </span>
                    <span className="workflow-artifact__val">
                      participant_id = auth.uid()
                    </span>
                  </div>
                  <div>
                    <span className="workflow-artifact__key">audit: </span>
                    <span className="workflow-artifact__val">
                      requested · approved · revoked · expired
                    </span>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section
          id="consent"
          className="landing-section"
          aria-labelledby="consent-heading"
        >
          <div className="landing-container">
            <div className="section-header">
              <div>
                <p className="mono-label mono-label--accent">
                  Permission &amp; Consent Model
                </p>
                <h2 id="consent-heading">
                  Participant authority enforced in PostgreSQL, not UI prose.
                </h2>
              </div>
              <p className="section-header__desc">
                Instructors cannot silently inspect a participant&apos;s
                workspace or alter consent records. Every transition runs inside
                auditable <code>SECURITY DEFINER</code> RPCs with immutable
                audit-log entries.
              </p>
            </div>

            <div className="consent-grid">
              <div className="arch-panel">
                <div className="arch-panel__head">
                  <h3>Grant lifecycle &amp; RLS invariants</h3>
                  <StatusBadge tone="ready">PostgreSQL RLS</StatusBadge>
                </div>

                <div className="state-flow" aria-label="Permission state flow">
                  <span className="state-flow__node">requested</span>
                  <span className="state-flow__arrow" aria-hidden="true">
                    -&gt;
                  </span>
                  <span className="state-flow__node state-flow__node--accent">
                    approved (15m)
                  </span>
                  <span className="state-flow__arrow" aria-hidden="true">
                    -&gt;
                  </span>
                  <span className="state-flow__node">revoked / expired</span>
                </div>

                <ul className="invariant-list">
                  <li>
                    <strong>Consent authority</strong>
                    <span>Only target participant can approve, deny, revoke</span>
                  </li>
                  <li>
                    <strong>Audit log immutability</strong>
                    <span>Zero direct client inserts; written by RPCs only</span>
                  </li>
                  <li>
                    <strong>Anonymous access</strong>
                    <span>All public tables revoke anon privileges</span>
                  </li>
                  <li>
                    <strong>Join code storage</strong>
                    <span>SHA-256 hex digest only; plaintext never stored</span>
                  </li>
                </ul>
              </div>

              <div className="arch-panel">
                <div className="arch-panel__head">
                  <h3>Honest MVP scope &amp; workspace boundary</h3>
                  <StatusBadge tone={backendReady ? 'ready' : 'unconnected'}>
                    {backendReady
                      ? 'Backend configured'
                      : 'Env config required'}
                  </StatusBadge>
                </div>

                <p className="panel__description">
                  BridgeLab separates session orchestration from external
                  workspace runtimes via <code>src/workspace/</code>. In this
                  MVP, granted access exposes a scoped read-only task/progress
                  snapshot — never a fake terminal or simulated desktop.
                </p>

                <ul className="invariant-list">
                  <li>
                    <strong>Wired in this build</strong>
                    <span>
                      Auth, sessions, tasks, progress, heartbeats, help,
                      permissions, audit log
                    </span>
                  </li>
                  <li>
                    <strong>Read-only assistance view</strong>
                    <span>
                      Participant task statuses, notes &amp; active blockers
                    </span>
                  </li>
                  <li>
                    <strong>Out of scope for MVP</strong>
                    <span>
                      Remote desktop, embedded terminal, co-editing, code
                      runners
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <span>
            BridgeLab · Bridging the gap between learning and doing.
          </span>
          <div className="site-footer__links">
            <Link to="/sign-in">Sign in</Link>
            <Link to="/sign-up">Create account</Link>
            <Link to="/app">Console</Link>
            <span>MIT · AWS Amplify Gen 3</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
