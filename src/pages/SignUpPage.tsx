import { useEffect, useState, type FormEvent } from 'react'
import { IconAlert, IconCheck } from '../components/Icons'
import { Navbar } from '../components/Navbar'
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
      setErrorMessage('Please enter your name so your workshop knows who you are.')
      return
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setErrorMessage('Choose a password with at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage('Those passwords do not match. Please try again.')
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
        'Your account is ready. Check your inbox for a verification link, then sign in.',
      )
    }
  }

  return (
    <div className="page-shell">
      <Navbar />

      <main className="auth-center">
        <section className="auth-card" aria-labelledby="sign-up-heading">
          <div className="auth-card__header">
            <h1 id="sign-up-heading">Create your free account</h1>
            <p className="auth-card__subtitle">
              Use one account to host live workshops or join any session with a
              code.
            </p>
          </div>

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

          {successMessage && (
            <div className="callout callout--success" role="status">
              <div className="callout__inline">
                <IconCheck
                  size={18}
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
              <label htmlFor="sign-up-name">Your name</label>
              <input
                id="sign-up-name"
                name="name"
                type="text"
                className="input"
                autoComplete="name"
                placeholder="Ada Okonkwo"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                disabled={isSubmitting}
              />
            </div>

            <div className="field">
              <label htmlFor="sign-up-email">Email</label>
              <input
                id="sign-up-email"
                name="email"
                type="email"
                className="input"
                autoComplete="email"
                placeholder="ada@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                disabled={isSubmitting}
              />
            </div>

            <div className="field">
              <label htmlFor="sign-up-password">
                <span>Password</span>
                <span className="field__hint">8+ characters</span>
              </label>
              <input
                id="sign-up-password"
                name="password"
                type="password"
                className="input"
                autoComplete="new-password"
                placeholder="Create a password"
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
        </section>
      </main>
    </div>
  )
}
