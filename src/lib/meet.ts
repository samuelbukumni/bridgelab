/**
 * Strict Google Meet URL validation and normalization helper.
 *
 * Uses the web platform `Origin` API when available with a `new URL()` fallback
 * so spoofed hostnames (e.g. `https://meet.google.com.evil.example`),
 * non-HTTPS schemes, and unsafe protocols (`javascript:`, `data:`) are rejected.
 */

export const GOOGLE_MEET_CREATE_URL = 'https://meet.google.com/new'

const GOOGLE_MEET_ORIGIN = 'https://meet.google.com'
const SAFE_MEET_PATH_PATTERN = /^\/[A-Za-z0-9._/?=&%+-]+$/

type OriginConstructor = {
  from(value: unknown): {
    isSameOrigin(other: unknown): boolean
  }
}

function isGoogleMeetOrigin(candidateUrl: URL): boolean {
  if (candidateUrl.protocol !== 'https:') {
    return false
  }

  try {
    const originCtor = (globalThis as { Origin?: OriginConstructor }).Origin
    if (originCtor && typeof originCtor.from === 'function') {
      return originCtor
        .from(candidateUrl)
        .isSameOrigin(originCtor.from(GOOGLE_MEET_ORIGIN))
    }
  } catch {
    return false
  }

  return (
    candidateUrl.origin !== 'null' &&
    candidateUrl.origin === GOOGLE_MEET_ORIGIN &&
    candidateUrl.hostname === 'meet.google.com' &&
    candidateUrl.port === ''
  )
}

export type MeetUrlValidationResult =
  | { ok: true; url: string | null; error: null }
  | { ok: false; url: null; error: string }

/**
 * Normalizes and validates an optional Google Meet link.
 * - Empty/whitespace input returns `{ ok: true, url: null }`.
 * - Accepts `meet.google.com/abc-defg-hij` and prefixes `https://`.
 * - Rejects non-Google-Meet URLs, HTTP downgrades, or empty room paths.
 */
export function validateAndNormalizeMeetUrl(
  rawInput: string | null | undefined,
): MeetUrlValidationResult {
  const trimmed = (rawInput ?? '').trim()
  if (!trimmed) {
    return { ok: true, url: null, error: null }
  }

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^meet\.google\.com\//i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed

  let parsed: URL
  try {
    parsed = new URL(withScheme)
  } catch {
    return {
      ok: false,
      url: null,
      error:
        'Paste a full Google Meet link such as https://meet.google.com/abc-defg-hij.',
    }
  }

  if (!isGoogleMeetOrigin(parsed)) {
    return {
      ok: false,
      url: null,
      error:
        'Only official Google Meet links starting with https://meet.google.com/ are supported.',
    }
  }

  const pathAndQuery = `${parsed.pathname}${parsed.search}`
  if (parsed.pathname === '/') {
    return {
      ok: false,
      url: null,
      error:
        'Include the Google Meet room code at the end of the link (for example, https://meet.google.com/abc-defg-hij).',
    }
  }

  if (parsed.pathname.toLowerCase() === '/new') {
    return {
      ok: false,
      url: null,
      error:
        'Paste the room link created by Google Meet (such as https://meet.google.com/abc-defg-hij), not the /new shortcut.',
    }
  }

  const normalizedUrl = `${GOOGLE_MEET_ORIGIN}${pathAndQuery}`
  if (normalizedUrl.length > 500) {
    return {
      ok: false,
      url: null,
      error: 'Google Meet link must be 500 characters or fewer.',
    }
  }

  if (!SAFE_MEET_PATH_PATTERN.test(pathAndQuery)) {
    return {
      ok: false,
      url: null,
      error:
        'That Google Meet link contains unsupported characters. Paste the exact link from Google Meet.',
    }
  }

  return {
    ok: true,
    url: normalizedUrl,
    error: null,
  }
}

/**
 * Returns a safe, verified Google Meet href for rendering in `<a href>` or `null`
 * if the stored value is empty or fails origin validation.
 */
export function getSafeMeetHref(rawUrl: string | null | undefined): string | null {
  const result = validateAndNormalizeMeetUrl(rawUrl)
  return result.ok ? result.url : null
}

/**
 * Compact display label for a verified Google Meet link (e.g. `meet.google.com/abc-defg-hij`).
 */
export function formatMeetDisplayLabel(rawUrl: string | null | undefined): string {
  const safe = getSafeMeetHref(rawUrl)
  if (!safe) return ''
  try {
    const parsed = new URL(safe)
    return `${parsed.hostname}${parsed.pathname}`
  } catch {
    return safe
  }
}
