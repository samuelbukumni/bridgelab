import type { ReactNode } from 'react'

export type BadgeTone =
  | 'live'
  | 'unconnected'
  | 'ready'
  | 'neutral'
  | 'warning'
  | 'info'
  | 'danger'

interface StatusBadgeProps {
  tone?: BadgeTone
  dot?: boolean
  children: ReactNode
}

export function StatusBadge({
  tone = 'neutral',
  dot = false,
  children,
}: StatusBadgeProps) {
  return (
    <span className={`badge badge--${tone}`}>
      {dot && (
        <span className={`badge__dot badge__dot--${tone}`} aria-hidden="true" />
      )}
      {children}
    </span>
  )
}
