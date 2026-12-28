import { StatusBadge } from '../components/StatusBadge'
import { useWorkspaceProvider } from './context'
import type { WorkspaceRole } from './types'

interface WorkspaceBoundaryPanelProps {
  role: WorkspaceRole
}

export function WorkspaceBoundaryPanel({ role }: WorkspaceBoundaryPanelProps) {
  const provider = useWorkspaceProvider()

  return (
    <section
      className="panel panel--boundary"
      aria-labelledby={`workspace-boundary-heading-${role}`}
    >
      <div className="panel__header">
        <div>
          <p className="panel__kicker">WorkspaceProvider boundary</p>
          <h3 id={`workspace-boundary-heading-${role}`} className="panel__title">
            {provider.displayName}
          </h3>
        </div>
        <StatusBadge tone="unconnected">
          {provider.connected ? 'Connected' : 'Not yet connected'}
        </StatusBadge>
      </div>

      <p className="panel__description">{provider.summary}</p>

      <div className="boundary-meta">
        <div className="boundary-meta__item">
          <span className="boundary-meta__label">Provider ID</span>
          <code>{provider.id}</code>
        </div>
        <div className="boundary-meta__item">
          <span className="boundary-meta__label">Permission state</span>
          <code>{provider.getPermissionStatus()}</code>
        </div>
        <div className="boundary-meta__item">
          <span className="boundary-meta__label">Active perspective</span>
          <code>{role}</code>
        </div>
      </div>

      <p className="panel__footnote">
        {role === 'instructor'
          ? 'Planned MVP flow: request permission -> participant approves -> scoped read-only workspace view -> revoke with audit log. Remote desktop, terminal control, co-editing, and code execution are out of scope for the MVP.'
          : 'Planned MVP flow: you stay in control. Instructors must request access, you explicitly approve or decline, and you can revoke access at any time with an audit log entry. No remote desktop or terminal access exists in this build.'}
      </p>
    </section>
  )
}
