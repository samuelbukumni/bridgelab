import { describe, expect, it } from 'vitest'
import {
  formatMeetDisplayLabel,
  getSafeMeetHref,
  GOOGLE_MEET_CREATE_URL,
  validateAndNormalizeMeetUrl,
} from './meet'

describe('Meet link empty and optional states', () => {
  it.each([null, undefined, '', '   ', '\t\n  '])(
    'treats empty/unset input (%j) as an optional cleared link',
    (rawInput) => {
      expect(validateAndNormalizeMeetUrl(rawInput)).toEqual({
        ok: true,
        url: null,
        error: null,
      })
      expect(getSafeMeetHref(rawInput)).toBeNull()
      expect(formatMeetDisplayLabel(rawInput)).toBe('')
    },
  )
})

describe('validateAndNormalizeMeetUrl — valid links and normalization', () => {
  it.each([
    {
      name: 'standard Meet room URL',
      input: 'https://meet.google.com/abc-defg-hij',
      want: 'https://meet.google.com/abc-defg-hij',
    },
    {
      name: 'trimmed surrounding whitespace',
      input: '   https://meet.google.com/abc-defg-hij   ',
      want: 'https://meet.google.com/abc-defg-hij',
    },
    {
      name: 'uppercase scheme and host normalized to lowercase',
      input: 'HTTPS://MEET.GOOGLE.COM/abc-defg-hij',
      want: 'https://meet.google.com/abc-defg-hij',
    },
    {
      name: 'schemeless meet.google.com shorthand prefixed with https://',
      input: 'meet.google.com/abc-defg-hij',
      want: 'https://meet.google.com/abc-defg-hij',
    },
    {
      name: 'uppercase schemeless shorthand prefixed with https://',
      input: 'MEET.GOOGLE.COM/abc-defg-hij',
      want: 'https://meet.google.com/abc-defg-hij',
    },
    {
      name: 'query parameters preserved',
      input: 'https://meet.google.com/abc-defg-hij?authuser=0&hs=122',
      want: 'https://meet.google.com/abc-defg-hij?authuser=0&hs=122',
    },
    {
      name: 'hash fragment stripped during normalization',
      input: 'https://meet.google.com/abc-defg-hij#participants',
      want: 'https://meet.google.com/abc-defg-hij',
    },
    {
      name: 'explicit default HTTPS port normalized away',
      input: 'https://meet.google.com:443/abc-defg-hij',
      want: 'https://meet.google.com/abc-defg-hij',
    },
    {
      name: 'lookup nickname room path',
      input: 'https://meet.google.com/lookup/cohort_2027-alpha',
      want: 'https://meet.google.com/lookup/cohort_2027-alpha',
    },
    {
      name: 'userinfo on official Meet host stripped during normalization',
      input: 'https://user:pass@meet.google.com/abc-defg-hij',
      want: 'https://meet.google.com/abc-defg-hij',
    },
    {
      name: 'official create URL constant',
      input: GOOGLE_MEET_CREATE_URL,
      want: 'https://meet.google.com/new',
    },
  ])('accepts and normalizes $name', ({ input, want }) => {
    expect(validateAndNormalizeMeetUrl(input)).toEqual({
      ok: true,
      url: want,
      error: null,
    })
    expect(getSafeMeetHref(input)).toBe(want)
  })

  it('accepts a Meet URL at the 500-character boundary and rejects 501 characters', () => {
    const prefix = 'https://meet.google.com/'
    const exact500 = `${prefix}${'a'.repeat(500 - prefix.length)}`
    const tooLong501 = `${prefix}${'a'.repeat(501 - prefix.length)}`

    expect(exact500).toHaveLength(500)
    expect(tooLong501).toHaveLength(501)

    expect(validateAndNormalizeMeetUrl(exact500)).toEqual({
      ok: true,
      url: exact500,
      error: null,
    })

    const rejected = validateAndNormalizeMeetUrl(tooLong501)
    expect(rejected.ok).toBe(false)
    expect(rejected.url).toBeNull()
    expect(rejected.error).toContain('room code')
    expect(getSafeMeetHref(tooLong501)).toBeNull()
  })
})

describe('validateAndNormalizeMeetUrl — invalid and unsafe URLs', () => {
  it.each([
    'not a url',
    'abc-defg-hij',
    'meet.google.com',
  ])('rejects unparseable input "%s" with paste guidance', (badInput) => {
    const result = validateAndNormalizeMeetUrl(badInput)
    expect(result.ok).toBe(false)
    expect(result.url).toBeNull()
    expect(result.error).toContain('Paste a full Google Meet link')
    expect(getSafeMeetHref(badInput)).toBeNull()
    expect(formatMeetDisplayLabel(badInput)).toBe('')
  })

  it.each([
    'http://meet.google.com/abc-defg-hij',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://meet.google.com/abc-defg-hij',
    'file:///etc/passwd',
    'https://meet.google.com.evil.example/abc-defg-hij',
    'https://evilmeet.google.com/abc-defg-hij',
    'https://zoom.us/j/123456789',
    'https://google.com/abc-defg-hij',
    'https://meet.google.com@evil.example/abc-defg-hij',
    'https://meet.google.com:8443/abc-defg-hij',
  ])('rejects non-HTTPS, unsafe-scheme, spoofed-origin, or custom-port URL "%s"', (badUrl) => {
    const result = validateAndNormalizeMeetUrl(badUrl)
    expect(result.ok).toBe(false)
    expect(result.url).toBeNull()
    expect(result.error).toContain('Only official Google Meet links')
    expect(getSafeMeetHref(badUrl)).toBeNull()
    expect(formatMeetDisplayLabel(badUrl)).toBe('')
  })

  it.each([
    'https://meet.google.com',
    'https://meet.google.com/',
    'https://meet.google.com/?authuser=0',
    'meet.google.com/',
    'https://meet.google.com/abc;evil',
    'https://meet.google.com/abc(1)',
    'https://meet.google.com/abc!',
    'https://meet.google.com/abc-defg-hij?x=a$b',
  ])('rejects missing room paths or disallowed path/query characters in "%s"', (badPathUrl) => {
    const result = validateAndNormalizeMeetUrl(badPathUrl)
    expect(result.ok).toBe(false)
    expect(result.url).toBeNull()
    expect(result.error).toContain('room code')
    expect(getSafeMeetHref(badPathUrl)).toBeNull()
    expect(formatMeetDisplayLabel(badPathUrl)).toBe('')
  })

  it('respects globalThis.Origin when available and fails closed if Origin.from throws', () => {
    const g = globalThis as { Origin?: unknown }
    const hadOrigin = Object.prototype.hasOwnProperty.call(g, 'Origin')
    const previousOrigin = g.Origin

    try {
      // Same-origin check returning false must reject even a syntactically valid URL
      g.Origin = {
        from: () => ({
          isSameOrigin: () => false,
        }),
      }
      const rejectedByOrigin = validateAndNormalizeMeetUrl(
        'https://meet.google.com/abc-defg-hij',
      )
      expect(rejectedByOrigin.ok).toBe(false)
      expect(rejectedByOrigin.url).toBeNull()

      // Throwing Origin.from must fail closed instead of throwing unhandled
      g.Origin = {
        from: () => {
          throw new Error('opaque origin')
        },
      }
      const rejectedOnThrow = validateAndNormalizeMeetUrl(
        'https://meet.google.com/abc-defg-hij',
      )
      expect(rejectedOnThrow.ok).toBe(false)
      expect(rejectedOnThrow.url).toBeNull()

      // Genuine same-origin comparison allows official Meet URL and rejects others
      g.Origin = {
        from: (value: unknown) => {
          const origin = value instanceof URL ? value.origin : new URL(String(value)).origin
          return {
            isSameOrigin: (other: { origin: string }) => origin === other.origin,
            origin,
          }
        },
      }
      expect(
        validateAndNormalizeMeetUrl('https://meet.google.com/abc-defg-hij').ok,
      ).toBe(true)
      expect(
        validateAndNormalizeMeetUrl('https://meet.google.com.evil.example/abc-defg-hij').ok,
      ).toBe(false)
    } finally {
      if (hadOrigin) {
        g.Origin = previousOrigin
      } else {
        delete g.Origin
      }
    }
  })
})

describe('formatMeetDisplayLabel', () => {
  it('formats verified Meet links as hostname + pathname without scheme or query params', () => {
    expect(
      formatMeetDisplayLabel('https://meet.google.com/abc-defg-hij?authuser=0&hs=122'),
    ).toBe('meet.google.com/abc-defg-hij')
    expect(formatMeetDisplayLabel('meet.google.com/xyz-uvwx-rst')).toBe(
      'meet.google.com/xyz-uvwx-rst',
    )
    expect(formatMeetDisplayLabel('https://meet.google.com/lookup/lab-room')).toBe(
      'meet.google.com/lookup/lab-room',
    )
  })
})
