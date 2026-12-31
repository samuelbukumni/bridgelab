/**
 * Typed data-layer functions for BridgeLab's simulated practice terminal logs.
 *
 * PostgreSQL RLS guarantees:
 * - Participants can insert, read, and clear only their own practice logs.
 * - The session instructor can read a participant's practice terminal log ONLY
 *   while that participant has an active, unexpired `approved` permission grant.
 */
import type { PracticeTerminalLogRow } from './database.types'
import {
  errorResult,
  getPostgrestClient,
  notConnectedResult,
  okResult,
  type DataResult,
} from './postgrest'

export type { PracticeTerminalLogRow }

const TERMINAL_LOG_COLUMNS =
  'id, session_id, participant_id, task_id, cwd, command, output, exit_code, auto_checked_task_id, created_at' as const

export async function listPracticeTerminalLogs(
  sessionId: string,
  options?: { participantId?: string; limit?: number },
): Promise<DataResult<PracticeTerminalLogRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Practice terminal log sync')
  }

  const limit = Math.min(Math.max(options?.limit ?? 80, 1), 200)

  let query = client
    .from('practice_terminal_logs')
    .select(TERMINAL_LOG_COLUMNS)
    .eq('session_id', sessionId)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (options?.participantId) {
    query = query.eq('participant_id', options.participantId)
  }

  const { data, error } = await query
  if (error) {
    return errorResult(error)
  }

  // Return chronological order (oldest -> newest) for natural terminal reading
  return okResult([...(data ?? [])].reverse())
}

export async function appendPracticeTerminalLog(params: {
  sessionId: string
  participantId?: string
  taskId?: string | null
  cwd: string
  command: string
  output: string
  exitCode: number
  autoCheckedTaskId?: string | null
}): Promise<DataResult<PracticeTerminalLogRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Practice terminal log sync')
  }

  const trimmedCommand = params.command.trim().slice(0, 500)
  if (!trimmedCommand) {
    return errorResult(new Error('Command cannot be empty.'), 'INVALID_INPUT')
  }

  const { data, error } = await client
    .from('practice_terminal_logs')
    .insert({
      session_id: params.sessionId,
      ...(params.participantId ? { participant_id: params.participantId } : {}),
      task_id: params.taskId ?? null,
      cwd: params.cwd.slice(0, 255) || '/home/learner',
      command: trimmedCommand,
      output: params.output.slice(0, 4000),
      exit_code: params.exitCode,
      auto_checked_task_id: params.autoCheckedTaskId ?? null,
    })
    .select(TERMINAL_LOG_COLUMNS)
    .single()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

export async function clearOwnPracticeTerminalLogs(
  sessionId: string,
  participantId: string,
): Promise<DataResult<{ cleared: true }>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Practice terminal log reset')
  }

  const { error } = await client
    .from('practice_terminal_logs')
    .delete()
    .eq('session_id', sessionId)
    .eq('participant_id', participantId)

  if (error) {
    return errorResult(error)
  }

  return okResult({ cleared: true })
}
