import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'

/**
 * Shrinking-gap stagger delays (ms), capped at 6 steps (175ms max) so long
 * participant or task lists read as a crisp wave and never crawl.
 */
const ROW_STAGGER_DELAYS_MS = [0, 42, 78, 108, 134, 156, 175] as const

export function getRowStaggerStyle(index: number): CSSProperties {
  const safeIndex = Math.max(0, Math.min(index, ROW_STAGGER_DELAYS_MS.length - 1))
  return {
    '--stagger-delay': `${ROW_STAGGER_DELAYS_MS[safeIndex]}ms`,
  } as CSSProperties
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(prefersReducedMotion)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handleChange = () => setReduced(query.matches)

    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', handleChange)
      return () => query.removeEventListener('change', handleChange)
    }
    query.addListener(handleChange)
    return () => query.removeListener(handleChange)
  }, [])

  return reduced
}
