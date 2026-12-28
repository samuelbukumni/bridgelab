/**
 * Typed data-layer functions for BridgeLab revocable workspace permission
 * grants and append-only audit logs via the isolated
 * `@aws-amplifygen3/postgrest-js` client.
 *
 * State transitions (`request_permission`, `decide_permission`,
 * `revoke_permission`) run through SECURITY DEFINER RPCs so:
 * - Only the session instructor can request `read_only` permission.
 * - Only the target participant can approve (15-minute expiry), deny, or revoke.
 * - Every transition appends an immutable row to `public.audit_log`.
 */
import type {
  AuditAction,
  AuditLogRow,
  PermissionDecision,
  PermissionGrantRow,
  PermissionGrantStatus,
  PermissionScope,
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
  AuditAction,
  AuditLogRow,
  PermissionDecision,
  PermissionGrantRow,
  PermissionGrantStatus,
  PermissionScope,
}

/**
 * Lists permission grants in a session visible to the caller (participant or
 * instructor, enforced by RLS).
 */
export async function listSessionPermissionGrants(
  sessionId: string,
  options?: { status?: PermissionGrantStatus },
): Promise<DataResult<PermissionGrantRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Permission grants listing')
  }

  let query = client
    .from('permission_grants')
    .select(
      'id, session_id, participant_id, instructor_id, scope, status, requested_at, decided_at, expires_at',
    )
    .eq('session_id', sessionId)
    .order('requested_at', { ascending: false })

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
 * Session instructor requests `read_only` assistance access for a participant
 * via `public.request_permission`.
 */
export async function requestPermission(params: {
  sessionId: string
  participantId: string
  scope?: PermissionScope
}): Promise<DataResult<PermissionGrantRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Requesting workspace permission')
  }

  const { data, error } = await client.rpc('request_permission', {
    p_session_id: params.sessionId,
    p_participant_id: params.participantId,
    p_scope: params.scope ?? 'read_only',
  })

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Participant approves (with server-assigned 15-minute expiry) or denies a
 * pending permission request via `public.decide_permission`.
 */
export async function decidePermission(params: {
  grantId: string
  decision: PermissionDecision
}): Promise<DataResult<PermissionGrantRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Deciding a workspace permission request')
  }

  const { data, error } = await client.rpc('decide_permission', {
    p_grant_id: params.grantId,
    p_decision: params.decision,
  })

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Participant revokes an active or pending permission grant immediately via
 * `public.revoke_permission`.
 */
export async function revokePermission(
  grantId: string,
): Promise<DataResult<PermissionGrantRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Revoking workspace permission')
  }

  const { data, error } = await client.rpc('revoke_permission', {
    p_grant_id: grantId,
  })

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * Lists audit log entries for a session (session instructor only, enforced by
 * PostgreSQL RLS; participants receive an empty result set).
 */
export async function listSessionAuditLog(
  sessionId: string,
  options?: { limit?: number },
): Promise<DataResult<AuditLogRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Session audit log')
  }

  const limit = Math.min(Math.max(options?.limit ?? 100, 1), 500)

  const { data, error } = await client
    .from('audit_log')
    .select('id, session_id, actor_id, action, target_id, metadata, created_at')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
}

/**
 * Pure helper evaluating whether an approved grant is currently active relative
 * to a client timestamp (authoritative enforcement always lives in Postgres).
 */
export function isPermissionGrantCurrentlyActive(
  grant: Pick<PermissionGrantRow, 'status' | 'expires_at'>,
  nowMs: number = Date.now(),
): boolean {
  if (grant.status !== 'approved' || !grant.expires_at) {
    return false
  }
  const expiresAtMs = Date.parse(grant.expires_at)
  return Number.isFinite(expiresAtMs) && expiresAtMs > nowMs
}

/**
 * NOT YET WIRED UI HOOK STUB.
 * Returns an honest placeholder snapshot until permission and audit-log polling
 * are wired into the instructor and participant dashboards.
 */
export function usePermissionGrantsStub(
  _sessionId: string | null,
): PollingResourceStubState<{
  grants: PermissionGrantRow[]
  auditLog: AuditLogRow[]
}> {
  return {
    wired: false,
    data: { grants: [], auditLog: [] },
    isLoading: false,
    error: null,
    statusMessage:
      'Permission grants and audit-log polling hook is a stub and is not yet wired to dashboard UI.',
  }
}
