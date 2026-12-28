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

export interface AuthActionResult {
  ok: boolean
  signedIn: boolean
  user?: User | null
  requiresVerification?: boolean
  requiresTwoFactor?: boolean
  error: string | null
}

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

export function formatAuthError(error: unknown): string {
  if (!error) return 'An unexpected authentication error occurred. Please try again.'

  console.error('[BridgeLab Auth]', error)

  if (isAuthRetryableFetchError(error)) {
    return 'Unable to reach BridgeLab right now. Check your connection and try again.'
  }

  if (isAuthError(error)) {
    switch (error.code) {
      case 'invalid_credentials':
      case 'user_not_found':
        return 'Invalid email address or password. Please check your credentials and try again.'
      case 'email_exists':
      case 'user_already_exists':
        return 'An account with this email address already exists. Try signing in instead.'
      case 'weak_password':
        return 'Please choose a stronger password (at least 8 characters) and try again.'
      case 'email_not_confirmed':
        return 'Please verify your email address before signing in.'
      case 'over_request_rate_limit':
        return 'Too many attempts. Please wait a moment and try again.'
      case 'signup_disabled':
        return 'New account registration is currently disabled on this backend.'
      case 'email_address_invalid':
        return 'Please enter a valid email address.'
      default:
        return 'Authentication could not be completed. Please try again.'
    }
  }

  return 'An unexpected authentication error occurred. Please try again.'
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
    }
  }

  const trimmedName = params.name.trim()
  const trimmedEmail = params.email.trim()

  const { data, error } = await authClient.signUp.email({
    name: trimmedName || undefined,
    email: trimmedEmail,
    password: params.password,
  })

  if (error) {
    return {
      ok: false,
      signedIn: false,
      error: formatAuthError(error),
    }
  }

  if (data.session) {
    return {
      ok: true,
      signedIn: true,
      user: data.user ?? data.session.user ?? null,
      error: null,
    }
  }

  return {
    ok: true,
    signedIn: false,
    user: data.user ?? null,
    requiresVerification: true,
    error: null,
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
    }
  }

  const { data, error } = await authClient.signIn.email({
    email: params.email.trim(),
    password: params.password,
  })

  if (error) {
    return {
      ok: false,
      signedIn: false,
      error: formatAuthError(error),
    }
  }

  if ('twoFactorRedirect' in data && data.twoFactorRedirect) {
    return {
      ok: false,
      signedIn: false,
      requiresTwoFactor: true,
      error:
        'Two-factor authentication is enabled for this account, which is not yet wired into the BridgeLab MVP sign-in screen.',
    }
  }

  return {
    ok: true,
    signedIn: Boolean(data.session),
    user: data.session?.user ?? data.user ?? null,
    error: data.session ? null : 'Sign-in completed without an active session. Please try again.',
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
