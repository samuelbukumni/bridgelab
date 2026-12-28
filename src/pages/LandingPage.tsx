import {
  BrandLogoMark,
  HeadlineUnderline,
  IconArrowRight,
  IconCheck,
  IconCodeBadge,
  IconEye,
  IconShield,
  IconSparkle,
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
              <h1 id="landing-headline" className="hero__title">
                <span className="hero__title-line">
                  Learn by doing,
                  <IconSparkle size={22} className="hero__sparkle" />
                </span>
                <span className="hero__title-accent">
                  together.
                  <HeadlineUnderline className="hero__underline" />
                </span>
              </h1>
              <p className="hero__lede">
                Live technical sessions where instructors help participants
                build skills step-by-step — with explicit, revocable permission
                to review progress and unblock questions together.
              </p>

              <div className="hero__actions">
                <Link
                  to={data ? '/app/instructor' : '/sign-up'}
                  id="hero-create-session"
                  className="btn btn--primary btn--lg"
                >
                  {data ? 'Open your sessions' : 'Create free session'}
                  <IconArrowRight size={18} />
                </Link>
                <Link
                  to={
                    data
                      ? '/app/participant'
                      : '/sign-in?next=%2Fapp%2Fparticipant'
                  }
                  id="hero-join-code"
                  className="btn btn--ghost btn--lg hero__join-link"
                >
                  <IconCodeBadge size={19} />
                  <span className="hero__join-label">I have a join code</span>
                </Link>
              </div>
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
              <span className="mono-label mono-label--amber">How it works</span>
              <h2 id="steps-heading">
                Three calm steps from kickoff to finished project.
              </h2>
              <p>
                Built for live cohorts, study groups, and hands-on classes where
                everyone is actually building — not just watching slides.
              </p>
            </div>

            <div className="steps-list">
              <article className="step-row">
                <span className="step-row__num">01</span>
                <div className="step-row__content">
                  <h3>Open a session and share a join code</h3>
                  <p>
                    Create a workshop in seconds, add ordered hands-on tasks,
                    and share a single join code with your room. Learners jump
                    straight into the checklist with no setup friction.
                  </p>
                </div>
              </article>

              <article className="step-row">
                <span className="step-row__num">02</span>
                <div className="step-row__content">
                  <h3>Follow progress and spot blockers early</h3>
                  <p>
                    As participants check off tasks and leave quick notes, you
                    see who is cruising and who needs a hand. Anyone who gets
                    stuck can raise a quiet help request tied to the exact step.
                  </p>
                </div>
              </article>

              <article className="step-row">
                <span className="step-row__num">03</span>
                <div className="step-row__content">
                  <h3>Help one learner without stopping the class</h3>
                  <p>
                    Ask for a timed, read-only look at their task progress and
                    notes. Nothing opens until they approve it, and they can end
                    access whenever they are ready to continue on their own.
                  </p>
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
            <div className="section-intro">
              <span className="mono-label mono-label--amber">
                Consent-first assistance
              </span>
              <h2 id="consent-heading">
                Learners stay in control of their workspace.
              </h2>
              <p>
                Getting help should feel supportive, never intrusive. BridgeLab
                is designed so instructors only view what a participant
                explicitly shares, for a clear window of time.
              </p>
            </div>

            <div className="consent-layout">
              <article className="consent-card">
                <div className="consent-card__head">
                  <span className="consent-icon-wrap" aria-hidden="true">
                    <IconShield size={20} />
                  </span>
                  <h3>Clear, revocable permission</h3>
                </div>

                <div
                  className="consent-flow"
                  aria-label="Permission approval lifecycle"
                >
                  <span className="consent-flow__step">Instructor asks</span>
                  <span className="consent-flow__arrow" aria-hidden="true">
                    <IconArrowRight size={15} />
                  </span>
                  <span className="consent-flow__step consent-flow__step--amber">
                    Learner approves (15 min)
                  </span>
                  <span className="consent-flow__arrow" aria-hidden="true">
                    <IconArrowRight size={15} />
                  </span>
                  <span className="consent-flow__step">Revoked or expires</span>
                </div>

                <ul className="consent-list">
                  <li>
                    <IconCheck size={17} className="consent-list__icon" />
                    <span>
                      <strong>Learner decides every time:</strong> only the
                      participant can approve, decline, or revoke an assistance
                      request.
                    </span>
                  </li>
                  <li>
                    <IconCheck size={17} className="consent-list__icon" />
                    <span>
                      <strong>Automatic 15-minute timer:</strong> every grant
                      counts down visibly and ends automatically when time runs
                      out.
                    </span>
                  </li>
                  <li>
                    <IconCheck size={17} className="consent-list__icon" />
                    <span>
                      <strong>Transparent session history:</strong> every
                      request, approval, and revocation is logged so nothing
                      happens silently.
                    </span>
                  </li>
                </ul>
              </article>

              <article className="consent-card">
                <div className="consent-card__head">
                  <span className="consent-icon-wrap" aria-hidden="true">
                    <IconEye size={20} />
                  </span>
                  <h3>Honest about what is shared</h3>
                </div>

                <p className="panel__description">
                  Today, approving help opens a calm, read-only view of your
                  task statuses, personal notes, and help messages — just enough
                  context to unblock you quickly.
                </p>

                <ul className="consent-list">
                  <li>
                    <IconCheck size={17} className="consent-list__icon" />
                    <span>
                      <strong>Included today:</strong> live sessions with join
                      codes, step-by-step checklists, progress tracking,
                      presence indicators, help queue, and timed read-only help.
                    </span>
                  </li>
                  <li>
                    <IconCheck size={17} className="consent-list__icon" />
                    <span>
                      <strong>No silent takeover:</strong> BridgeLab never
                      watches your screen, opens a hidden terminal, or edits
                      your files behind the scenes.
                    </span>
                  </li>
                </ul>
              </article>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="site-footer__brand">
            <BrandLogoMark size={24} />
            <strong>BridgeLab</strong>
            <span>Bridging the gap between learning and doing.</span>
          </div>
          <div className="site-footer__links">
            <Link to="/sign-in">Sign in</Link>
            <Link to="/sign-up">Create account</Link>
            <Link to="/app">Open app</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
