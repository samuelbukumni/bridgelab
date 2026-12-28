/**
 * Formatting helpers for timestamps, presence recency, grant countdowns, and
 * compact identifier display in dense developer UI tables.
 */

export function shortId(id: string, length = 8): string {
  if (!id) return '—'
  return id.length <= length ? id : `${id.slice(0, length)}…`
}

export function formatRelativeAge(isoDate: string | null | undefined, nowMs: number): string {
  if (!isoDate) return 'never'
  const ts = Date.parse(isoDate)
  if (!Number.isFinite(ts)) return 'unknown'
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSec < 5) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  return `${diffDays}d ago`
}

export function isPresenceOnline(
  lastSeenAt: string | null | undefined,
  nowMs: number,
  thresholdMs = 45_000,
): boolean {
  if (!lastSeenAt) return false
  const ts = Date.parse(lastSeenAt)
  return Number.isFinite(ts) && nowMs - ts <= thresholdMs
}

export function formatCountdown(expiresAt: string | null | undefined, nowMs: number): string {
  if (!expiresAt) return '00:00'
  const expiresMs = Date.parse(expiresAt)
  if (!Number.isFinite(expiresMs)) return '00:00'
  const remainingSec = Math.max(0, Math.ceil((expiresMs - nowMs) / 1000))
  const mins = Math.floor(remainingSec / 60)
  const secs = remainingSec % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function formatClockTime(isoDate: string | null | undefined): string {
  if (!isoDate) return '—'
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function formatShortDateTime(isoDate: string | null | undefined): string {
  if (!isoDate) return '—'
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
