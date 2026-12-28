import { Navbar } from '../components/Navbar'
import { StatusBadge } from '../components/StatusBadge'
import { authConfig, useAuthSession } from '../lib/auth'
import { Link } from '../lib/router'

export function LandingPage() {
  const { data } = useAuthSession()

  return (
    <div className="page-shell">
      <Navbar />

      <main className="landing-main">
        <section className="hero" aria-labelledby="landing-headline">
          <p className="eyebrow">BridgeLab</p>
          <h1 id="landing-headline" className="hero__title">
            Bridging the gap between learning and doing.
          </h1>
          <p className="hero__lede">
            Instructors run live technical sessions, distribute tasks, see who is
            stuck, and request permission to help inside a participant&apos;s
            workspace — without stopping the whole class.
          </p>

          <div className="hero__actions">
            {data ? (
              <Link to="/app" id="hero-open-app" className="btn btn--primary">
                Open BridgeLab workspace
              </Link>
            ) : (
              <>
                <Link
                  to="/sign-up"
                  id="hero-create-account"
                  className="btn btn--primary"
                >
                  Create an account
                </Link>
                <Link
                  to="/sign-in"
                  id="hero-sign-in"
                  className="btn btn--secondary"
                >
                  Sign in
                </Link>
              </>
            )}
            <Link to="/app" id="hero-protected-app" className="btn btn--ghost">
              Protected /app shell
            </Link>
          </div>

          <p className="hero__meta">
            Open-source project for the AWS Amplify Your Ideas hackathon (Social
            Good) · Built on AWS Amplify Gen 3 (PostgreSQL, Row-Level Security,
            managed Better Auth, and PostgREST Data API).
          </p>
        </section>

        <section className="workflow-section" aria-labelledby="workflow-heading">
          <div className="section-heading">
            <p className="eyebrow">How BridgeLab works</p>
            <h2 id="workflow-heading">
              Structured live sessions with consent-first assistance
            </h2>
          </div>

          <div className="workflow-grid">
            <article className="info-card">
              <span className="info-card__step">01</span>
              <h3>Live sessions &amp; join codes</h3>
              <p>
                Instructors open a session with a join code and distribute
                step-by-step technical tasks to every participant at once.
              </p>
            </article>

            <article className="info-card">
              <span className="info-card__step">02</span>
              <h3>Progress, presence &amp; help queue</h3>
              <p>
                Participants update task progress, emit lightweight presence
                heartbeats via polling, and raise a help request when blocked.
              </p>
            </article>

            <article className="info-card">
              <span className="info-card__step">03</span>
              <h3>Revocable permission &amp; audit log</h3>
              <p>
                Instructors request scoped workspace access; participants
                explicitly approve or revoke it at any time, with every action
                recorded in an audit log behind a modular{' '}
                <code>WorkspaceProvider</code> boundary.
              </p>
            </article>
          </div>
        </section>

        <section className="status-section" aria-labelledby="status-heading">
          <div className="status-card">
            <div className="status-card__header">
              <div>
                <p className="eyebrow">Honest build status</p>
                <h2 id="status-heading">What is live vs. placeholder today</h2>
              </div>
              <StatusBadge tone={authConfig.isConfigured ? 'ready' : 'unconnected'}>
                {authConfig.isConfigured
                  ? 'Auth endpoint configured'
                  : 'Backend not yet connected'}
              </StatusBadge>
            </div>

            <div className="status-columns">
              <div className="status-column">
                <h3>Wired in this milestone</h3>
                <ul className="status-list">
                  <li>
                    Amplify Gen 3 email/password auth client (
                    <code>@aws-amplifygen3/auth-js</code>) isolated in{' '}
                    <code>src/lib/auth.ts</code>
                  </li>
                  <li>
                    Sign-up, sign-in, and protected <code>/app</code> route shell
                    with session verification
                  </li>
                  <li>
                    Distinct Instructor &amp; Participant dashboard shells and a
                    modular <code>WorkspaceProvider</code> boundary
                  </li>
                </ul>
              </div>

              <div className="status-column">
                <h3>Not yet connected to backend</h3>
                <ul className="status-list">
                  <li>
                    PostgreSQL migrations, RLS policies, and PostgREST polling
                    for sessions, join codes, tasks, progress, presence, and help
                    requests
                  </li>
                  <li>
                    Permission request / approve / revoke persistence and audit
                    log queries
                  </li>
                  <li>
                    Live workspace providers (remote desktop, terminal,
                    co-editing, code execution, and payments are out of scope for
                    the MVP)
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <span>BridgeLab · Bridging the gap between learning and doing.</span>
          <span>MIT · AWS Amplify Gen 3</span>
        </div>
      </footer>
    </div>
  )
}
