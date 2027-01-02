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

const RAW_DB_ERROR_PATTERN =
  /\b(permission denied|row-level security|relation\s+"|table\s+"?|column\s+"?|constraint\s+"?|syntax error|violates\s+|duplicate key|null value in column|invalid input syntax|schema\s+"|postgrest|pgrst\d+|jwt|sqlstate)\b/i

const KNOWN_RPC_FRIENDLY_MESSAGES: readonly {
  match: RegExp
  friendly: string
}[] = [
  {
    match: /invalid or expired join code/i,
    friendly:
      'That join code is invalid or has expired. Double-check the code with your instructor and try again.',
  },
  {
    match: /session title must be/i,
    friendly: 'Enter a session title between 1 and 160 characters and try again.',
  },
  {
    match: /session description must be/i,
    friendly: 'Keep the session description under 4,000 characters and try again.',
  },
  {
    match: /failed to allocate a unique join code/i,
    friendly: 'Could not generate a join code right now. Please try again.',
  },
  {
    match: /help request message must be/i,
    friendly: 'Enter a short description of what you need help with and try again.',
  },
  {
    match: /only participants of an active session can request help/i,
    friendly:
      'You can only request help while joined as a participant in an active session. Refresh and try again.',
  },
  {
    match: /task does not belong to this session/i,
    friendly:
      'The selected task is no longer part of this session. Refresh the page and try again.',
  },
  {
    match: /help request not found/i,
    friendly: 'This help request could not be found. Refresh to see the latest queue.',
  },
  {
    match: /only the participant or session instructor can resolve/i,
    friendly:
      'Only the participant who opened this request or the session instructor can resolve it.',
  },
  {
    match: /help request is already resolved/i,
    friendly: 'This help request is already marked resolved. Refresh to see the latest state.',
  },
  {
    match: /only the instructor of an active session can request permission/i,
    friendly:
      'Only the instructor of an active session can request read-only access. Refresh and try again.',
  },
  {
    match: /target user is not a participant in this session/i,
    friendly:
      'This user is no longer listed as a participant in the session. Refresh and try again.',
  },
  {
    match: /pending or active permission grant already exists/i,
    friendly:
      'A permission request is already pending or active for this participant. Refresh to check its status.',
  },
  {
    match: /permission (request|grant) not found/i,
    friendly: 'This permission request could not be found. Refresh to see the latest status.',
  },
  {
    match: /only the participant can (approve or deny|revoke)/i,
    friendly: 'Only the participant can approve, deny, or revoke workspace access.',
  },
  {
    match: /only pending permission requests can be decided/i,
    friendly: 'This permission request has already been decided. Refresh to see its current state.',
  },
  {
    match: /cannot approve permission for an inactive or expired session/i,
    friendly: 'This session has ended or expired, so permission can no longer be approved.',
  },
  {
    match: /permission grant cannot be revoked in its current state/i,
    friendly: 'This permission grant is already inactive. Refresh to see the latest status.',
  },
  {
    match: /you are not a member of this session/i,
    friendly: 'You are not a member of this session. Rejoin with a valid join code and try again.',
  },
  {
    match: /sessions_meet_url_valid|meet link/i,
    friendly:
      'Enter a valid Google Meet link starting with https://meet.google.com/ and try again.',
  },
  {
    match: /assistance note must be/i,
    friendly: 'Write a short assistance note before sending.',
  },
  {
    match: /only the session instructor can send assistance notes/i,
    friendly:
      'Only the host of this session can send assistance notes to participants.',
  },
  {
    match: /help request does not belong to this participant/i,
    friendly:
      'That help request no longer matches this participant. Refresh the queue and try again.',
  },
  {
    match: /account role must be either instructor or participant/i,
    friendly:
      'Choose either "I teach / run sessions" or "I am here to learn" and try again.',
  },
  {
    match: /account role is already set and cannot be changed/i,
    friendly:
      'Your account role is already saved and cannot be changed here. Use a separate account if you need the other role.',
  },
  {
    match: /only instructor accounts can create sessions/i,
    friendly:
      'Only instructor accounts can create or manage sessions. Your account is set up as a participant.',
  },
  {
    match: /only instructor accounts can request workspace permission/i,
    friendly:
      'Only instructor accounts can request read-only workspace access.',
  },
  {
    match: /only participant accounts can join sessions/i,
    friendly:
      'Instructor accounts cannot join workshops as participants. Sign in with a participant account to join using a code.',
  },
  {
    match: /choose your account role before/i,
    friendly: 'Finish choosing your account role first, then try again.',
  },
  {
    match: /authentication required/i,
    friendly: 'Your session expired. Sign in again and retry.',
  },
]

function isNetworkError(error: unknown, rawMessage: string): boolean {
  if (error instanceof TypeError && /fetch|network/i.test(rawMessage)) {
    return true
  }
  return /failed to fetch|networkerror|load failed|timeout|aborted/i.test(
    rawMessage,
  )
}

export function formatPostgrestError(
  error: PostgrestError | unknown,
  fallbackCode: string | null = null,
): string {
  if (!error) {
    return 'Something went wrong while contacting BridgeLab. Please try again.'
  }

  // Client-side validation errors created locally in src/lib/* are safe to display directly.
  if (
    fallbackCode === 'INVALID_INPUT' &&
    error instanceof Error &&
    error.message.trim().length > 0
  ) {
    return error.message.trim()
  }

  let code = fallbackCode ?? ''
  let rawMessage = ''

  if (typeof error === 'object' && error !== null) {
    const pgError = error as Partial<PostgrestError>
    if (typeof pgError.code === 'string' && pgError.code.trim()) {
      code = pgError.code.trim()
    }
    if (typeof pgError.message === 'string') {
      rawMessage = pgError.message.trim()
    }
  } else if (typeof error === 'string') {
    rawMessage = error.trim()
  }

  if (rawMessage) {
    const matchedRpc = KNOWN_RPC_FRIENDLY_MESSAGES.find((entry) =>
      entry.match.test(rawMessage),
    )
    if (matchedRpc) {
      return matchedRpc.friendly
    }
  }

  if (isNetworkError(error, rawMessage)) {
    return 'Could not reach BridgeLab right now. Check your connection and try again.'
  }

  if (code === '42501' || code === 'PGRST301' || code === 'PGRST302') {
    return 'You do not have permission to complete this action right now. Refresh or sign in again, then retry.'
  }

  if (code === '23505') {
    return 'That record already exists. Refresh the page to see the latest state and try again.'
  }

  if (code === '23503') {
    return 'A related session or task could not be found. Refresh the page and try again.'
  }

  if (
    code === '23514' ||
    code === '23502' ||
    code === '22P02' ||
    code === '22001' ||
    code === '22023'
  ) {
    return 'Some of the submitted details were not valid. Check your input and try again.'
  }

  if (code === 'PGRST116') {
    return 'The requested item was not found or has already changed. Refresh and try again.'
  }

  if (
    code === 'PGRST202' ||
    code === 'PGRST204' ||
    code === '42P01' ||
    code === '42883' ||
    code === '42703'
  ) {
    return 'BridgeLab is temporarily unable to process this request. Please refresh and try again shortly.'
  }

  if (code === '57014' || code.startsWith('08') || code.startsWith('53')) {
    return 'The server took too long to respond. Please try again in a moment.'
  }

  // Never surface raw Postgres/PostgREST diagnostics to end users.
  if (
    rawMessage &&
    !RAW_DB_ERROR_PATTERN.test(rawMessage) &&
    (code === 'P0001' || code === 'P0002')
  ) {
    return `${rawMessage.replace(/\.$/, '')}. Please try again.`
  }

  return 'Something went wrong while saving your changes. Please try again.'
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

  if (code !== 'INVALID_INPUT' && code !== 'NO_SESSION') {
    console.error('[BridgeLab Data API]', {
      code,
      error,
    })
  }

  return {
    ok: false,
    data: null,
    error: formatPostgrestError(error, fallbackCode),
    code,
    notConnected: false,
  }
}
