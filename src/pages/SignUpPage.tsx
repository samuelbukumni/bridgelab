import { useEffect, useState, type FormEvent } from 'react'
import { Navbar } from '../components/Navbar'
import { StatusBadge } from '../components/StatusBadge'
import { authConfig, signUpWithEmail, useAuthSession } from '../lib/auth'
import { Link } from '../lib/router'
import { sanitizeNextPath, useRouter } from '../lib/router-context'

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
      setErrorMessage('Please enter your display name.')
      return
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.')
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
    setIsSubmitting(false)

    if (!result.ok) {
      setErrorMessage(result.error ?? 'Account creation failed.')
      return
    }

    if (result.signedIn) {
      navigate(nextPath, { replace: true })
      return
    }

    if (result.requiresVerification) {
      setSuccessMessage(
        'Account created. Check your email for a verification link, then sign in.',
      )
    }
  }

  return (
    <div className="page-shell">
      <Navbar />

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-card__header">
            <div className="auth-card__title-row">
              <p className="eyebrow">BridgeLab Account</p>
              <StatusBadge tone={authConfig.isConfigured ? 'ready' : 'unconnected'}>
                {authConfig.isConfigured
                  ? 'Amplify Gen 3 Auth'
                  : 'Backend not yet connected'}
              </StatusBadge>
            </div>
            <h1>Create your account</h1>
            <p className="auth-card__subtitle">
              Register with email and password via Amplify Gen 3 managed auth.
              Session roles (instructor or participant) will be chosen per
              session once the database backend is connected.
            </p>
          </div>

          {authConfig.configWarning && (
            <div className="callout callout--warning" role="status">
              <strong>Auth backend not connected yet:</strong>{' '}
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
              <label htmlFor="sign-up-name">Full name</label>
              <input
                id="sign-up-name"
                name="name"
                type="text"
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
                autoComplete="email"
                placeholder="ada@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                disabled={isSubmitting}
              />
            </div>

            <div className="field">
              <label htmlFor="sign-up-password">Password</label>
              <input
                id="sign-up-password"
                name="password"
                type="password"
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
              <label htmlFor="sign-up-confirm-password">Confirm password</label>
              <input
                id="sign-up-confirm-password"
                name="confirmPassword"
                type="password"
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
              className="btn btn--primary btn--full"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <p className="auth-card__footer">
            Already have an account?{' '}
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
          </p>
        </div>
      </main>
    </div>
  )
}
