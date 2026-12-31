import type { CSSProperties } from 'react'
import { useEffect, useState } from 'react'
import { usePrefersReducedMotion } from '../lib/motion'

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const

interface OdometerCountProps {
  /** Real numeric value to display; always lands accurately on this value. */
  value: number
  suffix?: string
  className?: string
}

/**
 * Accessible odometer-style rolling digit counter for dashboard headline counts.
 * - Uses compositor-friendly vertical digit reels (translateY) with tabular-nums.
 * - Never fabricates numbers: 0 rests at 0, and any non-zero or updated value
 *   rolls smoothly to the exact real integer.
 * - Under prefers-reduced-motion: reduce, renders plain static text immediately.
 */
export function OdometerCount({
  value,
  suffix = '',
  className,
}: OdometerCountProps) {
  const reducedMotion = usePrefersReducedMotion()
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
  const [displayedValue, setDisplayedValue] = useState<number>(() =>
    reducedMotion ? safeValue : 0,
  )

  useEffect(() => {
    if (reducedMotion) {
      return
    }
    let innerFrameId = 0
    const outerFrameId = window.requestAnimationFrame(() => {
      innerFrameId = window.requestAnimationFrame(() => {
        setDisplayedValue(safeValue)
      })
    })
    return () => {
      window.cancelAnimationFrame(outerFrameId)
      if (innerFrameId) {
        window.cancelAnimationFrame(innerFrameId)
      }
    }
  }, [reducedMotion, safeValue])

  const formatted = `${safeValue}${suffix}`

  if (reducedMotion) {
    return (
      <span className={className ? `tabular ${className}` : 'tabular'}>
        {formatted}
      </span>
    )
  }

  const targetDigits = String(safeValue).split('')
  const renderedDigits = String(displayedValue)
    .padStart(targetDigits.length, '0')
    .slice(-targetDigits.length)
    .split('')

  return (
    <span className={className ? `odometer tabular ${className}` : 'odometer tabular'}>
      <span className="sr-only">{formatted}</span>
      <span className="odometer__visual" aria-hidden="true">
        {renderedDigits.map((char, idx) => {
          const digit = Number.parseInt(char, 10)
          const placeFromRight = renderedDigits.length - 1 - idx
          const stripStyle = {
            '--odometer-digit': Number.isNaN(digit) ? 0 : digit,
            '--odometer-delay': `${Math.min(placeFromRight, 3) * 28}ms`,
          } as CSSProperties

          return (
            <span
              key={`place-${placeFromRight}`}
              className="odometer__slot"
            >
              <span className="odometer__strip" style={stripStyle}>
                {DIGITS.map((d) => (
                  <span key={d} className="odometer__digit">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          )
        })}
        {suffix && <span className="odometer__suffix">{suffix}</span>}
      </span>
    </span>
  )
}
