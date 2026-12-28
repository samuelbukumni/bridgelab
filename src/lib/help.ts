/**
 * Typed data-layer functions for BridgeLab help requests via the isolated
 * `@aws-amplifygen3/postgrest-js` client.
 *
 * Creating and resolving help requests go through SECURITY DEFINER RPCs
 * (`request_help`, `resolve_help`) so server-side role/session checks and
 * immutable `audit_log` entries are written atomically.
 */
import type { HelpRequestRow, HelpRequestStatus } from './database.types'
import {
  errorResult,
  getPostgrestClient,
  notConnectedResult,
  okResult,
  type DataResult,
  type PollingResourceStubState,
} from './postgrest'

export type { HelpRequestRow, HelpRequestStatus }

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
    .order('created_at', { ascending: false })

  if (options?.status) {
    query = query.eq('status', options.status)
  }

  const { data, error } = await query

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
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
