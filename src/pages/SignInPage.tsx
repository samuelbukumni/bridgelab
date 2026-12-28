import { useEffect, useState, type FormEvent } from 'react'
import { Navbar } from '../components/Navbar'
import { StatusBadge } from '../components/StatusBadge'
import { authConfig, signInWithEmail, useAuthSession } from '../lib/auth'
import { resolveUserDisplayName } from '../lib/format'
import { Link } from '../lib/router'
import { sanitizeNextPath, useRouter } from '../lib/router-context'
import { upsertOwnProfile } from '../lib/sessions'

export function SignInPage() {
  const { data, isPending } = useAuthSession()
  const { searchParams, navigate } = useRouter()
  const nextPath = sanitizeNextPath(searchParams.get('next'), '/app')
  const authRequiredNotice = searchParams.get('reason') === 'auth-required'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!isPending && data) {
      navigate(nextPath, { replace: true })
    }
  }, [data, isPending, navigate, nextPath])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Enter a valid email address.')
      return
    }
    if (!password) {
      setErrorMessage('Enter your password.')
      return
    }

    setIsSubmitting(true)
    const result = await signInWithEmail({
      email: trimmedEmail,
      password,
    })

    if (!result.ok) {
      setIsSubmitting(false)
      setErrorMessage(result.error ?? 'Sign-in failed. Please try again.')
      return
    }

    if (result.signedIn) {
      const displayName = resolveUserDisplayName(
        result.user ?? { email: trimmedEmail },
      )
      if (displayName) {
        await upsertOwnProfile(displayName, result.user?.id)
      }
      setIsSubmitting(false)
      navigate(nextPath, { replace: true })
      return
    }

    setIsSubmitting(false)
  }

  return (
    <div className="page-shell">
      <Navbar />

      <main className="auth-split">
        <aside className="auth-aside" aria-label="BridgeLab authentication overview">
          <div className="auth-aside__content">
            <p className="mono-label mono-label--accent">
              BridgeLab · AWS Amplify Gen 3
            </p>
            <h2 className="auth-aside__title">
              Bridging the gap between learning and doing.
            </h2>
            <p className="auth-aside__copy">
              Sign in with your BridgeLab account to host live sessions as an
              instructor or join a workshop with an instructor&apos;s join code.
              Your Better Auth session JWT scopes every PostgreSQL query via
              Row-Level Security.
            </p>
          </div>

          <div className="auth-aside__specs">
            <div className="auth-aside__spec">
              <span>AUTH PROVIDER</span>
              <span>Amplify Gen 3 Better Auth</span>
            </div>
            <div className="auth-aside__spec">
              <span>SESSION ROLES</span>
              <span>Per-session (instructor or participant)</span>
            </div>
            <div className="auth-aside__spec">
              <span>CONSENT MODEL</span>
              <span>Explicit 15m read-only, revocable anytime</span>
            </div>
          </div>
        </aside>

        <section className="auth-form-pane" aria-labelledby="sign-in-heading">
          <div className="auth-card">
            <div className="auth-card__header">
              <div className="auth-card__title-row">
                <p className="mono-label">Authentication</p>
                <StatusBadge
                  tone={authConfig.isConfigured ? 'ready' : 'unconnected'}
                  dot
                >
                  {authConfig.isConfigured
                    ? 'Auth connected'
                    : 'Backend not connected'}
                </StatusBadge>
              </div>
              <h1 id="sign-in-heading">Sign in to BridgeLab</h1>
              <p className="auth-card__subtitle">
                Enter your email and password to continue to{' '}
                <code>{nextPath}</code>.
              </p>
            </div>

            {authRequiredNotice && (
              <div className="callout callout--info" role="status">
                <strong>Authentication required.</strong>{' '}
                <code>{nextPath}</code> requires an active Amplify Gen 3
                session.
              </div>
            )}

            {authConfig.configWarning && (
              <div className="callout callout--warning" role="status">
                <strong>Backend not configured in this environment:</strong>{' '}
                {authConfig.configWarning}
              </div>
            )}

            {errorMessage && (
              <div className="callout callout--error" role="alert">
                {errorMessage}
              </div>
            )}

            <form
              className="auth-form"
              onSubmit={handleSubmit}
              noValidate
              id="sign-in-form"
            >
              <div className="field">
                <label htmlFor="sign-in-email">Email address</label>
                <input
                  id="sign-in-email"
                  name="email"
                  type="email"
                  className="input"
                  autoComplete="email"
                  placeholder="you@domain.dev"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  disabled={isSubmitting}
                />
              </div>

              <div className="field">
                <label htmlFor="sign-in-password">Password</label>
                <input
                  id="sign-in-password"
                  name="password"
                  type="password"
                  className="input"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  disabled={isSubmitting}
                />
              </div>

              <button
                type="submit"
                id="sign-in-submit"
                className="btn btn--primary btn--lg btn--full"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>

            <div className="auth-card__footer">
              <span>New to BridgeLab?</span>
              <Link
                to={
                  nextPath !== '/app'
                    ? `/sign-up?next=${encodeURIComponent(nextPath)}`
                    : '/sign-up'
                }
                id="switch-to-sign-up"
              >
                Create an account
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
