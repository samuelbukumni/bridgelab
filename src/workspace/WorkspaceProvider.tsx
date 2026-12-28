import type { ReactNode } from 'react'
import { WorkspaceContext } from './context'
import {
  PLACEHOLDER_WORKSPACE_PROVIDER,
  type WorkspaceProviderAdapter,
} from './types'

interface WorkspaceProviderProps {
  adapter?: WorkspaceProviderAdapter
  children: ReactNode
}

export function WorkspaceProvider({
  adapter = PLACEHOLDER_WORKSPACE_PROVIDER,
  children,
}: WorkspaceProviderProps) {
  return (
    <WorkspaceContext.Provider value={adapter}>
      {children}
    </WorkspaceContext.Provider>
  )
}
