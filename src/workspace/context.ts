import { createContext, useContext } from 'react'
import {
  PLACEHOLDER_WORKSPACE_PROVIDER,
  type WorkspaceProviderAdapter,
} from './types'

export const WorkspaceContext = createContext<WorkspaceProviderAdapter>(
  PLACEHOLDER_WORKSPACE_PROVIDER,
)

export function useWorkspaceProvider(): WorkspaceProviderAdapter {
  return useContext(WorkspaceContext)
}
