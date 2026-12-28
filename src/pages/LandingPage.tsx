import {
  BrandLogoMark,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconCodeBadge,
  IconShield,
} from '../components/Icons'
import { InstructorBoardPreview } from '../components/InstructorBoardPreview'
import { Navbar } from '../components/Navbar'
import { useAuthSession } from '../lib/auth'
import { Link } from '../lib/router'

export function LandingPage() {
  const { data } = useAuthSession()

  return (
    <div className="page-shell">
      <Navbar />

      <main>
        <div className="landing-container">
          <section className="hero" aria-labelledby="landing-headline">
            <div className="hero__copy">
              <p className="eyebrow">Live technical workshops</p>
              <h1 id="landing-headline" className="hero__title">
                Learn by doing, <span className="hero__accent">together.</span>
              </h1>
              <p className="hero__lede">
                Run hands-on technical sessions where instructors track every
                learner&apos;s progress and step in with explicit, revocable
                permission.
              </p>

              <div className="hero__actions">
                <Link
                  to={data ? '/app' : '/sign-up'}
                  id="hero-create-session"
                  className="btn btn--primary btn--lg"
                >
                  {data ? 'Open your sessions' : 'Create free session'}
                  <IconArrowRight size={17} />
                </Link>
                <Link
                  to={
                    data
                      ? '/app/participant'
                      : '/sign-in?next=%2Fapp%2Fparticipant'
                  }
                  id="hero-join-code"
                  className="btn btn--ghost btn--lg"
                >
                  <IconCodeBadge size={18} />
                  <span>I have a join code</span>
                </Link>
              </div>

              <p className="hero__trust">Free on AWS Amplify · Open source</p>
            </div>

            <InstructorBoardPreview />
          </section>
        </div>

        <section
          id="how-it-works"
          className="landing-section"
          aria-labelledby="steps-heading"
        >
          <div className="landing-container">
            <div className="section-intro">
              <p className="eyebrow">How it works</p>
              <h2 id="steps-heading">
                Three steps from join code to finished lab.
              </h2>
            </div>

            <ol className="steps-list">
              <li className="step-row">
                <span className="step-row__num tabular">01</span>
                <div className="step-row__content">
                  <h3>Open a session and share one join code</h3>
                  <p>
                    Create a workshop in seconds, post your ordered tasks, and
                    share a single code with the room. Learners land directly on
                    the checklist without setup friction.
                  </p>
                </div>
              </li>

              <li className="step-row">
                <span className="step-row__num tabular">02</span>
                <div className="step-row__content">
                  <h3>Follow progress and spot blockers quietly</h3>
                  <p>
                    See who is active, which step each participant is working
                    on, and any notes they leave behind. Anyone who gets stuck
                    can queue a help request tied to the exact step.
                  </p>
                </div>
              </li>

              <li className="step-row">
                <span className="step-row__num tabular">03</span>
                <div className="step-row__content">
                  <h3>Assist one learner without stopping the room</h3>
                  <p>
                    Request a timed, read-only look at their progress and notes.
                    Nothing opens until they approve it, and the rest of the
                    class keeps moving uninterrupted.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section
          id="consent"
          className="landing-section"
          aria-labelledby="consent-heading"
        >
          <div className="landing-container">
            <div className="consent-split">
              <div className="consent-split__copy">
                <p className="eyebrow">Consent-first assistance</p>
                <h2 id="consent-heading">
                  Learners stay in control of their workspace.
                </h2>
                <p className="consent-split__lede">
                  Asking for help should feel calm and predictable. Instructors
                  only see what a participant explicitly approves, for a clearly
                  bounded window of time.
                </p>

                <ul className="check-list">
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      <strong>Explicit approval every time:</strong> only the
                      participant can approve, decline, or revoke access.
                    </span>
                  </li>
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      <strong>Automatic 15-minute expiry:</strong> a visible
                      countdown runs for both sides and closes access
                      automatically.
                    </span>
                  </li>
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      <strong>Complete session audit trail:</strong> every
                      request, approval, and revocation is recorded with
                      timestamps.
                    </span>
                  </li>
                </ul>
              </div>

              <div
                className="consent-preview"
                aria-label="Example permission request card shown to participants"
              >
                <div className="consent-preview__head">
                  <div className="consent-preview__title-wrap">
                    <span className="consent-preview__icon" aria-hidden="true">
                      <IconShield size={18} />
                    </span>
                    <div>
                      <div className="consent-preview__title">
                        Samuel B. requested read-only access
                      </div>
                      <div className="consent-preview__sub">
                        Python REST API Lab · Requested{' '}
                        <span className="mono-text">10:42</span>
                      </div>
                    </div>
                  </div>
                  <span className="consent-preview__timer mono-text">
                    <IconClock size={13} />
                    15:00
                  </span>
                </div>

                <dl className="consent-preview__details">
                  <div className="consent-preview__detail-row">
                    <dt>What is shared</dt>
                    <dd>Task statuses, personal notes, and help messages</dd>
                  </div>
                  <div className="consent-preview__detail-row">
                    <dt>Not shared</dt>
                    <dd>No screen control, terminal access, or file edits</dd>
                  </div>
                  <div className="consent-preview__detail-row">
                    <dt>Control</dt>
                    <dd>Expires after 15 minutes or when you revoke</dd>
                  </div>
                </dl>

                <div className="consent-preview__actions" aria-hidden="true">
                  <span className="consent-preview__btn-approve">
                    Approve for 15 min
                  </span>
                  <span className="consent-preview__btn-decline">Decline</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="roles"
          className="landing-section"
          aria-labelledby="roles-heading"
        >
          <div className="landing-container">
            <div className="section-intro">
              <p className="eyebrow">Built for both sides of the room</p>
              <h2 id="roles-heading">
                One platform for instructors and participants.
              </h2>
            </div>

            <div className="roles-grid">
              <article className="role-card">
                <h3 className="role-card__title">For instructors</h3>
                <p className="role-card__summary">
                  Run focused technical labs with a clear view of the entire
                  room.
                </p>
                <ul className="check-list">
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      Launch timed sessions with single-use join codes
                    </span>
                  </li>
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      Publish ordered tasks and monitor class completion live
                    </span>
                  </li>
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      Triage help requests by step and request read-only access
                    </span>
                  </li>
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      Review an immutable audit log of every permission grant
                    </span>
                  </li>
                </ul>
              </article>

              <article className="role-card">
                <h3 className="role-card__title">For participants</h3>
                <p className="role-card__summary">
                  Work at your own pace and get unblocked without interrupting
                  the class.
                </p>
                <ul className="check-list">
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      Join any live session instantly with a workshop code
                    </span>
                  </li>
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      Update task status and attach error notes as you work
                    </span>
                  </li>
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      Flag blockers directly on the step where you need help
                    </span>
                  </li>
                  <li>
                    <IconCheck size={16} className="check-list__icon" />
                    <span>
                      Approve, decline, or revoke instructor access anytime
                    </span>
                  </li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        <section className="landing-section landing-cta" aria-labelledby="cta-heading">
          <div className="landing-container">
            <div className="cta-band">
              <div className="cta-band__copy">
                <h2 id="cta-heading">
                  Run your next workshop with calm clarity.
                </h2>
                <p>
                  Create a live session in under a minute — free on AWS Amplify
                  and open source.
                </p>
              </div>
              <div className="cta-band__actions">
                <Link
                  to={data ? '/app' : '/sign-up'}
                  id="footer-create-session"
                  className="btn btn--primary btn--lg"
                >
                  {data ? 'Open your sessions' : 'Create free session'}
                  <IconArrowRight size={17} />
                </Link>
                <Link
                  to={
                    data
                      ? '/app/participant'
                      : '/sign-in?next=%2Fapp%2Fparticipant'
                  }
                  className="btn btn--ghost btn--lg"
                >
                  I have a join code
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="site-footer__brand">
            <BrandLogoMark size={22} />
            <strong>BridgeLab</strong>
            <span>Bridging the gap between learning and doing.</span>
          </div>
          <div className="site-footer__links">
            <a href="#how-it-works">How it works</a>
            <a href="#consent">Permissions</a>
            <Link to="/sign-in">Sign in</Link>
            <Link to="/sign-up">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
