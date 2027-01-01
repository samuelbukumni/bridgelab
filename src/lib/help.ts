/**
 * Typed data-layer functions for BridgeLab help requests via the isolated
 * `@aws-amplifygen3/postgrest-js` client.
 *
 * Creating and resolving help requests go through SECURITY DEFINER RPCs
 * (`request_help`, `resolve_help`) so server-side role/session checks and
 * immutable `audit_log` entries are written atomically.
 */
import type {
  AssistanceNoteRow,
  HelpQueuePositionRow,
  HelpRequestRow,
  HelpRequestStatus,
} from './database.types'
import {
  errorResult,
  getPostgrestClient,
  notConnectedResult,
  okResult,
  type DataResult,
  type PollingResourceStubState,
} from './postgrest'

export type {
  AssistanceNoteRow,
  HelpQueuePositionRow,
  HelpRequestRow,
  HelpRequestStatus,
}

/**
 * Sorts help requests into live queue order:
 * 1. `claimed` requests first (oldest first — currently being helped)
 * 2. `open` requests next (oldest first — FIFO waiting line)
 * 3. `resolved` requests last (most recently resolved first)
 */
export function sortHelpRequestsForQueue(
  requests: readonly HelpRequestRow[],
): HelpRequestRow[] {
  const rank = (status: HelpRequestStatus): number => {
    if (status === 'claimed') return 0
    if (status === 'open') return 1
    return 2
  }

  return [...requests].sort((a, b) => {
    const rankDiff = rank(a.status) - rank(b.status)
    if (rankDiff !== 0) return rankDiff
    if (a.status === 'resolved') {
      const aResolved = a.resolved_at ?? a.created_at
      const bResolved = b.resolved_at ?? b.created_at
      return bResolved.localeCompare(aResolved)
    }
    const createdDiff = a.created_at.localeCompare(b.created_at)
    if (createdDiff !== 0) return createdDiff
    return a.id.localeCompare(b.id)
  })
}

/**
 * Lists help requests for a session. RLS returns only the participant's own
 * requests to participants, and all session help requests to the instructor.
 */
export async function listSessionHelpRequests(
  sessionId: string,
  options?: { status?: HelpRequestStatus },
): Promise<DataResult<HelpRequestRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Help request queue')
  }

  let query = client
    .from('help_requests')
    .select(
      'id, session_id, participant_id, task_id, message, status, created_at, resolved_at',
    )
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true })

  if (options?.status) {
    query = query.eq('status', options.status)
  }

  const { data, error } = await query

  if (error) {
    return errorResult(error)
  }

  return okResult(sortHelpRequestsForQueue(data ?? []))
}

/**
 * Fetches live FIFO help queue order positions via `get_session_help_queue_positions`.
 * Privacy-preserving: participants receive anonymous slot statuses and their own
 * exact position without exposing other learners' identities or messages.
 */
export async function listHelpQueuePositions(
  sessionId: string,
): Promise<DataResult<HelpQueuePositionRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Help queue order')
  }

  const { data, error } = await client.rpc('get_session_help_queue_positions', {
    p_session_id: sessionId,
  })

  if (error) {
    return errorResult(error)
  }

  return okResult(Array.isArray(data) ? data : [])
}

/**
 * Lists instructor assistance notes visible to the caller in a session.
 * RLS returns only notes addressed to the participant, or all notes authored
 * by the session instructor.
 */
export async function listSessionAssistanceNotes(
  sessionId: string,
  options?: { participantId?: string },
): Promise<DataResult<AssistanceNoteRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Assistance notes')
  }

  let query = client
    .from('assistance_notes')
    .select(
      'id, session_id, participant_id, instructor_id, task_id, help_request_id, body, created_at',
    )
    .eq('session_id', sessionId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (options?.participantId) {
    query = query.eq('participant_id', options.participantId)
  }

  const { data, error } = await query

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
}

/**
 * Session instructor sends an assistance note to a participant via
 * `public.send_assistance_note`, appending an immutable `audit_log` entry.
 */
export async function sendAssistanceNote(params: {
  sessionId: string
  participantId: string
  body: string
  taskId?: string | null
  helpRequestId?: string | null
}): Promise<DataResult<AssistanceNoteRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Sending an assistance note')
  }

  const body = params.body.trim()
  if (!body) {
    return errorResult(
      new Error('Write a short assistance note before sending.'),
      'INVALID_INPUT',
    )
  }
  if (body.length > 2000) {
    return errorResult(
      new Error('Keep assistance notes under 2,000 characters.'),
      'INVALID_INPUT',
    )
  }

  const { data, error } = await client.rpc('send_assistance_note', {
    p_session_id: params.sessionId,
    p_participant_id: params.participantId,
    p_body: body,
    p_task_id: params.taskId ?? null,
    p_help_request_id: params.helpRequestId ?? null,
  })

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Participant raises a help request via `public.request_help`, recording an
 * `audit_log` entry server-side.
 */
export async function requestHelp(params: {
  sessionId: string
  message: string
  taskId?: string | null
}): Promise<DataResult<HelpRequestRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Submitting a help request')
  }

  const message = params.message.trim()
  if (!message) {
    return errorResult(
      new Error('Please describe what you need help with.'),
      'INVALID_INPUT',
    )
  }
  if (message.length > 2000) {
    return errorResult(
      new Error('Keep help requests under 2,000 characters.'),
      'INVALID_INPUT',
    )
  }

  const { data, error } = await client.rpc('request_help', {
    p_session_id: params.sessionId,
    p_message: message,
    p_task_id: params.taskId ?? null,
  })

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Marks an open help request as `claimed` (instructor triage).
 * Enforced by `help_requests` RLS update policy and column-level grants.
 */
export async function claimHelpRequest(
  helpRequestId: string,
): Promise<DataResult<HelpRequestRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Claiming a help request')
  }

  const { data, error } = await client
    .from('help_requests')
    .update({ status: 'claimed', resolved_at: null })
    .eq('id', helpRequestId)
    .eq('status', 'open')
    .select(
      'id, session_id, participant_id, task_id, message, status, created_at, resolved_at',
    )
    .single()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Resolves a help request via `public.resolve_help` (allowed for the requesting
 * participant or the session instructor) and records an `audit_log` entry.
 */
export async function resolveHelpRequest(
  helpRequestId: string,
): Promise<DataResult<HelpRequestRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Resolving a help request')
  }

  const { data, error } = await client.rpc('resolve_help', {
    p_help_request_id: helpRequestId,
  })

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * NOT YET WIRED UI HOOK STUB.
 * Returns an honest placeholder snapshot until help-queue polling is wired into
 * the instructor and participant dashboards.
 */
export function useHelpRequestsStub(
  _sessionId: string | null,
): PollingResourceStubState<HelpRequestRow[]> {
  return {
    wired: false,
    data: [],
    isLoading: false,
    error: null,
    statusMessage:
      'Help request queue polling hook is a stub and is not yet wired to dashboard UI.',
  }
}
