import type { ReactNode } from 'react'

interface IconSwapProps {
  /** When true, displays the active icon; otherwise displays the default icon. */
  active: boolean
  defaultIcon: ReactNode
  activeIcon: ReactNode
  size?: number
}

/**
 * Tactile two-state icon swap with subtle scale / squash-and-stretch settle.
 * Preserves exact icon slot dimensions and switches instantaneously under
 * prefers-reduced-motion: reduce.
 */
export function IconSwap({
  active,
  defaultIcon,
  activeIcon,
  size = 18,
}: IconSwapProps) {
  return (
    <span
      className="icon-swap"
      data-active={active ? 'true' : 'false'}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="icon-swap__layer icon-swap__layer--default">
        {defaultIcon}
      </span>
      <span className="icon-swap__layer icon-swap__layer--active">
        {activeIcon}
      </span>
    </span>
  )
}
