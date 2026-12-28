import type { ReactNode } from 'react'

export type BadgeTone = 'unconnected' | 'ready' | 'neutral' | 'warning'

interface StatusBadgeProps {
  tone?: BadgeTone
  children: ReactNode
}

export function StatusBadge({ tone = 'neutral', children }: StatusBadgeProps) {
  return <span className={`badge badge--${tone}`}>{children}</span>
}
