/**
 * BridgeLab PostgREST Data API boundary over `@aws-amplifygen3/postgrest-js`.
 *
 * Verified directly against the installed `@aws-amplifygen3/postgrest-js` v1.0.0
 * and `@aws-amplifygen3/backend-client-js` v1.0.0 declarations in `node_modules/`:
 * - `new PostgrestClient<BridgeLabDatabase>(url, { schema, headers, fetch })`
 * - Amplify Gen 3 exposes PostgREST at the unversioned `/rest` gateway prefix
 *   (NOT `/rest/v1`).
 * - Requests carry the public branch `apikey` header plus the signed-in user's
 *   Better Auth JWT in `Authorization: Bearer <token>` so PostgreSQL executes
 *   queries as the `authenticated` role with `auth.uid()` populated.
 *
 * All `@aws-amplifygen3/postgrest-js` construction and error formatting is
 * isolated here; domain modules (`sessions.ts`, `tasks.ts`, `help.ts`,
 * `permissions.ts`) consume `getPostgrestClient()` and return honest
 * "backend not connected" results when no backend URL is configured.
 */
import {
  PostgrestClient,
  type PostgrestError,
} from '@aws-amplifygen3/postgrest-js'
import { getAuthAccessToken } from './auth'
import type { BridgeLabDatabase } from './database.types'

export type { PostgrestError }

export interface DataApiConfigStatus {
  isConfigured: boolean
  hasPublishableKey: boolean
  restBaseUrl: string | null
  configWarning: string | null
}

export type DataResult<T> =
  | {
      ok: true
      data: T
      error: null
      code: null
      notConnected: false
    }
  | {
      ok: false
      data: null
      error: string
      code: string | null
      notConnected: boolean
    }

/**
 * Shared state shape for future polling hooks (not yet wired to dashboard UI).
 */
export interface PollingResourceStubState<T> {
  readonly wired: false
  readonly data: T
  readonly isLoading: false
  readonly error: string | null
  readonly statusMessage: string
}

function resolveEnvValue(primary: string | undefined, fallback: string): string {
  return (primary ?? fallback ?? '').trim()
}

/**
 * Normalizes `AMPLIFY_BACKEND_URL` to the unversioned `/rest` PostgREST prefix
 * used by AWS Amplify Gen 3.
 */
function normalizeRestBaseUrl(rawUrl: string): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.replace(/\/+$/, '')
  try {
    const parsed = new URL(trimmed)
    let pathname = parsed.pathname.replace(/\/+$/, '')
    if (pathname.endsWith('/rest')) {
      return `${parsed.origin}${pathname}`
    }
    if (pathname.endsWith('/auth')) {
      pathname = pathname.slice(0, -'/auth'.length)
    }
    return `${parsed.origin}${pathname}/rest`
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

const restBaseUrl = normalizeRestBaseUrl(rawBackendUrl)

const configWarning: string | null = !rawBackendUrl
  ? 'No Amplify Gen 3 backend URL is configured in this environment. Set VITE_AMPLIFY_BACKEND_URL (or AMPLIFY_BACKEND_URL) and VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY (or AMPLIFY_BACKEND_PUBLISHABLE_KEY), or run aws amplifygen3 local run.'
  : !restBaseUrl
    ? 'The configured Amplify backend URL is not a valid URL. Check VITE_AMPLIFY_BACKEND_URL / AMPLIFY_BACKEND_URL.'
    : !publishableKey
      ? 'Amplify backend URL is set, but no publishable key was found (VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY / AMPLIFY_BACKEND_PUBLISHABLE_KEY). Data API requests require the branch publishable key in the apikey header.'
      : null

export const dataApiConfig: DataApiConfigStatus = {
  isConfigured: Boolean(restBaseUrl),
  hasPublishableKey: Boolean(publishableKey),
  restBaseUrl,
  configWarning,
}

async function authenticatedPostgrestFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers)

  if (publishableKey && !headers.has('apikey')) {
    headers.set('apikey', publishableKey)
  }

  if (!headers.has('Authorization')) {
    const token = await getAuthAccessToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
  }

  return globalThis.fetch(input, {
    ...init,
    headers,
  })
}

const postgrestClient: PostgrestClient<BridgeLabDatabase> | null = restBaseUrl
  ? new PostgrestClient<BridgeLabDatabase>(restBaseUrl, {
      schema: 'public',
      headers: publishableKey ? { apikey: publishableKey } : undefined,
      fetch: authenticatedPostgrestFetch,
      timeout: 30_000,
    })
  : null

/**
 * Internal accessor for `src/lib/*` domain modules. Returns `null` when no
 * Amplify Gen 3 backend URL is configured so callers can return an honest
 * "backend not connected" result without issuing failing network calls.
 */
export function getPostgrestClient(): PostgrestClient<BridgeLabDatabase> | null {
  return postgrestClient
}

export function okResult<T>(data: T): DataResult<T> {
  return {
    ok: true,
    data,
    error: null,
    code: null,
    notConnected: false,
  }
}

export function notConnectedResult<T>(featureName: string): DataResult<T> {
  return {
    ok: false,
    data: null,
    error: `${featureName} is not connected to a live Amplify Gen 3 backend yet. Configure VITE_AMPLIFY_BACKEND_URL and VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY (or run aws amplifygen3 local run) and apply migrations/ first.`,
    code: 'BACKEND_NOT_CONNECTED',
    notConnected: true,
  }
}

export function formatPostgrestError(error: PostgrestError | unknown): string {
  if (!error) {
    return 'An unexpected database request error occurred.'
  }

  if (typeof error === 'object' && error !== null && 'message' in error) {
    const pgError = error as Partial<PostgrestError>
    const code = pgError.code ?? ''

    if (code === '42501' || code === 'PGRST301') {
      return (
        pgError.message ||
        'You do not have permission to perform this action. Make sure you are signed in and authorized for this session.'
      )
    }

    if (code === 'PGRST202' || code === '42P01' || code === '42883') {
      return 'Required database tables or RPC functions were not found on this backend. Apply the SQL migrations in migrations/ first.'
    }

    if (typeof pgError.message === 'string' && pgError.message.trim().length > 0) {
      return pgError.message
    }
  }

  if (error instanceof Error && error.message) {
    return error.message
  }

  return 'An unexpected database request error occurred.'
}

export function errorResult<T>(
  error: PostgrestError | unknown,
  fallbackCode: string | null = null,
): DataResult<T> {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : fallbackCode

  return {
    ok: false,
    data: null,
    error: formatPostgrestError(error),
    code,
    notConnected: false,
  }
}
