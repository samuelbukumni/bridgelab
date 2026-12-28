import { createContext, useContext } from 'react'

export interface RouterContextValue {
  pathname: string
  search: string
  searchParams: URLSearchParams
  navigate: (to: string, options?: { replace?: boolean }) => void
}

export const RouterContext = createContext<RouterContextValue | null>(null)

export function sanitizeNextPath(rawNext: string | null, fallback = '/app'): string {
  if (!rawNext) return fallback
  if (!rawNext.startsWith('/') || rawNext.startsWith('//')) {
    return fallback
  }
  return rawNext
}

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext)
  if (!ctx) {
    throw new Error('useRouter must be used inside a RouterProvider')
  }
  return ctx
}
