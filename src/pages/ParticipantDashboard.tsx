import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  IconChatBubble,
  IconChevronDown,
  IconClipboard,
  IconClock,
  IconCodeBadge,
  IconRefresh,
  IconShield,
} from '../components/Icons'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import type {
  HelpRequestRow,
  PermissionGrantRow,
  ProfileRow,
  PublicSession,
  TaskProgressRow,
  TaskProgressStatus,
  TaskRow,
} from '../lib/database.types'
import {
  formatClockTime,
  formatCountdown,
  formatRelativeAge,
  formatShortDateTime,
  shortId,
} from '../lib/format'
import {
  listSessionHelpRequests,
  requestHelp,
  resolveHelpRequest,
} from '../lib/help'
import {
  decidePermission,
  isPermissionGrantCurrentlyActive,
  listSessionPermissionGrants,
  revokePermission,
} from '../lib/permissions'
import { errorResult, okResult, type DataResult } from '../lib/postgrest'
import { joinSession, listProfilesByIds, sendHeartbeat } from '../lib/sessions'
import {
  listSessionTasks,
  listTaskProgress,
  upsertOwnTaskProgress,
} from '../lib/tasks'
import { useNowTick, usePolling } from '../lib/usePolling'
import type { WorkspacePermissionState } from '../workspace/types'
import { WorkspaceBoundaryPanel } from '../workspace/WorkspaceBoundaryPanel'

interface ParticipantDashboardProps {
  currentUserId: string
  selectedSession: PublicSession | null
  onSelectSession: (sessionId: string) => void
  onSessionsChanged: () => Promise<void>
}

interface ParticipantSessionBundle {
  tasks: TaskRow[]
  progress: TaskProgressRow[]
  helpRequests: HelpRequestRow[]
  grants: PermissionGrantRow[]
  instructorProfile: ProfileRow | null
}

const PROGRESS_OPTIONS: readonly { value: TaskProgressStatus; label: string }[] =
  [
    { value: 'not_started', label: 'Not started' },
    { value: 'in_progress', label: 'In progress' },
    { value: 'done', label: 'Done' },
    { value: 'stuck', label: 'Stuck' },
  ]

function grantTone(status: PermissionGrantRow['status']): BadgeTone {
  switch (status) {
    case 'approved':
      return 'ready'
    case 'requested':
      return 'warning'
    case 'revoked':
    case 'denied':
      return 'danger'
    case 'expired':
      return 'neutral'
  }
}

function formatGrantScope(scope: string): string {
  return scope === 'read_only' ? 'Read-only' : scope
}

export function ParticipantDashboard({
  currentUserId,
  selectedSession,
  onSelectSession,
  onSessionsChanged,
}: ParticipantDashboardProps) {
  const [joinCode, setJoinCode] = useState('')
  const [joinCodeError, setJoinCodeError] = useState<string | null>(null)
  const [isJoining, setIsJoining] = useState(false)

  const [helpTaskBySession, setHelpTaskBySession] = useState<
    Record<string, string>
  >({})
  const [helpMessage, setHelpMessage] = useState('')
  const [helpMessageError, setHelpMessageError] = useState<string | null>(null)
  const [isSubmittingHelp, setIsSubmittingHelp] = useState(false)
  const [mobileHelpOpen, setMobileHelpOpen] = useState(false)

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  const [heartbeatState, setHeartbeatState] = useState<{
    sessionId: string
    lastSeenAt: string | null
    error: string | null
  } | null>(null)
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0)

  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const sessionId = selectedSession?.id ?? null
  const instructorId = selectedSession?.instructor_id ?? null
  const nowMs = useNowTick(Boolean(sessionId), 1000)
  const effectiveNowMs = nowMs + serverClockOffsetMs

  const rawHelpTaskId = sessionId ? (helpTaskBySession[sessionId] ?? '') : ''
  const lastHeartbeatAt =
    selectedSession?.status === 'active' &&
    heartbeatState?.sessionId === sessionId
      ? heartbeatState.lastSeenAt
      : null
  const heartbeatError =
    selectedSession?.status === 'active' &&
    heartbeatState?.sessionId === sessionId
      ? heartbeatState.error
      : null

  const pulseHeartbeat = useCallback(async (targetSessionId: string) => {
    const res = await sendHeartbeat(targetSessionId)
    if (res.ok) {
      const serverTs = Date.parse(res.data.lastSeenAt)
      if (Number.isFinite(serverTs)) {
        setServerClockOffsetMs(serverTs - Date.now())
      }
      setHeartbeatState({
        sessionId: targetSessionId,
        lastSeenAt: res.data.lastSeenAt,
        error: null,
      })
    } else {
      setHeartbeatState({
        sessionId: targetSessionId,
        lastSeenAt: null,
        error: res.error,
      })
    }
  }, [])

  const fetchParticipantBundle = useCallback(async (): Promise<
    DataResult<ParticipantSessionBundle>
  > => {
    if (!sessionId) {
      return errorResult(new Error('No session selected.'), 'NO_SESSION')
    }

    const [tasksRes, helpRes, grantsRes, profilesRes] = await Promise.all([
      listSessionTasks(sessionId),
      listSessionHelpRequests(sessionId),
      listSessionPermissionGrants(sessionId),
      instructorId
        ? listProfilesByIds([instructorId])
        : Promise.resolve(okResult([])),
    ])

    const firstFailure = [tasksRes, helpRes, grantsRes].find((r) => !r.ok)
    if (firstFailure && !firstFailure.ok) {
      return firstFailure
    }

    const tasks = tasksRes.ok ? tasksRes.data : []
    const progressRes = await listTaskProgress(tasks.map((t) => t.id))
    if (!progressRes.ok) {
      return progressRes
    }

    return okResult({
      tasks,
      progress: progressRes.data,
      helpRequests: helpRes.ok ? helpRes.data : [],
      grants: grantsRes.ok ? grantsRes.data : [],
      instructorProfile:
        profilesRes.ok && profilesRes.data.length > 0
          ? profilesRes.data[0]
          : null,
    })
  }, [instructorId, sessionId])

  const poll = usePolling<ParticipantSessionBundle>(fetchParticipantBundle, {
    enabled: Boolean(sessionId),
    intervalMs: 4000,
    resetKey: sessionId,
  })

  // Periodic presence heartbeat while participating in an active session,
  // plus immediate refresh when the tab returns to focus/visibility.
  useEffect(() => {
    if (!sessionId || selectedSession?.status !== 'active') {
      return
    }

    let cancelled = false
    const beat = async () => {
      if (cancelled) return
      await pulseHeartbeat(sessionId)
    }

    const kickoff = window.setTimeout(() => {
      void beat()
    }, 0)

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void beat()
      }
    }, 15_000)

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void beat()
      }
    }

    document.addEventListener('visibilitychange', onFocusOrVisible)
    window.addEventListener('focus', onFocusOrVisible)

    return () => {
      cancelled = true
      window.clearTimeout(kickoff)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
      window.removeEventListener('focus', onFocusOrVisible)
    }
  }, [pulseHeartbeat, selectedSession?.status, sessionId])

  const tasks = useMemo(() => poll.data?.tasks ?? [], [poll.data?.tasks])
  const progressRows = useMemo(
    () => poll.data?.progress ?? [],
    [poll.data?.progress],
  )
  const helpRequests = useMemo(
    () => poll.data?.helpRequests ?? [],
    [poll.data?.helpRequests],
  )
  const grants = useMemo(() => poll.data?.grants ?? [], [poll.data?.grants])
  const instructorDisplayName =
    poll.data?.instructorProfile?.display_name?.trim() || 'Your instructor'

  const helpTaskId = useMemo(
    () => (tasks.some((t) => t.id === rawHelpTaskId) ? rawHelpTaskId : ''),
    [rawHelpTaskId, tasks],
  )

  const ownProgressByTaskId = useMemo(() => {
    const map: Record<string, TaskProgressRow> = {}
    for (const row of progressRows) {
      if (row.user_id === currentUserId) {
        map[row.task_id] = row
      }
    }
    return map
  }, [currentUserId, progressRows])

  const completedTasksCount = useMemo(
    () =>
      tasks.filter((t) => ownProgressByTaskId[t.id]?.status === 'done').length,
    [ownProgressByTaskId, tasks],
  )

  const taskTitleById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const t of tasks) {
      map[t.id] = t.title
    }
    return map
  }, [tasks])

  const pendingGrants = useMemo(
    () =>
      grants.filter(
        (g) => g.participant_id === currentUserId && g.status === 'requested',
      ),
    [currentUserId, grants],
  )

  const activeApprovedGrants = useMemo(
    () =>
      grants.filter(
        (g) =>
          g.participant_id === currentUserId &&
          isPermissionGrantCurrentlyActive(g, effectiveNowMs),
      ),
    [currentUserId, effectiveNowMs, grants],
  )

  const boundaryPermissionState: WorkspacePermissionState = useMemo(() => {
    if (activeApprovedGrants.length > 0) return 'approved'
    if (pendingGrants.length > 0) return 'requested'
    const latest = grants.find((g) => g.participant_id === currentUserId)
    return latest ? latest.status : 'none'
  }, [activeApprovedGrants.length, currentUserId, grants, pendingGrants.length])

  const handleJoinSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setActionError(null)
    setActionSuccess(null)
    setJoinCodeError(null)

    const trimmed = joinCode.trim()
    if (!trimmed) {
      setJoinCodeError('Enter the workshop join code shared by your instructor.')
      return
    }

    setIsJoining(true)
    const res = await joinSession(trimmed)
    setIsJoining(false)

    if (!res.ok) {
      setActionError(res.error)
      return
    }

    setJoinCode('')
    onSelectSession(res.data.session_id)
    setActionSuccess(`Joined "${res.data.title}".`)
    await onSessionsChanged()
  }

  const handleProgressUpdate = async (
    taskId: string,
    nextStatus: TaskProgressStatus,
    explicitNote?: string,
  ) => {
    setActionError(null)
    setActionSuccess(null)
    const existing = ownProgressByTaskId[taskId]
    const noteToSave =
      explicitNote !== undefined
        ? explicitNote
        : (noteDrafts[taskId] ?? existing?.note ?? '')

    setBusyKey(`progress-${taskId}`)
    const res = await upsertOwnTaskProgress({
      taskId,
      userId: currentUserId,
      status: nextStatus,
      note: noteToSave,
    })
    setBusyKey(null)

    if (!res.ok) {
      setActionError(res.error)
      return
    }

    setNoteDrafts((prev) => {
      const next = { ...prev }
      delete next[taskId]
      return next
    })
    if (sessionId && selectedSession?.status === 'active') {
      void pulseHeartbeat(sessionId)
    }
    await poll.refresh()
  }

  const handleRequestHelp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!sessionId) return
    setActionError(null)
    setActionSuccess(null)
    setHelpMessageError(null)

    const trimmed = helpMessage.trim()
    if (!trimmed) {
      setHelpMessageError(
        'Briefly describe where you are stuck so your instructor can help.',
      )
      return
    }

    setIsSubmittingHelp(true)
    const res = await requestHelp({
      sessionId,
      message: trimmed,
      taskId: helpTaskId || null,
    })
    setIsSubmittingHelp(false)

    if (!res.ok) {
      setActionError(res.error)
      return
    }

    setHelpMessage('')
    setActionSuccess('Help request sent to your instructor.')
    if (selectedSession?.status === 'active') {
      void pulseHeartbeat(sessionId)
    }
    await poll.refresh()
  }

  const handleResolveHelp = async (helpRequestId: string) => {
    setActionError(null)
    setActionSuccess(null)
    setBusyKey(`resolve-${helpRequestId}`)
    const res = await resolveHelpRequest(helpRequestId)
    setBusyKey(null)
    if (!res.ok) {
      setActionError(res.error)
      return
    }
    if (sessionId && selectedSession?.status === 'active') {
      void pulseHeartbeat(sessionId)
    }
    await poll.refresh()
  }

  const handleDecidePermission = async (
    grantId: string,
    decision: 'approve' | 'deny',
  ) => {
    setActionError(null)
    setActionSuccess(null)
    setBusyKey(`decide-${grantId}`)
    const res = await decidePermission({ grantId, decision })
    setBusyKey(null)
    if (!res.ok) {
      setActionError(res.error)
      return
    }
    setActionSuccess(
      decision === 'approve'
        ? 'Approved read-only access for 15 minutes. You can revoke it anytime.'
        : 'Declined the permission request.',
    )
    if (sessionId && selectedSession?.status === 'active') {
      void pulseHeartbeat(sessionId)
    }
    await poll.refresh()
  }

  const handleRevokePermission = async (grantId: string) => {
    setActionError(null)
    setActionSuccess(null)
    setBusyKey(`revoke-${grantId}`)
    const res = await revokePermission(grantId)
    setBusyKey(null)
    if (!res.ok) {
      setActionError(res.error)
      return
    }
    setActionSuccess('Access revoked immediately and recorded in session log.')
    if (sessionId && selectedSession?.status === 'active') {
      void pulseHeartbeat(sessionId)
    }
    await poll.refresh()
  }

  const hasPendingGrant = pendingGrants.length > 0

  const renderJoinForm = (primaryCta: boolean) => (
    <form
      className="stack stack--sm"
      onSubmit={handleJoinSession}
      noValidate
      id="participant-join-form"
    >
      <div className="field">
        <label htmlFor="participant-join-code">Join code</label>
        <div className="inline-form">
          <input
            id="participant-join-code"
            type="text"
            className={
              joinCodeError
                ? 'input input--mono input--error'
                : 'input input--mono'
            }
            placeholder="K7M4-Q9PX"
            value={joinCode}
            onChange={(e) => {
              setJoinCode(e.target.value.toUpperCase())
              if (joinCodeError) setJoinCodeError(null)
            }}
            aria-invalid={Boolean(joinCodeError)}
            aria-describedby={
              joinCodeError
                ? 'participant-join-error'
                : 'participant-join-help'
            }
            maxLength={32}
            disabled={isJoining}
            autoComplete="off"
          />
          <button
            type="submit"
            id="participant-join-submit"
            className={
              primaryCta
                ? 'btn btn--primary btn--sm'
                : 'btn btn--subtle btn--sm'
            }
            disabled={isJoining}
          >
            {isJoining ? 'Joining…' : 'Join session'}
          </button>
        </div>
        {joinCodeError ? (
          <p id="participant-join-error" className="field__error" role="alert">
            {joinCodeError}
          </p>
        ) : (
          <p id="participant-join-help" className="field__helper">
            Codes are case-insensitive and valid while the workshop is live.
          </p>
        )}
      </div>
    </form>
  )

  return (
    <div className="stack stack--lg" id="participant-dashboard">
      <div className="console-header">
        <div className="console-header__copy">
          <h1 className="console-header__title">
            {selectedSession ? selectedSession.title : 'Join a live session'}
          </h1>
          <p className="console-header__desc">
            {selectedSession?.description
              ? selectedSession.description
              : 'Enter your workshop join code to follow tasks, share progress, and ask for help.'}
          </p>
        </div>

        {selectedSession && (
          <div className="console-header__actions">
            <StatusBadge
              tone={
                heartbeatError
                  ? 'danger'
                  : lastHeartbeatAt
                    ? 'ready'
                    : 'neutral'
              }
              dot
            >
              {heartbeatError
                ? 'Presence offline'
                : lastHeartbeatAt
                  ? `Active ${formatRelativeAge(lastHeartbeatAt, effectiveNowMs)}`
                  : 'Connecting…'}
            </StatusBadge>
            <button
              type="button"
              id="participant-refresh-btn"
              className="btn-text"
              onClick={() => void poll.refresh()}
              disabled={poll.isLoading || poll.isRefreshing}
            >
              <IconRefresh size={14} />
              {poll.isRefreshing ? 'Syncing…' : 'Refresh'}
            </button>
          </div>
        )}
      </div>

      {actionError && (
        <div className="callout callout--error" role="alert">
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div className="callout callout--success" role="status">
          {actionSuccess}
        </div>
      )}

      {/* Calm permission banners when instructor requests or holds active access */}
      {pendingGrants.map((grant, index) => (
        <section
          key={grant.id}
          className="panel panel--attention"
          role="alert"
          aria-labelledby={`pending-grant-${grant.id}`}
        >
          <div className="panel__header">
            <div className="consent-card__head">
              <span className="consent-icon-wrap" aria-hidden="true">
                <IconShield size={18} />
              </span>
              <div>
                <p className="eyebrow">Permission requested</p>
                <h2 id={`pending-grant-${grant.id}`} className="panel__title">
                  {instructorDisplayName} asked for read-only access
                </h2>
              </div>
            </div>
            <StatusBadge tone="warning">Read-only · 15 min</StatusBadge>
          </div>
          <p className="panel__description">
            Approving lets {instructorDisplayName} view your task statuses,
            notes, and help messages for 15 minutes. No screen or terminal
            access exists, and you can revoke access anytime.
          </p>
          <div className="cell-actions">
            <button
              type="button"
              id={`approve-grant-${grant.id}`}
              className={
                index === 0
                  ? 'btn btn--primary btn--sm'
                  : 'btn btn--subtle btn--sm'
              }
              disabled={busyKey === `decide-${grant.id}`}
              onClick={() => void handleDecidePermission(grant.id, 'approve')}
            >
              {busyKey === `decide-${grant.id}`
                ? 'Approving…'
                : 'Approve for 15 min'}
            </button>
            <button
              type="button"
              id={`deny-grant-${grant.id}`}
              className="btn-text btn-text--danger"
              disabled={busyKey === `decide-${grant.id}`}
              onClick={() => void handleDecidePermission(grant.id, 'deny')}
            >
              Decline
            </button>
          </div>
        </section>
      ))}

      {activeApprovedGrants.map((grant) => (
        <section
          key={grant.id}
          className="permission-banner"
          role="status"
          aria-labelledby={`active-grant-${grant.id}`}
        >
          <div className="permission-banner__main">
            <span className="consent-icon-wrap" aria-hidden="true">
              <IconShield size={18} />
            </span>
            <div className="permission-banner__copy">
              <h2
                id={`active-grant-${grant.id}`}
                className="permission-banner__title"
              >
                {instructorDisplayName} has read-only access
              </h2>
              <p className="permission-banner__meta">
                Task statuses &amp; notes only · Approved{' '}
                <span className="mono-text">
                  {formatClockTime(grant.decided_at)}
                </span>{' '}
                · Expires{' '}
                <span className="mono-text">
                  {formatClockTime(grant.expires_at)}
                </span>
              </p>
            </div>
          </div>
          <div className="permission-banner__right">
            <span className="countdown-pill mono-text">
              <IconClock size={14} />
              {formatCountdown(grant.expires_at, effectiveNowMs)} left
            </span>
            <button
              type="button"
              id={`revoke-grant-${grant.id}`}
              className="btn-text btn-text--danger"
              disabled={busyKey === `revoke-${grant.id}`}
              onClick={() => void handleRevokePermission(grant.id)}
            >
              {busyKey === `revoke-${grant.id}` ? 'Revoking…' : 'Revoke access'}
            </button>
          </div>
        </section>
      ))}

      {/* Prominent join card when not in a session; compact collapsible disclosure once joined */}
      {!selectedSession ? (
        <section className="panel" aria-labelledby="participant-join-heading">
          <div className="panel__header">
            <div>
              <h2 id="participant-join-heading" className="panel__title">
                Enter your join code
              </h2>
              <p className="panel__subtitle">
                Ask your instructor for the active session code to begin.
              </p>
            </div>
          </div>
          {renderJoinForm(!hasPendingGrant)}
        </section>
      ) : (
        <details className="disclosure-card">
          <summary className="disclosure-card__summary">
            <div className="disclosure-card__left">
              <span className="disclosure-card__title">
                Join another session
              </span>
              <span className="disclosure-card__meta">
                Enter a new workshop join code
              </span>
            </div>
            <IconChevronDown size={16} className="disclosure-card__chevron" />
          </summary>
          <div className="disclosure-card__body">{renderJoinForm(false)}</div>
        </details>
      )}

      {selectedSession && poll.error && !poll.notConnected && (
        <div className="callout callout--error" role="alert">
          <div className="callout__row">
            <span>
              <strong>Could not load workshop workspace:</strong> {poll.error}
            </span>
            <button
              type="button"
              className="btn-text"
              onClick={() => void poll.refresh()}
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {!selectedSession ? (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <IconCodeBadge size={22} />
          </span>
          <p className="empty-state__title">No session joined yet</p>
          <p className="empty-state__desc">
            Enter a join code above to load your tasks, track progress, and
            request help whenever you need it.
          </p>
        </div>
      ) : poll.isLoading && !poll.data ? (
        <div className="panel" role="status" aria-label="Loading tasks">
          <div className="skeleton-stack">
            <div className="skeleton-line skeleton-line--sm" />
            <div className="skeleton-row" />
            <div className="skeleton-row" />
            <div className="skeleton-row" />
          </div>
        </div>
      ) : (
        <>
          <div className="dashboard-grid dashboard-grid--asymmetric">
            <section
              className="panel"
              aria-labelledby="participant-tasks-heading"
            >
              <div className="panel__header">
                <div>
                  <h2 id="participant-tasks-heading" className="panel__title">
                    Workshop tasks ({completedTasksCount}/{tasks.length} done)
                  </h2>
                  <p className="panel__subtitle">
                    Ends{' '}
                    <span className="mono-text">
                      {formatShortDateTime(selectedSession.expires_at)}
                    </span>{' '}
                    · syncs every 4s
                  </p>
                </div>
                {tasks.length > 0 && (
                  <div className="participant-progress-pill">
                    <div
                      className="progress-bar progress-bar--sm"
                      aria-hidden="true"
                    >
                      <div
                        className="progress-bar__fill"
                        style={{
                          width: `${Math.round((completedTasksCount / tasks.length) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="progress-fraction tabular">
                      {Math.round((completedTasksCount / tasks.length) * 100)}%
                    </span>
                  </div>
                )}
              </div>

              {tasks.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-state__icon" aria-hidden="true">
                    <IconClipboard size={20} />
                  </span>
                  <p className="empty-state__title">No tasks published yet</p>
                  <p className="empty-state__desc">
                    Your instructor has not added steps yet. New tasks appear
                    automatically.
                  </p>
                </div>
              ) : (
                <div className="stack">
                  {tasks.map((task, idx) => {
                    const row = ownProgressByTaskId[task.id]
                    const currentStatus: TaskProgressStatus =
                      row?.status ?? 'not_started'
                    const currentNote =
                      noteDrafts[task.id] !== undefined
                        ? noteDrafts[task.id]
                        : (row?.note ?? '')
                    const noteDirty =
                      noteDrafts[task.id] !== undefined &&
                      noteDrafts[task.id] !== (row?.note ?? '')
                    const isSaving = busyKey === `progress-${task.id}`

                    return (
                      <article
                        key={task.id}
                        className={
                          currentStatus === 'stuck'
                            ? 'row-item row-item--attention'
                            : 'row-item'
                        }
                      >
                        <div className="row-item__top">
                          <div className="snapshot-item__title-wrap">
                            <span className="step-num-inline tabular">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <h3 className="row-item__title">{task.title}</h3>
                          </div>
                          {row && (
                            <span className="timestamp-text mono-text">
                              Saved {formatClockTime(row.updated_at)}
                            </span>
                          )}
                        </div>

                        {task.instructions && (
                          <p className="row-item__body">{task.instructions}</p>
                        )}

                        <div
                          className="status-selector"
                          role="group"
                          aria-label={`Progress status for ${task.title}`}
                        >
                          {PROGRESS_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={isSaving}
                              className={
                                currentStatus === opt.value
                                  ? `status-option status-option--active-${opt.value}`
                                  : 'status-option'
                              }
                              onClick={() =>
                                void handleProgressUpdate(task.id, opt.value)
                              }
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div className="note-row">
                          <label
                            htmlFor={`task-note-${task.id}`}
                            className="sr-only"
                          >
                            Progress note for {task.title}
                          </label>
                          <input
                            id={`task-note-${task.id}`}
                            type="text"
                            className="input"
                            placeholder="Add a note or error output for your instructor"
                            value={currentNote}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [task.id]: e.target.value,
                              }))
                            }
                            maxLength={2000}
                            disabled={isSaving}
                          />
                          <button
                            type="button"
                            className="btn btn--subtle btn--sm note-row__save"
                            disabled={isSaving || !noteDirty}
                            onClick={() =>
                              void handleProgressUpdate(
                                task.id,
                                currentStatus,
                                currentNote,
                              )
                            }
                          >
                            {isSaving ? 'Saving…' : 'Save note'}
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

            <section
              id="participant-help-section"
              className={
                mobileHelpOpen
                  ? 'panel panel--collapsible-mobile panel--mobile-open'
                  : 'panel panel--collapsible-mobile'
              }
              aria-labelledby="participant-help-heading"
            >
              <div className="panel__header panel__header--nowrap">
                <div className="panel__header-copy">
                  <h2 id="participant-help-heading" className="panel__title">
                    Ask for help
                  </h2>
                  <p className="panel__subtitle">
                    Queue a quiet request without interrupting the room.
                  </p>
                </div>
                <button
                  type="button"
                  className="mobile-collapse-toggle"
                  aria-expanded={mobileHelpOpen}
                  onClick={() => setMobileHelpOpen((prev) => !prev)}
                >
                  <span>{mobileHelpOpen ? 'Hide' : 'Open'}</span>
                  <IconChevronDown
                    size={15}
                    className={mobileHelpOpen ? 'chev chev--open' : 'chev'}
                  />
                </button>
              </div>

              <div className="panel__collapsible-body">
                <form
                  className="stack"
                  onSubmit={handleRequestHelp}
                  noValidate
                  id="participant-help-form"
                >
                  <div className="field">
                    <label htmlFor="help-task-select">
                      <span>Related step</span>
                      <span className="field__optional">Optional</span>
                    </label>
                    <select
                      id="help-task-select"
                      className="select"
                      value={helpTaskId}
                      onChange={(e) => {
                        if (!sessionId) return
                        const value = e.target.value
                        setHelpTaskBySession((prev) => ({
                          ...prev,
                          [sessionId]: value,
                        }))
                      }}
                      disabled={isSubmittingHelp}
                    >
                      <option value="">General workshop question</option>
                      {tasks.map((t, idx) => (
                        <option key={t.id} value={t.id}>
                          Step {idx + 1}: {t.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="help-message-input">
                      What is blocking you?
                    </label>
                    <textarea
                      id="help-message-input"
                      className={
                        helpMessageError
                          ? 'textarea input--error'
                          : 'textarea'
                      }
                      placeholder="Paste the error message or explain where you got stuck…"
                      value={helpMessage}
                      onChange={(e) => {
                        setHelpMessage(e.target.value)
                        if (helpMessageError) setHelpMessageError(null)
                      }}
                      aria-invalid={Boolean(helpMessageError)}
                      aria-describedby={
                        helpMessageError ? 'help-message-error' : undefined
                      }
                      maxLength={2000}
                      disabled={isSubmittingHelp}
                      required
                    />
                    {helpMessageError && (
                      <p
                        id="help-message-error"
                        className="field__error"
                        role="alert"
                      >
                        {helpMessageError}
                      </p>
                    )}
                  </div>

                  <div>
                    <button
                      type="submit"
                      id="participant-request-help-btn"
                      className={
                        !hasPendingGrant
                          ? 'btn btn--primary btn--sm'
                          : 'btn btn--subtle btn--sm'
                      }
                      disabled={
                        isSubmittingHelp || selectedSession.status !== 'active'
                      }
                    >
                      {isSubmittingHelp ? 'Sending…' : 'Send help request'}
                    </button>
                  </div>
                </form>

                <div className="stack stack--sm">
                  <h3 className="subpanel-heading">
                    Your requests ({helpRequests.length})
                  </h3>
                  {helpRequests.length === 0 ? (
                    <p className="muted-copy">
                      No help requests sent in this session.
                    </p>
                  ) : (
                    helpRequests.map((hr) => (
                      <div
                        key={hr.id}
                        className={
                          hr.status === 'open'
                            ? 'row-item row-item--attention'
                            : 'row-item'
                        }
                      >
                        <div className="row-item__top">
                          <StatusBadge
                            tone={
                              hr.status === 'resolved'
                                ? 'ready'
                                : hr.status === 'claimed'
                                  ? 'info'
                                  : 'warning'
                            }
                            dot={hr.status === 'resolved'}
                          >
                            {hr.status}
                          </StatusBadge>
                          <span className="timestamp-text mono-text">
                            {formatClockTime(hr.created_at)}
                          </span>
                        </div>
                        {hr.task_id && (
                          <span className="muted-copy">
                            Step:{' '}
                            {taskTitleById[hr.task_id] ?? shortId(hr.task_id)}
                          </span>
                        )}
                        <p className="row-item__body">{hr.message}</p>
                        {hr.status !== 'resolved' && (
                          <div>
                            <button
                              type="button"
                              className="btn-text"
                              disabled={busyKey === `resolve-${hr.id}`}
                              onClick={() => void handleResolveHelp(hr.id)}
                            >
                              {busyKey === `resolve-${hr.id}`
                                ? 'Resolving…'
                                : 'Mark resolved'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          </div>

          <section
            className="panel"
            aria-labelledby="participant-permissions-heading"
          >
            <div className="panel__header">
              <div>
                <h2
                  id="participant-permissions-heading"
                  className="panel__title"
                >
                  Permission history ({grants.length})
                </h2>
                <p className="panel__subtitle">
                  Every request, approval, and revocation in this session is
                  logged automatically.
                </p>
              </div>
            </div>

            {grants.length === 0 ? (
              <div className="empty-state">
                <span className="empty-state__icon" aria-hidden="true">
                  <IconShield size={20} />
                </span>
                <p className="empty-state__title">No permission requests yet</p>
                <p className="empty-state__desc">
                  If your instructor requests read-only access to help, you can
                  approve or decline it here.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table responsive-table">
                  <thead>
                    <tr>
                      <th>Requested</th>
                      <th>Scope</th>
                      <th>Status</th>
                      <th>Time / Countdown</th>
                      <th>Control</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grants.map((grant) => {
                      const active = isPermissionGrantCurrentlyActive(
                        grant,
                        effectiveNowMs,
                      )
                      const displayStatus =
                        grant.status === 'approved' && !active
                          ? 'expired'
                          : grant.status

                      return (
                        <tr key={grant.id}>
                          <td
                            className="cell-mono tabular"
                            data-label="Requested"
                          >
                            {formatClockTime(grant.requested_at)}
                          </td>
                          <td data-label="Scope">
                            {formatGrantScope(grant.scope)}
                          </td>
                          <td data-label="Status">
                            <StatusBadge
                              tone={grantTone(displayStatus)}
                              dot={displayStatus === 'approved'}
                            >
                              {displayStatus}
                            </StatusBadge>
                          </td>
                          <td
                            className="cell-mono tabular"
                            data-label="Countdown"
                          >
                            {active ? (
                              <span className="countdown-pill countdown-pill--compact mono-text">
                                <IconClock size={13} />
                                {formatCountdown(
                                  grant.expires_at,
                                  effectiveNowMs,
                                )}
                              </span>
                            ) : grant.decided_at ? (
                              formatClockTime(grant.decided_at)
                            ) : (
                              'Pending'
                            )}
                          </td>
                          <td data-label="Control">
                            {grant.status === 'requested' ? (
                              <div className="cell-actions">
                                <button
                                  type="button"
                                  className="btn-text btn-text--amber"
                                  disabled={busyKey === `decide-${grant.id}`}
                                  onClick={() =>
                                    void handleDecidePermission(
                                      grant.id,
                                      'approve',
                                    )
                                  }
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="btn-text btn-text--danger"
                                  disabled={busyKey === `decide-${grant.id}`}
                                  onClick={() =>
                                    void handleDecidePermission(
                                      grant.id,
                                      'deny',
                                    )
                                  }
                                >
                                  Decline
                                </button>
                              </div>
                            ) : active ? (
                              <button
                                type="button"
                                className="btn-text btn-text--danger"
                                disabled={busyKey === `revoke-${grant.id}`}
                                onClick={() =>
                                  void handleRevokePermission(grant.id)
                                }
                              >
                                Revoke
                              </button>
                            ) : (
                              <span className="muted-dash">—</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <WorkspaceBoundaryPanel
        role="participant"
        permissionState={boundaryPermissionState}
      />

      <div className="mobile-sticky-bar">
        <button
          type="button"
          className="btn btn--primary btn--lg"
          onClick={() => {
            if (selectedSession) {
              setMobileHelpOpen(true)
              window.requestAnimationFrame(() => {
                const el = document.getElementById('help-message-input')
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                el?.focus()
              })
            } else {
              const el = document.getElementById('participant-join-code')
              el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              el?.focus()
            }
          }}
        >
          {selectedSession ? (
            <>
              <IconChatBubble size={16} />
              Ask for help
            </>
          ) : (
            <>
              <IconCodeBadge size={17} />
              Enter join code
            </>
          )}
        </button>
      </div>
    </div>
  )
}
