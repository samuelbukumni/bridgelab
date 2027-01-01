import { useState, type FormEvent } from 'react'
import {
  IconCopy,
  IconExternalLink,
  IconVideo,
} from './Icons'
import { StatusBadge } from './StatusBadge'
import {
  formatMeetDisplayLabel,
  getSafeMeetHref,
  GOOGLE_MEET_CREATE_URL,
  validateAndNormalizeMeetUrl,
} from '../lib/meet'

interface SessionMeetCardProps {
  role: 'instructor' | 'participant'
  sessionActive: boolean
  meetUrl: string | null | undefined
  onSaveMeetUrl?: (
    nextUrl: string | null,
  ) => Promise<{ ok: boolean; error?: string | null }>
}

export function SessionMeetCard({
  role,
  sessionActive,
  meetUrl,
  onSaveMeetUrl,
}: SessionMeetCardProps) {
  const safeHref = getSafeMeetHref(meetUrl)
  const [isEditing, setIsEditing] = useState(false)
  const [draftUrl, setDraftUrl] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  if (role === 'participant') {
    if (!safeHref) return null

    return (
      <section
        className="meet-strip"
        id="participant-meet-link-card"
        aria-labelledby="participant-meet-heading"
      >
        <div className="meet-strip__left">
          <span className="meet-strip__icon" aria-hidden="true">
            <IconVideo size={18} />
          </span>
          <div className="meet-strip__copy">
            <div className="meet-strip__title-row">
              <h2 id="participant-meet-heading" className="meet-strip__title">
                Google Meet call
              </h2>
              <StatusBadge tone="neutral">External link · New tab</StatusBadge>
            </div>
            <p className="meet-strip__desc">
              Opens your host&apos;s Google Meet room in a new tab (
              <span className="mono-text">{formatMeetDisplayLabel(safeHref)}</span>
              ). External link only — no embedded video or remote screen control.
            </p>
          </div>
        </div>

        <div className="meet-strip__actions">
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            id="participant-join-meet-btn"
            className="btn btn--subtle btn--sm"
          >
            <IconVideo size={15} />
            <span>Join Google Meet</span>
            <IconExternalLink size={14} />
          </a>
        </div>
      </section>
    )
  }

  const startEditing = () => {
    setDraftUrl(safeHref ?? '')
    setValidationError(null)
    setIsEditing(true)
  }

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!onSaveMeetUrl) return
    setValidationError(null)

    const checked = validateAndNormalizeMeetUrl(draftUrl)
    if (!checked.ok) {
      setValidationError(checked.error)
      return
    }

    setIsSaving(true)
    const res = await onSaveMeetUrl(checked.url)
    setIsSaving(false)

    if (!res.ok) {
      setValidationError(
        res.error ?? 'Could not save the Google Meet link. Try again.',
      )
      return
    }

    setIsEditing(false)
    setDraftUrl('')
  }

  const handleRemove = async () => {
    if (!onSaveMeetUrl) return
    setValidationError(null)
    setIsSaving(true)
    const res = await onSaveMeetUrl(null)
    setIsSaving(false)
    if (!res.ok) {
      setValidationError(
        res.error ?? 'Could not remove the Google Meet link. Try again.',
      )
      return
    }
    setIsEditing(false)
    setDraftUrl('')
  }

  const handleCopyLink = async () => {
    if (!safeHref) return
    try {
      await navigator.clipboard.writeText(safeHref)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setValidationError(
        'Clipboard access was blocked. Copy the Google Meet link manually.',
      )
    }
  }

  return (
    <section
      className="meet-strip meet-strip--host"
      id="instructor-meet-link-card"
      aria-labelledby="instructor-meet-heading"
    >
      <div className="meet-strip__top">
        <div className="meet-strip__left">
          <span className="meet-strip__icon" aria-hidden="true">
            <IconVideo size={18} />
          </span>
          <div className="meet-strip__copy">
            <div className="meet-strip__title-row">
              <h2 id="instructor-meet-heading" className="meet-strip__title">
                Google Meet link
              </h2>
              <StatusBadge tone={safeHref ? 'ready' : 'neutral'} dot={Boolean(safeHref)}>
                {safeHref
                  ? 'External link active'
                  : 'External link · Not added'}
              </StatusBadge>
            </div>
            <p className="meet-strip__desc">
              {safeHref ? (
                <>
                  Participants see a button to open{' '}
                  <span className="mono-text">
                    {formatMeetDisplayLabel(safeHref)}
                  </span>{' '}
                  in a new tab. External Google Meet link only — no embedded
                  video or remote control.
                </>
              ) : (
                'Create a Google Meet room in a new tab and paste its link here so participants can join in one click. External link only — no embedded video or remote control.'
              )}
            </p>
          </div>
        </div>

        <div className="meet-strip__actions">
          {safeHref ? (
            <>
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                id="instructor-open-meet-btn"
                className="btn btn--subtle btn--sm"
              >
                <IconVideo size={15} />
                <span>Open Google Meet</span>
                <IconExternalLink size={14} />
              </a>
              <button
                type="button"
                className="btn-text"
                onClick={() => void handleCopyLink()}
              >
                <IconCopy size={14} />
                {copied ? 'Copied' : 'Copy link'}
              </button>
              {sessionActive && onSaveMeetUrl && !isEditing && (
                <button
                  type="button"
                  id="instructor-edit-meet-btn"
                  className="btn-text"
                  onClick={startEditing}
                >
                  Edit link
                </button>
              )}
            </>
          ) : (
            <>
              <a
                href={GOOGLE_MEET_CREATE_URL}
                target="_blank"
                rel="noopener noreferrer"
                id="instructor-create-meet-btn"
                className="btn btn--subtle btn--sm"
              >
                <span>Create Meet room</span>
                <IconExternalLink size={14} />
              </a>
              {sessionActive && onSaveMeetUrl && !isEditing && (
                <button
                  type="button"
                  id="instructor-add-meet-btn"
                  className="btn-text btn-text--accent"
                  onClick={startEditing}
                >
                  Paste Meet link
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {sessionActive && isEditing && onSaveMeetUrl && (
        <form
          className="meet-strip__editor"
          onSubmit={handleSave}
          noValidate
          id="instructor-meet-url-form"
        >
          <div className="field">
            <label htmlFor="session-meet-url-input">
              <span>Google Meet URL</span>
              <a
                href={GOOGLE_MEET_CREATE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="field__optional meet-strip__helper-link"
              >
                Start a new Meet room ↗
              </a>
            </label>
            <div className="inline-form">
              <input
                id="session-meet-url-input"
                type="url"
                className={validationError ? 'input input--error' : 'input'}
                placeholder="https://meet.google.com/abc-defg-hij"
                value={draftUrl}
                onChange={(e) => {
                  setDraftUrl(e.target.value)
                  if (validationError) setValidationError(null)
                }}
                aria-invalid={Boolean(validationError)}
                aria-describedby={
                  validationError
                    ? 'session-meet-url-error'
                    : 'session-meet-url-help'
                }
                maxLength={500}
                disabled={isSaving}
              />
              <button
                type="submit"
                id="session-meet-url-save-btn"
                className="btn btn--subtle btn--sm"
                disabled={isSaving}
              >
                {isSaving ? 'Saving…' : 'Save link'}
              </button>
              <button
                type="button"
                className="btn-text"
                disabled={isSaving}
                onClick={() => {
                  setIsEditing(false)
                  setValidationError(null)
                }}
              >
                Cancel
              </button>
              {safeHref && (
                <button
                  type="button"
                  className="btn-text btn-text--danger"
                  disabled={isSaving}
                  onClick={() => void handleRemove()}
                >
                  Remove
                </button>
              )}
            </div>
            {validationError ? (
              <p
                id="session-meet-url-error"
                className="field__error"
                role="alert"
              >
                {validationError}
              </p>
            ) : (
              <p id="session-meet-url-help" className="field__helper">
                Must start with <code>https://meet.google.com/</code>. Opens in
                a new tab for participants.
              </p>
            )}
          </div>
        </form>
      )}
    </section>
  )
}
