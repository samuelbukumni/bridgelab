/**
 * Typed data-layer functions for BridgeLab session tasks and participant task
 * progress via the isolated `@aws-amplifygen3/postgrest-js` client.
 *
 * RLS enforces:
 * - Only the session instructor can create, update, or delete tasks.
 * - Session members (instructor + joined participants) can read tasks.
 * - Task progress is writable only by its owner (`user_id = auth.uid()`) and
 *   readable by the owner + session instructor.
 */
import type {
  TaskProgressRow,
  TaskProgressStatus,
  TaskRow,
} from './database.types'
import {
  errorResult,
  getPostgrestClient,
  notConnectedResult,
  okResult,
  type DataResult,
  type PollingResourceStubState,
} from './postgrest'

export type { TaskProgressRow, TaskProgressStatus, TaskRow }

export async function listSessionTasks(
  sessionId: string,
): Promise<DataResult<TaskRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Task listing')
  }

  const { data, error } = await client
    .from('tasks')
    .select('id, session_id, title, instructions, check_command, sort_order, created_at')
    .eq('session_id', sessionId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
}

export async function createTask(params: {
  sessionId: string
  title: string
  instructions?: string
  checkCommand?: string
  sortOrder?: number
}): Promise<DataResult<TaskRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Task creation')
  }

  const title = params.title.trim()
  if (!title) {
    return errorResult(new Error('Task title is required.'), 'INVALID_INPUT')
  }

  const { data, error } = await client
    .from('tasks')
    .insert({
      session_id: params.sessionId,
      title,
      instructions: params.instructions ?? '',
      check_command: (params.checkCommand ?? '').trim().slice(0, 300),
      sort_order: params.sortOrder ?? 0,
    })
    .select('id, session_id, title, instructions, check_command, sort_order, created_at')
    .single()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

export async function updateTask(
  taskId: string,
  patch: {
    title?: string
    instructions?: string
    checkCommand?: string
    sortOrder?: number
  },
): Promise<DataResult<TaskRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Task update')
  }

  const payload: {
    title?: string
    instructions?: string
    check_command?: string
    sort_order?: number
  } = {}

  if (patch.title !== undefined) {
    const trimmed = patch.title.trim()
    if (!trimmed) {
      return errorResult(new Error('Task title cannot be empty.'), 'INVALID_INPUT')
    }
    payload.title = trimmed
  }
  if (patch.instructions !== undefined) {
    payload.instructions = patch.instructions
  }
  if (patch.checkCommand !== undefined) {
    payload.check_command = patch.checkCommand.trim().slice(0, 300)
  }
  if (patch.sortOrder !== undefined) {
    payload.sort_order = patch.sortOrder
  }

  const { data, error } = await client
    .from('tasks')
    .update(payload)
    .eq('id', taskId)
    .select('id, session_id, title, instructions, check_command, sort_order, created_at')
    .single()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

export async function deleteTask(
  taskId: string,
): Promise<DataResult<{ deletedId: string }>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Task deletion')
  }

  const { error } = await client.from('tasks').delete().eq('id', taskId)

  if (error) {
    return errorResult(error)
  }

  return okResult({ deletedId: taskId })
}

/**
 * Lists task progress for a set of task IDs.
 * RLS returns only the caller's rows for participants, and all participants'
 * progress rows for the session instructor.
 */
export async function listTaskProgress(
  taskIds: readonly string[],
): Promise<DataResult<TaskProgressRow[]>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Task progress listing')
  }

  if (taskIds.length === 0) {
    return okResult([])
  }

  const { data, error } = await client
    .from('task_progress')
    .select('task_id, user_id, status, note, updated_at')
    .in('task_id', [...taskIds])
    .order('updated_at', { ascending: false })

  if (error) {
    return errorResult(error)
  }

  return okResult(data ?? [])
}

/**
 * Upserts the signed-in member's progress on a task.
 * PostgreSQL RLS enforces `user_id = auth.uid()` and session membership.
 */
export async function upsertOwnTaskProgress(params: {
  taskId: string
  userId?: string
  status: TaskProgressStatus
  note?: string
}): Promise<DataResult<TaskProgressRow>> {
  const client = getPostgrestClient()
  if (!client) {
    return notConnectedResult('Task progress update')
  }

  const { data, error } = await client
    .from('task_progress')
    .upsert(
      {
        task_id: params.taskId,
        ...(params.userId ? { user_id: params.userId } : {}),
        status: params.status,
        note: params.note ?? '',
      },
      { onConflict: 'task_id,user_id' },
    )
    .select('task_id, user_id, status, note, updated_at')
    .single()

  if (error) {
    return errorResult(error)
  }

  return okResult(data)
}

/**
 * NOT YET WIRED UI HOOK STUB.
 * Returns an honest placeholder snapshot until task polling is wired into
 * InstructorDashboard and ParticipantDashboard.
 */
export function useSessionTasksStub(
  _sessionId: string | null,
): PollingResourceStubState<{
  tasks: TaskRow[]
  progress: TaskProgressRow[]
}> {
  return {
    wired: false,
    data: { tasks: [], progress: [] },
    isLoading: false,
    error: null,
    statusMessage:
      'Tasks and progress polling hook is a stub and is not yet wired to dashboard UI.',
  }
}
