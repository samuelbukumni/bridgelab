import { useEffect, useState, type FormEvent } from 'react'
import { IconAlert, IconCheck, IconEye, IconEyeOff } from '../components/Icons'
import { IconSwap } from '../components/IconSwap'
import { Navbar } from '../components/Navbar'
import {
  authConfig,
  signUpWithEmail,
  useAuthSession,
  type AuthErrorAction,
} from '../lib/auth'
import { emailPrefix } from '../lib/format'
import { Link } from '../lib/router'
import { sanitizeNextPath, useRouter } from '../lib/router-context'
import { upsertOwnProfile } from '../lib/sessions'

interface SignUpFieldErrors {
  name?: string
  email?: string
  password?: string
  confirmPassword?: string
}

export function SignUpPage() {
  const { data, isPending } = useAuthSession()
  const { searchParams, navigate } = useRouter()
  const nextPath = sanitizeNextPath(searchParams.get('next'), '/app')
  const signInHref =
    nextPath !== '/app'
      ? `/sign-in?next=${encodeURIComponent(nextPath)}`
      : '/sign-in'

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<SignUpFieldErrors>({})
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [errorAction, setErrorAction] = useState<AuthErrorAction | null>(null)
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
    setErrorAction(null)
    setSuccessMessage(null)

    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    const nextErrors: SignUpFieldErrors = {}

    if (!trimmedName) {
      nextErrors.name = 'Enter your name so your workshop knows who you are.'
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'That email address does not look complete.'
    }
    if (password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters long.'
    }
    if (!confirmPassword || password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.'
    }

    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      return
    }

    setIsSubmitting(true)
    try {
      const result = await signUpWithEmail({
        name: trimmedName,
        email: trimmedEmail,
        password,
      })

      if (!result.ok) {
        setErrorMessage(
          result.error ??
            'Something went wrong on our side. Try again; if it keeps happening, note the time.',
        )
        setErrorAction(result.errorAction ?? null)
        return
      }

      if (result.signedIn) {
        const profileName =
          result.user?.name?.trim() || trimmedName || emailPrefix(trimmedEmail)
        if (profileName) {
          await upsertOwnProfile(profileName, result.user?.id)
        }
        navigate(nextPath, { replace: true })
        return
      }

      if (result.requiresVerification) {
        setSuccessMessage(
          'Your account is ready. Check your inbox for a verification link, then sign in.',
        )
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="page-shell">
      <Navbar />

      <main className="auth-center">
        <section className="auth-card" aria-labelledby="sign-up-heading">
          <div className="auth-card__header">
            <h1 id="sign-up-heading">Create your account</h1>
            <p className="auth-card__subtitle">
              One free account lets you host live sessions or join any workshop
              with a code.
            </p>
          </div>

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
                  enable sign-up.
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
                  {errorAction === 'sign-in' && (
                    <Link
                      to={signInHref}
                      id="sign-up-error-sign-in"
                      className="callout__action-link"
                    >
                      Sign in
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}

          {successMessage && (
            <div className="callout callout--success" role="status">
              <div className="callout__inline">
                <IconCheck
                  size={17}
                  className="callout__icon"
                  style={{ color: 'var(--accent)' }}
                />
                <span>{successMessage}</span>
              </div>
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
                className={fieldErrors.name ? 'input input--error' : 'input'}
                autoComplete="name"
                placeholder="Adaeze Okonkwo"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  if (fieldErrors.name) {
                    setFieldErrors((prev) => ({ ...prev, name: undefined }))
                  }
                }}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={
                  fieldErrors.name ? 'sign-up-name-error' : 'sign-up-name-help'
                }
                required
                disabled={isSubmitting}
              />
              {fieldErrors.name ? (
                <p id="sign-up-name-error" className="field__error" role="alert">
                  {fieldErrors.name}
                </p>
              ) : (
                <p id="sign-up-name-help" className="field__helper">
                  Shown to instructors and peers inside your live sessions.
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="sign-up-email">Email address</label>
              <input
                id="sign-up-email"
                name="email"
                type="email"
                className={fieldErrors.email ? 'input input--error' : 'input'}
                autoComplete="email"
                placeholder="adaeze@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }))
                  }
                }}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email ? 'sign-up-email-error' : undefined
                }
                required
                disabled={isSubmitting}
              />
              {fieldErrors.email && (
                <p
                  id="sign-up-email-error"
                  className="field__error"
                  role="alert"
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="sign-up-password">Password</label>
              <div className="password-input-wrap">
                <input
                  id="sign-up-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className={
                    fieldErrors.password
                      ? 'input input--with-toggle input--error'
                      : 'input input--with-toggle'
                  }
                  autoComplete="new-password"
                  placeholder="Create a password"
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
                      ? 'sign-up-password-error'
                      : 'sign-up-password-help'
                  }
                  required
                  minLength={8}
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  id="sign-up-password-toggle"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  aria-controls="sign-up-password"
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
                  id="sign-up-password-error"
                  className="field__error"
                  role="alert"
                >
                  {fieldErrors.password}
                </p>
              ) : (
                <p id="sign-up-password-help" className="field__helper">
                  Minimum 8 characters.
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="sign-up-confirm-password">Confirm password</label>
              <div className="password-input-wrap">
                <input
                  id="sign-up-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  className={
                    fieldErrors.confirmPassword
                      ? 'input input--with-toggle input--error'
                      : 'input input--with-toggle'
                  }
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value)
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        confirmPassword: undefined,
                      }))
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={
                    fieldErrors.confirmPassword
                      ? 'sign-up-confirm-error'
                      : undefined
                  }
                  required
                  minLength={8}
                  disabled={isSubmitting}
                />
                <button
                  type="button"
                  id="sign-up-confirm-password-toggle"
                  className="password-toggle-btn"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? 'Hide confirm password'
                      : 'Show confirm password'
                  }
                  aria-pressed={showConfirmPassword}
                  aria-controls="sign-up-confirm-password"
                  disabled={isSubmitting}
                >
                  <IconSwap
                    active={showConfirmPassword}
                    size={18}
                    defaultIcon={<IconEye size={18} />}
                    activeIcon={<IconEyeOff size={18} />}
                  />
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <p
                  id="sign-up-confirm-error"
                  className="field__error"
                  role="alert"
                >
                  {fieldErrors.confirmPassword}
                </p>
              )}
            </div>

            <button
              type="submit"
              id="sign-up-submit"
              className="btn btn--primary btn--lg btn--full"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating account…' : 'Create free account'}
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
        </section>
      </main>
    </div>
  )
}
