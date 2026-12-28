export type WorkspaceRole = 'instructor' | 'participant'

export type WorkspacePermissionState = 'none' | 'requested' | 'approved' | 'revoked'

export type WorkspaceCapability =
  | 'read-only-snapshot'
  | 'remote-desktop'
  | 'terminal'
  | 'co-editing'
  | 'code-execution'

/**
 * Modular contract separating live workspace environments from the core
 * BridgeLab session, task, progress, and permission-audit application.
 *
 * Real providers can plug into this boundary later without changing core
 * dashboard components.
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
    'No workspace provider is connected in this build. Future providers will plug into this WorkspaceProvider boundary to support permission-gated read-only assistance.',
  supportedCapabilities: [],
  outOfScopeCapabilities: [
    'remote-desktop',
    'terminal',
    'co-editing',
    'code-execution',
  ],
  getPermissionStatus: () => 'none',
}
