import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AccountRoleSelector } from '../components/AccountRoleSelector'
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
import {
  clearPendingSignUpRole,
  getDashboardPathForRole,
  getRoleOption,
  MSG_ROLE_REQUIRED_SIGNUP,
  savePendingSignUpRole,
  type AccountRole,
} from '../lib/roles'
import { Link } from '../lib/router'
import { sanitizeNextPath, useRouter } from '../lib/router-context'
import { setAccountRole } from '../lib/sessions'

interface SignUpFieldErrors {
  role?: string
  name?: string
  email?: string
  password?: string
  confirmPassword?: string
}

interface PendingRoleRetryState {
  userId: string | undefined
  displayName: string
  email: string
}

export function SignUpPage() {
  const { data, isPending } = useAuthSession()
  const { searchParams, navigate } = useRouter()
  const nextPath = sanitizeNextPath(searchParams.get('next'), '/app')
  const signInHref =
    nextPath !== '/app'
      ? `/sign-in?next=${encodeURIComponent(nextPath)}`
      : '/sign-in'

  const [selectedRole, setSelectedRole] = useState<AccountRole | null>(null)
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
  const [pendingRoleRetry, setPendingRoleRetry] =
    useState<PendingRoleRetryState | null>(null)

  const isHandlingSubmitRef = useRef(false)
  const firstRoleRadioRef = useRef<HTMLInputElement | null>(null)
  const nameInputRef = useRef<HTMLInputElement | null>(null)
  const emailInputRef = useRef<HTMLInputElement | null>(null)
  const passwordInputRef = useRef<HTMLInputElement | null>(null)
  const confirmPasswordInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    // Wait while sign-up + role persistence are running or awaiting a role-save retry
    // so an auth store update never redirects before the chosen role is stored.
    if (isHandlingSubmitRef.current || pendingRoleRetry) {
      return
    }
    if (!isPending && data) {
      navigate(nextPath, { replace: true })
    }
  }, [data, isPending, navigate, nextPath, pendingRoleRetry])

  const saveChosenRoleAndNavigate = async (
    role: AccountRole,
    profileName: string,
    accountEmail: string,
  ): Promise<boolean> => {
    const roleRes = await setAccountRole(role, profileName)

    if (!roleRes.ok) {
      if (roleRes.notConnected) {
        setErrorMessage(
          'Your account was created, but BridgeLab could not save your role because live data storage is not connected in this environment yet.',
        )
      } else {
        setErrorMessage(
          `Your account was created, but we could not save your role right now. ${roleRes.error}`,
        )
      }
      setErrorAction(null)
      return false
    }

    clearPendingSignUpRole(accountEmail)
    const persistedRole = roleRes.data.role ?? role
    setPendingRoleRetry(null)
    navigate(getDashboardPathForRole(persistedRole), { replace: true })
    return true
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)
    setErrorAction(null)
    setSuccessMessage(null)

    if (pendingRoleRetry) {
      if (!selectedRole) {
        setFieldErrors({ role: MSG_ROLE_REQUIRED_SIGNUP })
        firstRoleRadioRef.current?.focus()
        return
      }
      setIsSubmitting(true)
      isHandlingSubmitRef.current = true
      try {
        await saveChosenRoleAndNavigate(
          selectedRole,
          pendingRoleRetry.displayName,
          pendingRoleRetry.email,
        )
      } finally {
        isHandlingSubmitRef.current = false
        setIsSubmitting(false)
      }
      return
    }

    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    const nextErrors: SignUpFieldErrors = {}

    if (!selectedRole) {
      nextErrors.role = MSG_ROLE_REQUIRED_SIGNUP
    }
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
      if (nextErrors.role) {
        firstRoleRadioRef.current?.focus()
      } else if (nextErrors.name) {
        nameInputRef.current?.focus()
      } else if (nextErrors.email) {
        emailInputRef.current?.focus()
      } else if (nextErrors.password) {
        passwordInputRef.current?.focus()
      } else if (nextErrors.confirmPassword) {
        confirmPasswordInputRef.current?.focus()
      }
      return
    }

    if (!selectedRole) {
      return
    }

    setIsSubmitting(true)
    isHandlingSubmitRef.current = true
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

      const profileName =
        result.user?.name?.trim() || trimmedName || emailPrefix(trimmedEmail)

      if (result.signedIn) {
        const saved = await saveChosenRoleAndNavigate(
          selectedRole,
          profileName,
          trimmedEmail,
        )
        if (!saved) {
          setPendingRoleRetry({
            userId: result.user?.id,
            displayName: profileName,
            email: trimmedEmail,
          })
        }
        return
      }

      if (result.requiresVerification) {
        savePendingSignUpRole(trimmedEmail, selectedRole)
        const roleLabel = getRoleOption(selectedRole).label
        setSuccessMessage(
          `Your account is ready. Check your inbox for a verification link, then sign in. Your choice ("${roleLabel}") will be saved when you sign in.`,
        )
      }
    } finally {
      isHandlingSubmitRef.current = false
      setIsSubmitting(false)
    }
  }

  const submitLabel = pendingRoleRetry
    ? isSubmitting
      ? 'Saving role…'
      : 'Retry saving role'
    : isSubmitting
      ? 'Creating account…'
      : selectedRole
        ? getRoleOption(selectedRole).signUpCta
        : 'Create free account'

  return (
    <div className="page-shell">
      <Navbar />

      <main className="auth-center">
        <section
          className="auth-card auth-card--signup"
          aria-labelledby="sign-up-heading"
        >
          <div className="auth-card__header">
            <h1 id="sign-up-heading">Create your account</h1>
            <p className="auth-card__subtitle">
              Choose how you use BridgeLab so every sign-in opens the right
              dashboard.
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
            <AccountRoleSelector
              idPrefix="sign-up-role"
              name="accountRole"
              legend="How will you use BridgeLab?"
              helperText="Saved to your profile and enforced across your workshops."
              value={selectedRole}
              onChange={(role) => {
                setSelectedRole(role)
                if (fieldErrors.role) {
                  setFieldErrors((prev) => ({ ...prev, role: undefined }))
                }
              }}
              error={fieldErrors.role}
              disabled={isSubmitting}
              firstRadioRef={firstRoleRadioRef}
            />

            {!pendingRoleRetry && (
              <>
                <div className="field">
                  <label htmlFor="sign-up-name">Full name</label>
                  <input
                    ref={nameInputRef}
                    id="sign-up-name"
                    name="name"
                    type="text"
                    className={
                      fieldErrors.name ? 'input input--error' : 'input'
                    }
                    autoComplete="name"
                    enterKeyHint="next"
                    placeholder="Adaeze Okonkwo"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value)
                      if (fieldErrors.name) {
                        setFieldErrors((prev) => ({ ...prev, name: undefined }))
                      }
                    }}
                    aria-invalid={fieldErrors.name ? 'true' : 'false'}
                    aria-describedby={
                      fieldErrors.name
                        ? 'sign-up-name-error'
                        : 'sign-up-name-help'
                    }
                    required
                    disabled={isSubmitting}
                  />
                  {fieldErrors.name ? (
                    <p
                      id="sign-up-name-error"
                      className="field__error"
                      role="alert"
                    >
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
                    ref={emailInputRef}
                    id="sign-up-email"
                    name="email"
                    type="email"
                    className={
                      fieldErrors.email ? 'input input--error' : 'input'
                    }
                    autoComplete="username"
                    spellCheck={false}
                    autoCapitalize="none"
                    enterKeyHint="next"
                    placeholder="adaeze@example.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value)
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          email: undefined,
                        }))
                      }
                    }}
                    aria-invalid={fieldErrors.email ? 'true' : 'false'}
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
                      ref={passwordInputRef}
                      id="sign-up-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      className={
                        fieldErrors.password
                          ? 'input input--with-toggle input--error'
                          : 'input input--with-toggle'
                      }
                      autoComplete="new-password"
                      enterKeyHint="next"
                      placeholder="Create a password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value)
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            password: undefined,
                          }))
                        }
                      }}
                      aria-invalid={fieldErrors.password ? 'true' : 'false'}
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
                      aria-label={
                        showPassword ? 'Hide password' : 'Show password'
                      }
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
                  <label htmlFor="sign-up-confirm-password">
                    Confirm password
                  </label>
                  <div className="password-input-wrap">
                    <input
                      ref={confirmPasswordInputRef}
                      id="sign-up-confirm-password"
                      name="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      className={
                        fieldErrors.confirmPassword
                          ? 'input input--with-toggle input--error'
                          : 'input input--with-toggle'
                      }
                      autoComplete="new-password"
                      enterKeyHint="done"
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
                      aria-invalid={
                        fieldErrors.confirmPassword ? 'true' : 'false'
                      }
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
              </>
            )}

            <button
              type="submit"
              id="sign-up-submit"
              className="btn btn--primary btn--lg btn--full"
              disabled={isSubmitting}
            >
              {submitLabel}
            </button>
          </form>

          <div className="auth-card__footer">
            <span>Already have an account?</span>
            <Link to={signInHref} id="switch-to-sign-in">
              Sign in
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
