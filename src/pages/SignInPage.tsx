import { useEffect, useState, type FormEvent } from 'react'
import { Navbar } from '../components/Navbar'
import { StatusBadge } from '../components/StatusBadge'
import { authConfig, signInWithEmail, useAuthSession } from '../lib/auth'
import { Link } from '../lib/router'
import { sanitizeNextPath, useRouter } from '../lib/router-context'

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
      setErrorMessage('Please enter a valid email address.')
      return
    }
    if (!password) {
      setErrorMessage('Please enter your password.')
      return
    }

    setIsSubmitting(true)
    const result = await signInWithEmail({
      email: trimmedEmail,
      password,
    })
    setIsSubmitting(false)

    if (!result.ok) {
      setErrorMessage(result.error ?? 'Sign-in failed. Please try again.')
      return
    }

    if (result.signedIn) {
      navigate(nextPath, { replace: true })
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
            <h1>Sign in to BridgeLab</h1>
            <p className="auth-card__subtitle">
              Continue to the protected <code>/app</code> workspace shell using
              your email and password.
            </p>
          </div>

          {authRequiredNotice && (
            <div className="callout callout--info" role="status">
              <strong>Sign in required.</strong> The <code>{nextPath}</code>{' '}
              route is protected and requires an active Amplify Gen 3 session.
            </div>
          )}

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
                autoComplete="email"
                placeholder="you@example.com"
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
              className="btn btn--primary btn--full"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="auth-card__footer">
            Need a BridgeLab account?{' '}
            <Link
              to={
                nextPath !== '/app'
                  ? `/sign-up?next=${encodeURIComponent(nextPath)}`
                  : '/sign-up'
              }
              id="switch-to-sign-up"
            >
              Create one
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}
