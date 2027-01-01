import { useEffect, useState, type FormEvent } from 'react'
import { IconAlert, IconEye, IconEyeOff } from '../components/Icons'
import { IconSwap } from '../components/IconSwap'
import { Navbar } from '../components/Navbar'
import {
  authConfig,
  signInWithEmail,
  useAuthSession,
  type AuthErrorAction,
} from '../lib/auth'
import { resolveUserDisplayName } from '../lib/format'
import { Link } from '../lib/router'
import { sanitizeNextPath, useRouter } from '../lib/router-context'
import { upsertOwnProfile } from '../lib/sessions'

interface SignInFieldErrors {
  email?: string
  password?: string
}

export function SignInPage() {
  const { data, isPending } = useAuthSession()
  const { searchParams, navigate } = useRouter()
  const nextPath = sanitizeNextPath(searchParams.get('next'), '/app')
  const authRequiredNotice = searchParams.get('reason') === 'auth-required'
  const signUpHref =
    nextPath !== '/app'
      ? `/sign-up?next=${encodeURIComponent(nextPath)}`
      : '/sign-up'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<SignInFieldErrors>({})
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [errorAction, setErrorAction] = useState<AuthErrorAction | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!isPending && data) {
      navigate(nextPath, { replace: true })
    }
  }, [data, isPending, navigate, nextPath])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)
    setErrorAction(null)

    const trimmedEmail = email.trim()
    const nextErrors: SignInFieldErrors = {}

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'That email address does not look complete.'
    }
    if (!password) {
      nextErrors.password = 'Enter your password to continue.'
    }

    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      return
    }

    setIsSubmitting(true)
    try {
      const result = await signInWithEmail({
        email: trimmedEmail,
        password,
      })

      if (!result.ok || !result.signedIn) {
        setErrorMessage(
          result.error ??
            'Something went wrong on our side. Try again; if it keeps happening, note the time.',
        )
        setErrorAction(result.errorAction ?? null)
        return
      }

      const displayName = resolveUserDisplayName(
        result.user ?? { email: trimmedEmail },
      )
      if (displayName) {
        await upsertOwnProfile(displayName, result.user?.id)
      }
      navigate(nextPath, { replace: true })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="page-shell">
      <Navbar />

      <main className="auth-center">
        <section className="auth-card" aria-labelledby="sign-in-heading">
          <div className="auth-card__header">
            <h1 id="sign-in-heading">Sign in to BridgeLab</h1>
            <p className="auth-card__subtitle">
              {nextPath === '/app/participant'
                ? 'Sign in to enter your join code and open your workshop tasks.'
                : 'Host a live workshop or join an active session with a code.'}
            </p>
          </div>

          {authRequiredNotice && (
            <div className="callout callout--info" role="status">
              <div className="callout__inline">
                <IconAlert size={17} className="callout__icon" />
                <span>Sign in to open your workshop dashboard.</span>
              </div>
            </div>
          )}

          {authConfig.configWarning && (
            <div className="callout callout--warning" role="status">
              <div className="callout__inline">
                <IconAlert
                  size={17}
                  className="callout__icon"
                  style={{ color: 'var(--accent)' }}
                />
                <span>
                  <strong>Not yet connected:</strong> Live authentication is not
                  configured in this environment. Connect an Amplify backend to
                  enable sign-in.
                </span>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="callout callout--error" role="alert">
              <div className="callout__inline">
                <IconAlert size={17} className="callout__icon" />
                <div className="callout__content">
                  <span>{errorMessage}</span>
                  {errorAction === 'sign-up' && (
                    <Link
                      to={signUpHref}
                      id="sign-in-error-create-account"
                      className="callout__action-link"
                    >
                      Create account
                    </Link>
                  )}
                </div>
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
              <label htmlFor="sign-in-email">Email address</label>
              <input
                id="sign-in-email"
                name="email"
                type="email"
                className={fieldErrors.email ? 'input input--error' : 'input'}
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }))
                  }
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email ? 'sign-in-email-error' : undefined
                }
                required
                disabled={isSubmitting}
              />
              {fieldErrors.email && (
                <p
                  id="sign-in-email-error"
                  className="field__error"
                  role="alert"
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="sign-in-password">Password</label>
              <div className="password-input-wrap">
                <input
                  id="sign-in-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className={
                    fieldErrors.password
                      ? 'input input--with-toggle input--error'
                      : 'input input--with-toggle'
                  }
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }))
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={
                    fieldErrors.password
                      ? 'sign-in-password-error'
                      : 'sign-in-password-help'
                  }
                  required
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  id="sign-in-password-toggle"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  aria-controls="sign-in-password"
                  disabled={isSubmitting}
                >
                  <IconSwap
                    active={showPassword}
                    size={18}
                    defaultIcon={<IconEye size={18} />}
                    activeIcon={<IconEyeOff size={18} />}
                  />
                </button>
              </div>
              {fieldErrors.password ? (
                <p
                  id="sign-in-password-error"
                  className="field__error"
                  role="alert"
                >
                  {fieldErrors.password}
                </p>
              ) : (
                <p id="sign-in-password-help" className="field__helper">
                  Use the email and password you registered with.
                </p>
              )}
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
