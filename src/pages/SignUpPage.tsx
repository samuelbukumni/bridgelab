import { useEffect, useState, type FormEvent } from 'react'
import { Navbar } from '../components/Navbar'
import { StatusBadge } from '../components/StatusBadge'
import { authConfig, signUpWithEmail, useAuthSession } from '../lib/auth'
import { emailPrefix } from '../lib/format'
import { Link } from '../lib/router'
import { sanitizeNextPath, useRouter } from '../lib/router-context'
import { upsertOwnProfile } from '../lib/sessions'

export function SignUpPage() {
  const { data, isPending } = useAuthSession()
  const { searchParams, navigate } = useRouter()
  const nextPath = sanitizeNextPath(searchParams.get('next'), '/app')

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!isPending && data) {
      navigate(nextPath, { replace: true })
    }
  }, [data, isPending, navigate, nextPath])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)
    setSuccessMessage(null)

    const trimmedName = name.trim()
    const trimmedEmail = email.trim()

    if (!trimmedName) {
      setErrorMessage('Enter your display name.')
      return
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    const result = await signUpWithEmail({
      name: trimmedName,
      email: trimmedEmail,
      password,
    })

    if (!result.ok) {
      setIsSubmitting(false)
      setErrorMessage(result.error ?? 'Account creation failed. Please try again.')
      return
    }

    if (result.signedIn) {
      const profileName =
        result.user?.name?.trim() || trimmedName || emailPrefix(trimmedEmail)
      if (profileName) {
        await upsertOwnProfile(profileName, result.user?.id)
      }
      setIsSubmitting(false)
      navigate(nextPath, { replace: true })
      return
    }

    setIsSubmitting(false)
    if (result.requiresVerification) {
      setSuccessMessage(
        'Account created. Check your email for a verification link, then sign in.',
      )
    }
  }

  return (
    <div className="page-shell">
      <Navbar />

      <main className="auth-split">
        <aside className="auth-aside" aria-label="BridgeLab account details">
          <div className="auth-aside__content">
            <p className="mono-label mono-label--accent">
              One account · Either role per session
            </p>
            <h2 className="auth-aside__title">
              Run workshops or join live technical labs.
            </h2>
            <p className="auth-aside__copy">
              Your account is not locked to a single role. Create a session to
              act as the instructor, or enter a join code to participate.
              PostgreSQL enforces membership and permissions per session.
            </p>
          </div>

          <div className="auth-aside__specs">
            <div className="auth-aside__spec">
              <span>INSTRUCTOR FLOW</span>
              <span>Create session · add tasks · triage help</span>
            </div>
            <div className="auth-aside__spec">
              <span>PARTICIPANT FLOW</span>
              <span>Join by code · update tasks · control access</span>
            </div>
            <div className="auth-aside__spec">
              <span>DATA ISOLATION</span>
              <span>PostgreSQL 17 Row-Level Security</span>
            </div>
          </div>
        </aside>

        <section className="auth-form-pane" aria-labelledby="sign-up-heading">
          <div className="auth-card">
            <div className="auth-card__header">
              <div className="auth-card__title-row">
                <p className="mono-label">Registration</p>
                <StatusBadge
                  tone={authConfig.isConfigured ? 'ready' : 'unconnected'}
                  dot
                >
                  {authConfig.isConfigured
                    ? 'Auth connected'
                    : 'Backend not connected'}
                </StatusBadge>
              </div>
              <h1 id="sign-up-heading">Create your account</h1>
              <p className="auth-card__subtitle">
                Register with email and password via AWS Amplify Gen 3 managed
                auth.
              </p>
            </div>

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

            {successMessage && (
              <div className="callout callout--success" role="status">
                {successMessage}
              </div>
            )}

            <form
              className="auth-form"
              onSubmit={handleSubmit}
              noValidate
              id="sign-up-form"
            >
              <div className="field">
                <label htmlFor="sign-up-name">Display name</label>
                <input
                  id="sign-up-name"
                  name="name"
                  type="text"
                  className="input"
                  autoComplete="name"
                  placeholder="Ada Lovelace"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  disabled={isSubmitting}
                />
              </div>

              <div className="field">
                <label htmlFor="sign-up-email">Email address</label>
                <input
                  id="sign-up-email"
                  name="email"
                  type="email"
                  className="input"
                  autoComplete="email"
                  placeholder="ada@domain.dev"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  disabled={isSubmitting}
                />
              </div>

              <div className="field">
                <label htmlFor="sign-up-password">
                  <span>Password</span>
                  <span className="field__hint">min 8 chars</span>
                </label>
                <input
                  id="sign-up-password"
                  name="password"
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={8}
                  disabled={isSubmitting}
                />
              </div>

              <div className="field">
                <label htmlFor="sign-up-confirm-password">
                  Confirm password
                </label>
                <input
                  id="sign-up-confirm-password"
                  name="confirmPassword"
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                  minLength={8}
                  disabled={isSubmitting}
                />
              </div>

              <button
                type="submit"
                id="sign-up-submit"
                className="btn btn--primary btn--lg btn--full"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Creating account…' : 'Create account'}
              </button>
            </form>

            <div className="auth-card__footer">
              <span>Already have an account?</span>
              <Link
                to={
                  nextPath !== '/app'
                    ? `/sign-in?next=${encodeURIComponent(nextPath)}`
                    : '/sign-in'
                }
                id="switch-to-sign-in"
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
