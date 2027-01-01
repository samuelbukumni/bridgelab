/**
 * BridgeLab authentication boundary over `@aws-amplifygen3/auth-js`.
 *
 * Verified directly against the installed `@aws-amplifygen3/auth-js` v1.0.0
 * TypeScript declarations in `node_modules/@aws-amplifygen3/auth-js/dist/`:
 * - `createAuthClient({ baseURL, headers })` from `@aws-amplifygen3/auth-js/react`
 * - `useSessionStore(store, refetch)` from `@aws-amplifygen3/auth-js/react`
 * - `signUp.email({ email, password, name })` -> `{ data: { user, session }, error }`
 * - `signIn.email({ email, password })` -> `{ data: PasswordSignInData, error }`
 * - `signOut()` -> `{ error }`
 * - `isAuthRetryableFetchError`, `isAuthError` from `@aws-amplifygen3/auth-js`
 *
 * All Amplify Gen 3 auth configuration and calls are isolated in this module
 * so UI components never scatter direct SDK usage.
 */
import {
  isAuthError,
  isAuthRetryableFetchError,
  isAuthSessionMissingError,
  isAuthWeakPasswordError,
  type AuthError,
  type Session,
  type User,
} from '@aws-amplifygen3/auth-js'
import type { SessionState, Store } from '@aws-amplifygen3/auth-js/client'
import {
  createAuthClient,
  useSessionStore,
  type ReactAuthClient,
  type UseSessionResult,
} from '@aws-amplifygen3/auth-js/react'

export type { AuthError, Session, SessionState, User, UseSessionResult }
export { isAuthError, isAuthRetryableFetchError }

export interface AuthConfigStatus {
  isConfigured: boolean
  hasPublishableKey: boolean
  authBaseUrl: string | null
  configWarning: string | null
}

export type AuthErrorAction = 'sign-up' | 'sign-in'

export interface FormattedAuthError {
  message: string
  action?: AuthErrorAction
}

export interface AuthActionResult {
  ok: boolean
  signedIn: boolean
  user?: User | null
  requiresVerification?: boolean
  requiresTwoFactor?: boolean
  error: string | null
  errorAction?: AuthErrorAction | null
}

const AUTH_REQUEST_TIMEOUT_MS = 20_000

function resolveEnvValue(primary: string | undefined, fallback: string): string {
  const value = (primary ?? fallback ?? '').trim()
  return value
}

function normalizeAuthBaseUrl(rawUrl: string): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.replace(/\/+$/, '')
  try {
    const parsed = new URL(trimmed)
    const pathname = parsed.pathname.replace(/\/+$/, '')
    if (pathname.endsWith('/auth')) {
      return `${parsed.origin}${pathname}`
    }
    return `${parsed.origin}${pathname}/auth`
  } catch {
    return null
  }
}

/**
 * Wraps `globalThis.fetch` with a per-request timeout so hung network calls
 * reject with a `TimeoutError` (which `@aws-amplifygen3/auth-js` turns into an
 * `AuthRetryableFetchError` carrying the timeout cause) rather than spinning
 * indefinitely.
 */
async function authFetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return globalThis.fetch(input, init)
  }

  const controller = new AbortController()
  const upstreamSignal = init?.signal
  let timedOut = false

  if (upstreamSignal?.aborted) {
    controller.abort(upstreamSignal.reason)
  }

  const onUpstreamAbort = () => {
    controller.abort(upstreamSignal?.reason)
  }
  upstreamSignal?.addEventListener('abort', onUpstreamAbort, { once: true })

  const timer = globalThis.setTimeout(() => {
    timedOut = true
    const timeoutErr = new Error(
      `Authentication request timed out after ${AUTH_REQUEST_TIMEOUT_MS / 1000}s`,
    )
    timeoutErr.name = 'TimeoutError'
    controller.abort(timeoutErr)
  }, AUTH_REQUEST_TIMEOUT_MS)

  try {
    return await globalThis.fetch(input, {
      ...init,
      signal: controller.signal,
    })
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(
        `Authentication request timed out after ${AUTH_REQUEST_TIMEOUT_MS / 1000}s`,
      )
      timeoutErr.name = 'TimeoutError'
      throw timeoutErr
    }
    throw err
  } finally {
    globalThis.clearTimeout(timer)
    upstreamSignal?.removeEventListener('abort', onUpstreamAbort)
  }
}

const rawBackendUrl = resolveEnvValue(
  import.meta.env.VITE_AMPLIFY_BACKEND_URL,
  typeof __AMPLIFY_BACKEND_URL__ === 'string' ? __AMPLIFY_BACKEND_URL__ : '',
)

const publishableKey = resolveEnvValue(
  import.meta.env.VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  typeof __AMPLIFY_BACKEND_PUBLISHABLE_KEY__ === 'string'
    ? __AMPLIFY_BACKEND_PUBLISHABLE_KEY__
    : '',
)

const authBaseUrl = normalizeAuthBaseUrl(rawBackendUrl)

const configWarning: string | null = !rawBackendUrl
  ? 'No Amplify Gen 3 backend URL is configured in this environment. Set VITE_AMPLIFY_BACKEND_URL (or AMPLIFY_BACKEND_URL) and VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY (or AMPLIFY_BACKEND_PUBLISHABLE_KEY), or start the local stack with aws amplifygen3 local run.'
  : !authBaseUrl
    ? 'The configured Amplify backend URL is not a valid URL. Check VITE_AMPLIFY_BACKEND_URL / AMPLIFY_BACKEND_URL.'
    : !publishableKey
      ? 'Amplify backend URL is set, but no publishable key was found (VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY / AMPLIFY_BACKEND_PUBLISHABLE_KEY). Auth requests to Amplify Gen 3 backends typically require the branch publishable key in the apikey header.'
      : null

export const authConfig: AuthConfigStatus = {
  isConfigured: Boolean(authBaseUrl),
  hasPublishableKey: Boolean(publishableKey),
  authBaseUrl,
  configWarning,
}

const authClient: ReactAuthClient | null = authBaseUrl
  ? createAuthClient({
      baseURL: authBaseUrl,
      headers: publishableKey ? { apikey: publishableKey } : undefined,
      fetch: authFetchWithTimeout,
    })
  : null

const UNCONFIGURED_SESSION_STATE: SessionState = Object.freeze({
  data: null,
  isPending: false,
  isRefetching: false,
  error: null,
  likelySignedIn: false,
})

const unconfiguredStore: Store<SessionState> = {
  get: () => UNCONFIGURED_SESSION_STATE,
  set: () => {
    // No-op when no backend URL is configured.
  },
  subscribe: () => () => {
    // No-op unsubscribe.
  },
}

async function unconfiguredRefetch(): Promise<SessionState> {
  return UNCONFIGURED_SESSION_STATE
}

/**
 * React hook subscribing to the live Amplify Gen 3 session store.
 * When no backend URL is configured, returns a settled signed-out snapshot
 * without issuing network requests or faking a session.
 */
export function useAuthSession(): UseSessionResult {
  const store = authClient ? authClient.$store : unconfiguredStore
  const refetch = authClient ? authClient.refetch : unconfiguredRefetch
  return useSessionStore(store, refetch)
}

let signOutInFlight = false

function extractErrorCauseName(error: unknown): string {
  if (typeof error !== 'object' || error === null) return ''
  const cause = 'cause' in error ? (error as { cause?: unknown }).cause : undefined
  if (typeof cause === 'object' && cause !== null && 'name' in cause) {
    const name = (cause as { name?: unknown }).name
    if (typeof name === 'string') return name
  }
  return ''
}

function isTimeoutError(error: unknown): boolean {
  if (!error) return false
  const causeName = extractErrorCauseName(error)
  if (causeName === 'TimeoutError' || causeName === 'AbortError') {
    return true
  }
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return true
    }
    if (/timed?\s*out|timeout|aborted/i.test(error.message)) {
      return true
    }
  }
  return false
}

function logSafeAuthError(error: unknown): void {
  if (isAuthError(error)) {
    const code = error.code ?? 'NONE'
    const status = error.status ?? null
    const requestId = error.requestId ?? null
    console.error(`[BridgeLab Auth] code=${code} status=${status ?? 'none'}`, {
      name: error.name,
      code,
      status,
      requestId,
    })
    return
  }

  if (error instanceof Error) {
    console.error(`[BridgeLab Auth] code=CLIENT_ERROR name=${error.name}`, {
      name: error.name,
      code: 'CLIENT_ERROR',
      status: null,
      requestId: null,
    })
    return
  }

  console.error('[BridgeLab Auth] code=UNKNOWN_ERROR', {
    name: typeof error,
    code: 'UNKNOWN_ERROR',
    status: null,
    requestId: null,
  })
}

function syncSignedInStore(session: Session): void {
  if (!authClient) return
  const current = authClient.$store.get()
  if (current.data?.session.access_token !== session.access_token) {
    authClient.$store.set({
      data: {
        session,
        user: session.user,
      },
      isPending: false,
      isRefetching: false,
      error: null,
      likelySignedIn: true,
    })
  }
}

const MSG_ACCOUNT_NOT_FOUND =
  'No account found with this email. Create an account first, or check the email spelling.'
const MSG_WRONG_PASSWORD =
  'Wrong password for this email. Check your password and try again.'
const MSG_WRONG_PASSWORD_OR_NO_ACCOUNT =
  'Wrong password for this email, or no account exists with this email yet. Try again, or create an account first.'
const MSG_INVALID_EMAIL = 'That email address does not look complete.'
const MSG_NETWORK_UNREACHABLE =
  'We could not reach BridgeLab servers. Check your connection and try again in a moment.'
const MSG_RATE_LIMITED = 'Too many attempts. Wait a minute and try again.'
const MSG_EMAIL_NOT_VERIFIED =
  'Please verify your email address before signing in. Check your inbox for the verification link.'
const MSG_EMAIL_ALREADY_EXISTS =
  'An account with this email already exists. Sign in instead.'
const MSG_WEAK_PASSWORD = 'Password must be at least 8 characters long.'
const MSG_SERVER_OR_UNKNOWN =
  'Something went wrong on our side. Try again; if it keeps happening, note the time.'

export function classifyAuthError(error: unknown): FormattedAuthError {
  if (!error) {
    return { message: MSG_SERVER_OR_UNKNOWN }
  }

  logSafeAuthError(error)

  if (isAuthRetryableFetchError(error)) {
    if (typeof error.status === 'number' && error.status >= 500) {
      return { message: MSG_SERVER_OR_UNKNOWN }
    }
    return { message: MSG_NETWORK_UNREACHABLE }
  }

  if (isAuthError(error)) {
    const normalizedCode = (error.code ?? '').trim().toLowerCase()
    const status = typeof error.status === 'number' ? error.status : undefined

    if (
      normalizedCode === 'request_timeout' ||
      normalizedCode === 'hook_timeout' ||
      normalizedCode === 'hook_timeout_after_retry' ||
      status === 408 ||
      status === 504
    ) {
      return { message: MSG_NETWORK_UNREACHABLE }
    }

    if (
      normalizedCode === 'user_not_found' ||
      normalizedCode === 'account_not_found' ||
      normalizedCode === 'credential_account_not_found'
    ) {
      return {
        message: MSG_ACCOUNT_NOT_FOUND,
        action: 'sign-up',
      }
    }

    if (
      normalizedCode === 'invalid_password' ||
      error.name === 'AuthInvalidCredentialsError'
    ) {
      return { message: MSG_WRONG_PASSWORD }
    }

    if (
      normalizedCode === 'invalid_email_or_password' ||
      normalizedCode === 'invalid_credentials'
    ) {
      return {
        message: MSG_WRONG_PASSWORD_OR_NO_ACCOUNT,
        action: 'sign-up',
      }
    }

    if (
      normalizedCode === 'email_exists' ||
      normalizedCode === 'user_already_exists' ||
      normalizedCode === 'user_already_exists_use_another_email'
    ) {
      return {
        message: MSG_EMAIL_ALREADY_EXISTS,
        action: 'sign-in',
      }
    }

    if (
      isAuthWeakPasswordError(error) ||
      normalizedCode === 'weak_password' ||
      normalizedCode === 'password_too_short'
    ) {
      return { message: MSG_WEAK_PASSWORD }
    }

    if (normalizedCode === 'password_too_long') {
      return { message: 'Password must be 128 characters or fewer.' }
    }

    if (
      normalizedCode === 'email_not_confirmed' ||
      normalizedCode === 'email_not_verified' ||
      normalizedCode === 'provider_email_needs_verification'
    ) {
      return { message: MSG_EMAIL_NOT_VERIFIED }
    }

    if (
      normalizedCode === 'over_request_rate_limit' ||
      normalizedCode === 'too_many_requests' ||
      status === 429
    ) {
      return { message: MSG_RATE_LIMITED }
    }

    if (
      normalizedCode === 'signup_disabled' ||
      normalizedCode === 'email_and_password_not_enabled' ||
      normalizedCode === 'email_provider_disabled'
    ) {
      return {
        message:
          'Email and password sign-in is currently turned off on this server.',
      }
    }

    if (
      normalizedCode === 'email_address_invalid' ||
      normalizedCode === 'invalid_email'
    ) {
      return { message: MSG_INVALID_EMAIL }
    }

    if (
      normalizedCode === 'validation_failed' ||
      normalizedCode === 'validation_error' ||
      normalizedCode === 'bad_json'
    ) {
      if (/\bemail\b/i.test(error.message)) {
        return { message: MSG_INVALID_EMAIL }
      }
      if (/\bpassword\b/i.test(error.message)) {
        return { message: MSG_WEAK_PASSWORD }
      }
      return {
        message:
          'Some details look incomplete or invalid. Check your email and password, then try again.',
      }
    }

    if (
      normalizedCode === 'user_banned' ||
      normalizedCode === 'banned_user'
    ) {
      return {
        message:
          'This account is currently disabled. Contact your administrator for help.',
      }
    }

    if (normalizedCode === 'request_blocked') {
      return {
        message:
          'Your request was blocked by the security filter. Check what you entered and try again.',
      }
    }

    if (
      normalizedCode === 'token_mode_unsupported' ||
      isAuthSessionMissingError(error)
    ) {
      return {
        message:
          'Your browser could not keep the sign-in session. Make sure site storage is allowed, refresh, and try again.',
      }
    }

    if (
      normalizedCode === 'database_unavailable' ||
      normalizedCode === 'database_connection_limit' ||
      normalizedCode === 'internal_server_error' ||
      normalizedCode === 'unexpected_failure' ||
      (status !== undefined && status >= 500)
    ) {
      return { message: MSG_SERVER_OR_UNKNOWN }
    }

    if (status === 401) {
      return {
        message: MSG_WRONG_PASSWORD_OR_NO_ACCOUNT,
        action: 'sign-up',
      }
    }

    return { message: MSG_SERVER_OR_UNKNOWN }
  }

  if (
    isTimeoutError(error) ||
    (error instanceof TypeError &&
      /fetch|network|load failed/i.test(error.message))
  ) {
    return { message: MSG_NETWORK_UNREACHABLE }
  }

  return { message: MSG_SERVER_OR_UNKNOWN }
}

export function formatAuthError(error: unknown): string {
  return classifyAuthError(error).message
}

export async function signUpWithEmail(params: {
  name: string
  email: string
  password: string
}): Promise<AuthActionResult> {
  if (!authClient) {
    return {
      ok: false,
      signedIn: false,
      error:
        'Authentication backend is not connected in this environment yet. Configure VITE_AMPLIFY_BACKEND_URL (or run aws amplifygen3 local run) to enable live sign-up.',
      errorAction: null,
    }
  }

  const trimmedName = params.name.trim()
  const trimmedEmail = params.email.trim()

  try {
    const { data, error } = await authClient.signUp.email({
      name: trimmedName || undefined,
      email: trimmedEmail,
      password: params.password,
    })

    if (error) {
      const formatted = classifyAuthError(error)
      return {
        ok: false,
        signedIn: false,
        error: formatted.message,
        errorAction: formatted.action ?? null,
      }
    }

    if (data.session) {
      // Guarantee the reactive store reflects the signed-in session immediately
      // even if an in-flight mount-time `refetch()` bumped the internal epoch.
      syncSignedInStore(data.session)
      return {
        ok: true,
        signedIn: true,
        user: data.user ?? data.session.user ?? null,
        error: null,
        errorAction: null,
      }
    }

    return {
      ok: true,
      signedIn: false,
      user: data.user ?? null,
      requiresVerification: true,
      error: null,
      errorAction: null,
    }
  } catch (err) {
    const formatted = classifyAuthError(err)
    return {
      ok: false,
      signedIn: false,
      error: formatted.message,
      errorAction: formatted.action ?? null,
    }
  }
}

export async function signInWithEmail(params: {
  email: string
  password: string
}): Promise<AuthActionResult> {
  if (!authClient) {
    return {
      ok: false,
      signedIn: false,
      error:
        'Authentication backend is not connected in this environment yet. Configure VITE_AMPLIFY_BACKEND_URL (or run aws amplifygen3 local run) to enable live sign-in.',
      errorAction: null,
    }
  }

  try {
    const { data, error } = await authClient.signIn.email({
      email: params.email.trim(),
      password: params.password,
    })

    if (error) {
      const formatted = classifyAuthError(error)
      return {
        ok: false,
        signedIn: false,
        error: formatted.message,
        errorAction: formatted.action ?? null,
      }
    }

    if ('twoFactorRedirect' in data && data.twoFactorRedirect) {
      return {
        ok: false,
        signedIn: false,
        requiresTwoFactor: true,
        error:
          'Two-factor authentication is enabled for this account, which is not yet wired into the BridgeLab MVP sign-in screen.',
        errorAction: null,
      }
    }

    if (!data.session) {
      return {
        ok: false,
        signedIn: false,
        user: data.user ?? null,
        error:
          'Your browser could not keep the sign-in session. Make sure site storage is allowed, refresh, and try again.',
        errorAction: null,
      }
    }

    // Guarantee the reactive store reflects the signed-in session immediately
    // even if an in-flight mount-time `refetch()` bumped the internal epoch.
    syncSignedInStore(data.session)

    return {
      ok: true,
      signedIn: true,
      user: data.session.user ?? data.user ?? null,
      error: null,
      errorAction: null,
    }
  } catch (err) {
    const formatted = classifyAuthError(err)
    return {
      ok: false,
      signedIn: false,
      error: formatted.message,
      errorAction: formatted.action ?? null,
    }
  }
}

export async function signOutUser(): Promise<{ error: string | null }> {
  if (!authClient) {
    return { error: null }
  }

  signOutInFlight = true
  try {
    const { error } = await authClient.signOut()

    // Guarantee the reactive store reflects signed-out immediately even if an
    // in-flight polling `getSession()` bumped the auth store's internal epoch.
    if (authClient.$store.get().data !== null || authClient.$store.get().likelySignedIn !== false) {
      authClient.$store.set({
        data: null,
        isPending: false,
        isRefetching: false,
        error: null,
        likelySignedIn: false,
      })
    }

    if (error) {
      return { error: formatAuthError(error) }
    }
    return { error: null }
  } catch (err) {
    return { error: formatAuthError(err) }
  } finally {
    signOutInFlight = false
  }
}

/**
 * Returns the active Better Auth JWT (`access_token`) for authenticating
 * PostgREST Data API requests as the `authenticated` PostgreSQL role.
 * Returns `null` when no backend is configured, sign-out is in flight, or no
 * user session is active.
 */
export async function getAuthAccessToken(): Promise<string | null> {
  if (!authClient || signOutInFlight) {
    return null
  }

  try {
    const { data, error } = await authClient.getSession()
    if (signOutInFlight || error || !data.session?.access_token) {
      return null
    }
    return data.session.access_token
  } catch {
    return null
  }
}
