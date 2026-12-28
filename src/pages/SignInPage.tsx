import { useEffect, useState, type FormEvent } from 'react'
import { IconAlert } from '../components/Icons'
import { Navbar } from '../components/Navbar'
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

      <main className="auth-center">
        <section className="auth-card" aria-labelledby="sign-in-heading">
          <div className="auth-card__header">
            <h1 id="sign-in-heading">Welcome back</h1>
            <p className="auth-card__subtitle">
              {nextPath === '/app/participant'
                ? 'Sign in to enter your join code and open your workshop tasks.'
                : 'Sign in to host a live session or join a workshop with a code.'}
            </p>
          </div>

          {authRequiredNotice && (
            <div className="callout callout--info" role="status">
              <div className="callout__inline">
                <IconAlert size={18} className="callout__icon" />
                <span>Please sign in to open your workshop workspace.</span>
              </div>
            </div>
          )}

          {authConfig.configWarning && (
            <div className="callout callout--warning" role="status">
              <div className="callout__inline">
                <IconAlert
                  size={18}
                  className="callout__icon"
                  style={{ color: 'var(--accent)' }}
                />
                <span>
                  <strong>Not yet connected:</strong> {authConfig.configWarning}
                </span>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="callout callout--error" role="alert">
              <div className="callout__inline">
                <IconAlert size={18} className="callout__icon" />
                <span>{errorMessage}</span>
              </div>
            </div>
          )}

          <form
            className="auth-form"
            onSubmit={handleSubmit}
            noValidate
            id="sign-in-form"
          >
            <div className="field">
              <label htmlFor="sign-in-email">Email</label>
              <input
                id="sign-in-email"
                name="email"
                type="email"
                className="input"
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
              Create free account
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
