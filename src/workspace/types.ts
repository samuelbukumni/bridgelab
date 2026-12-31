import type {
  AssistanceNoteRow,
  HelpRequestRow,
  PermissionGrantRow,
  PracticeTerminalLogRow,
  TaskProgressRow,
  TaskRow,
} from '../lib/database.types'

export type WorkspaceRole = 'instructor' | 'participant'

export type WorkspacePermissionState =
  | 'none'
  | 'requested'
  | 'approved'
  | 'revoked'
  | 'expired'
  | 'denied'

export type WorkspaceCapability =
  | 'read-only-snapshot'
  | 'simulated-practice-terminal-log'
  | 'remote-desktop'
  | 'terminal'
  | 'co-editing'
  | 'code-execution'

/**
 * Read-only assistance payload rendered inside the WorkspaceProvider boundary
 * when a participant has an active approved `read_only` grant.
 */
export interface WorkspaceAssistanceSnapshot {
  readonly grant: PermissionGrantRow
  readonly participantId: string
  readonly participantName?: string
  readonly tasks: readonly TaskRow[]
  readonly progressByTaskId: Readonly<Record<string, TaskProgressRow>>
  readonly helpRequests: readonly HelpRequestRow[]
  readonly terminalLogs: readonly PracticeTerminalLogRow[]
  readonly assistanceNotes: readonly AssistanceNoteRow[]
}

/**
 * Modular contract separating live workspace environments from the core
 * BridgeLab session, task, progress, and permission-audit application.
 *
 * Real external workspace providers can plug into this boundary later without
 * refactoring core session/auth/task/permission flows.
 */
export interface WorkspaceProviderAdapter {
  readonly id: string
  readonly displayName: string
  readonly connected: boolean
  readonly summary: string
  readonly supportedCapabilities: readonly WorkspaceCapability[]
  readonly outOfScopeCapabilities: readonly WorkspaceCapability[]
  getPermissionStatus(): WorkspacePermissionState
}

export const PLACEHOLDER_WORKSPACE_PROVIDER: WorkspaceProviderAdapter = {
  id: 'placeholder-unconnected',
  displayName: 'Unconnected Workspace Boundary',
  connected: false,
  summary:
    'No external workspace runtime is connected in this build. Future workspace providers plug into this WorkspaceProvider boundary.',
  supportedCapabilities: [],
  outOfScopeCapabilities: [
    'remote-desktop',
    'terminal',
    'co-editing',
    'code-execution',
  ],
  getPermissionStatus: () => 'none',
}

export const READ_ONLY_SNAPSHOT_WORKSPACE_PROVIDER: WorkspaceProviderAdapter = {
  id: 'mvp-readonly-task-snapshot',
  displayName: 'Read-Only Task, Notes & Practice Terminal Log Provider',
  connected: true,
  summary:
    'MVP boundary wired to PostgreSQL PostgREST. When a participant approves a read_only grant, instructors inspect their task statuses, notes, help context, and simulated practice terminal log via 4s polling. Real remote desktop, real remote shell, co-editing, and remote code execution providers are out of scope and not connected.',
  supportedCapabilities: [
    'read-only-snapshot',
    'simulated-practice-terminal-log',
  ],
  outOfScopeCapabilities: [
    'remote-desktop',
    'terminal',
    'co-editing',
    'code-execution',
  ],
  getPermissionStatus: () => 'none',
}
