/**
 * Typed data-layer functions for BridgeLab profiles, sessions, membership, and
 * presence heartbeats via the isolated `@aws-amplifygen3/postgrest-js` client.
 *
 * Authorization and join-code hashing are enforced server-side in PostgreSQL
 * RLS policies and SECURITY DEFINER RPCs (`migrations/`).
 */
import type {
  AccountRole,
  CreateSessionRpcRow,
  JoinSessionRpcRow,
  ProfileRow,
  PublicSession,
  SessionMemberRow,
  SessionStatus,
} from './database.types'
import {
  errorResult,
  getPostgrestClient,
  notConnectedResult,
  okResult,
  type DataResult,
  type PollingResourceStubState,
} from './postgrest'
import { isAccountRole } from './roles'

export type {
  AccountRole,
  CreateSessionRpcRow,
  JoinSessionRpcRow,
  ProfileRow,
  PublicSession,
  SessionMemberRow,
  SessionStatus,
}

import { validateAndNormalizeMeetUrl } from './meet'

const PROFILE_COLUMNS = 'id, display_name, role, created_at, updated_at' as const
const PUBLIC_SESSION_COLUMNS =
  'id, instructor_id, title, description, meet_url, status, created_at, expires_at' as const

export async function getOwnProfile(): Promise<DataResult<ProfileRow | null>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Profile lookup')
  }

  const { data, error } = await client
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .maybeSingle()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

export async function upsertOwnProfile(
  displayName: string,
  userId?: string,
): Promise<DataResult<ProfileRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Profile update')
  }

  const trimmed = displayName.trim().slice(0, 120)
  if (!trimmed) {
    return errorResult(new Error('Display name cannot be empty.'), 'INVALID_INPUT')
  }

  const { data, error } = await client
    .from('profiles')
    .upsert(
      {
        ...(userId ? { id: userId } : {}),
        display_name: trimmed,
      },
      { onConflict: 'id' },
    )
    .select(PROFILE_COLUMNS)
    .single()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Persists the signed-in user's account role (`instructor` or `participant`)
 * via the `public.set_account_role` SECURITY DEFINER RPC.
 *
 * PostgreSQL enforces one-time assignment (`NULL -> role`), rejects switching
 * to another role once stored, and returns the persisted `profiles` row.
 */
export async function setAccountRole(
  role: AccountRole,
  displayName?: string | null,
): Promise<DataResult<ProfileRow>> {
  if (!isAccountRole(role)) {
    return errorResult(
      new Error(
        'Choose either "I teach / run sessions" or "I am here to learn" and try again.',
      ),
      'INVALID_INPUT',
    )
  }

  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Account role setup')
  }

  const trimmedName = (displayName ?? '').trim().slice(0, 120)
  const { data, error } = await client.rpc('set_account_role', {
    p_role: role,
    p_display_name: trimmedName || null,
  })

  if (error) {
    return errorResult(error)
  }

  const row = Array.isArray(data) ? data[0] : data
  if (!row) {
    return errorResult(
      new Error('Account role setup returned no profile record.'),
      'EMPTY_RPC_RESULT',
    )
  }

  return okResult(row)
}

/**
 * Fetches display-name profiles for a list of user IDs visible to the caller
 * under PostgreSQL RLS (own profile + members/instructors of shared sessions).
 */
export async function listProfilesByIds(
  userIds: readonly string[],
): Promise<DataResult<ProfileRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Profile lookup')
  }

  const uniqueIds = Array.from(
    new Set(userIds.map((id) => id.trim()).filter(Boolean)),
  )
  if (uniqueIds.length === 0) {
    return okResult([])
  }

  const { data, error } = await client
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .in('id', uniqueIds)

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
}

/**
 * Lists the signed-in user's own session memberships ordered by most recent
 * `joined_at` first, used to determine their default dashboard perspective.
 */
export async function listMyMemberships(
  userId: string,
): Promise<DataResult<SessionMemberRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Session membership listing')
  }

  if (!userId) {
    return okResult([])
  }

  const { data, error } = await client
    .from('session_members')
    .select('session_id, user_id, role, joined_at, last_seen_at')
    .eq('user_id', userId)
    .order('joined_at', { ascending: false })
    .limit(50)

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
}

/**
 * Lists sessions visible to the signed-in user (sessions they instruct or have
 * joined). Filtered server-side by PostgreSQL RLS.
 */
export async function listMySessions(): Promise<DataResult<PublicSession[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Session listing')
  }

  const { data, error } = await client
    .from('sessions')
    .select(PUBLIC_SESSION_COLUMNS)
    .order('created_at', { ascending: false })

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
}

export async function getSessionById(
  sessionId: string,
): Promise<DataResult<PublicSession | null>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Session lookup')
  }

  const { data, error } = await client
    .from('sessions')
    .select(PUBLIC_SESSION_COLUMNS)
    .eq('id', sessionId)
    .maybeSingle()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Lists membership rows for a session. RLS returns the full roster to the
 * session instructor and only the caller's own row to a participant.
 */
export async function listSessionMembers(
  sessionId: string,
): Promise<DataResult<SessionMemberRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Session member listing')
  }

  const { data, error } = await client
    .from('session_members')
    .select('session_id, user_id, role, joined_at, last_seen_at')
    .eq('session_id', sessionId)
    .order('joined_at', { ascending: true })

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
}

/**
 * Creates a live session via the `public.create_session` SECURITY DEFINER RPC.
 * Returns the plaintext `join_code` ONCE; only its SHA-256 hash is persisted.
 */
export async function createSession(params: {
  title: string
  description?: string
  meetUrl?: string | null
}): Promise<DataResult<CreateSessionRpcRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Session creation')
  }

  const title = params.title.trim()
  if (!title) {
    return errorResult(new Error('Session title is required.'), 'INVALID_INPUT')
  }

  const meetValidation = validateAndNormalizeMeetUrl(params.meetUrl)
  if (!meetValidation.ok) {
    return errorResult(new Error(meetValidation.error), 'INVALID_INPUT')
  }

  const { data, error } = await client.rpc('create_session', {
    p_title: title,
    p_description: params.description ?? '',
  })

  if (error) {
    return errorResult(error)
  }

  const row = Array.isArray(data) ? data[0] : data
  if (!row) {
    return errorResult(
      new Error('Session creation RPC returned no row.'),
      'EMPTY_RPC_RESULT',
    )
  }

  if (meetValidation.url) {
    // Persist the validated optional Google Meet link via instructor-only RLS update.
    await client
      .from('sessions')
      .update({ meet_url: meetValidation.url })
      .eq('id', row.id)
  }

  return okResult(row)
}

/**
 * Updates editable session fields (instructor-only, enforced by RLS).
 */
export async function updateSession(
  sessionId: string,
  patch: {
    title?: string
    description?: string
    meet_url?: string | null
    status?: SessionStatus
    expires_at?: string
  },
): Promise<DataResult<PublicSession>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Session update')
  }

  const normalizedPatch = { ...patch }
  if (patch.meet_url !== undefined) {
    const meetValidation = validateAndNormalizeMeetUrl(patch.meet_url)
    if (!meetValidation.ok) {
      return errorResult(new Error(meetValidation.error), 'INVALID_INPUT')
    }
    normalizedPatch.meet_url = meetValidation.url
  }

  const { data, error } = await client
    .from('sessions')
    .update(normalizedPatch)
    .eq('id', sessionId)
    .select(PUBLIC_SESSION_COLUMNS)
    .single()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Joins an active, non-expired session using a human join code via
 * `public.join_session`. Code hashing and expiry checks happen server-side.
 */
export async function joinSession(
  code: string,
): Promise<DataResult<JoinSessionRpcRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Joining a session')
  }

  const trimmedCode = code.trim()
  if (!trimmedCode) {
    return errorResult(new Error('Join code is required.'), 'INVALID_INPUT')
  }

  const { data, error } = await client.rpc('join_session', {
    p_code: trimmedCode,
  })

  if (error) {
    return errorResult(error)
  }

  const row = Array.isArray(data) ? data[0] : data
  if (!row) {
    return errorResult(
      new Error('Join session RPC returned no row.'),
      'EMPTY_RPC_RESULT',
    )
  }

  return okResult(row)
}

/**
 * Sends a polling presence heartbeat via `public.heartbeat`, updating
 * `session_members.last_seen_at` for the signed-in member.
 */
export async function sendHeartbeat(
  sessionId: string,
): Promise<DataResult<{ lastSeenAt: string }>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Presence heartbeat')
  }

  const { data, error } = await client.rpc('heartbeat', {
    p_session_id: sessionId,
  })

  if (error) {
    return errorResult(error)
  }

  return okResult({ lastSeenAt: data })
}

/**
 * NOT YET WIRED UI HOOK STUB.
 * Returns an honest placeholder snapshot so future dashboard polling can bind
 * to a stable type without fabricating session rows before backend wiring.
 */
export function useSessionsStub(): PollingResourceStubState<PublicSession[]> {
  return {
    wired: false,
    data: [],
    isLoading: false,
    error: null,
    statusMessage:
      'Sessions polling hook is a stub and is not yet wired to dashboard UI.',
  }
}
