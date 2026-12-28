import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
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

export function ParticipantDashboard({
  currentUserId,
  selectedSession,
  onSelectSession,
  onSessionsChanged,
}: ParticipantDashboardProps) {
  const [joinCode, setJoinCode] = useState('')
  const [isJoining, setIsJoining] = useState(false)

  const [helpTaskBySession, setHelpTaskBySession] = useState<
    Record<string, string>
  >({})
  const [helpMessage, setHelpMessage] = useState('')
  const [isSubmittingHelp, setIsSubmittingHelp] = useState(false)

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
      instructorId ? listProfilesByIds([instructorId]) : Promise.resolve(okResult([])),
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

    const trimmed = joinCode.trim()
    if (!trimmed) {
      setActionError('Enter the session join code shared by your instructor.')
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
    setActionSuccess(`Joined session "${res.data.title}" as ${res.data.role}.`)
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

    const trimmed = helpMessage.trim()
    if (!trimmed) {
      setActionError('Describe what is blocking you before requesting help.')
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
    setActionSuccess('Help request queued for the instructor.')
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
        : 'Denied the instructor permission request.',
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
    setActionSuccess(
      'Permission grant revoked immediately and recorded in the session audit log.',
    )
    if (sessionId && selectedSession?.status === 'active') {
      void pulseHeartbeat(sessionId)
    }
    await poll.refresh()
  }

  return (
    <div className="stack" id="participant-dashboard">
      <div className="console-header">
        <div>
          <p className="mono-label mono-label--accent">Participant workspace</p>
          <h1 className="console-header__title">
            {selectedSession ? selectedSession.title : 'Join a Live Session'}
          </h1>
          <p className="console-header__desc">
            {selectedSession?.description
              ? selectedSession.description
              : 'Enter an instructor join code to attach to a workshop, track your task progress, request help when stuck, and control read-only access.'}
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
                ? 'Heartbeat failed'
                : lastHeartbeatAt
                  ? `Presence ${formatRelativeAge(lastHeartbeatAt, effectiveNowMs)}`
                  : 'Presence pending'}
            </StatusBadge>
            <button
              type="button"
              id="participant-refresh-btn"
              className="btn btn--secondary btn--sm"
              onClick={() => void poll.refresh()}
              disabled={poll.isLoading || poll.isRefreshing}
            >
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

      <section className="panel" aria-labelledby="participant-join-heading">
        <div className="panel__header">
          <div>
            <p className="mono-label">RPC · public.join_session</p>
            <h2 id="participant-join-heading" className="panel__title">
              Join a session by code
            </h2>
          </div>
          <StatusBadge tone="neutral">Case-insensitive · SHA-256</StatusBadge>
        </div>

        <form
          className="inline-form"
          onSubmit={handleJoinSession}
          id="participant-join-form"
        >
          <label htmlFor="participant-join-code" className="sr-only">
            Session join code
          </label>
          <input
            id="participant-join-code"
            type="text"
            className="input input--mono"
            placeholder="K7M4-Q9PX"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            maxLength={32}
            disabled={isJoining}
            autoComplete="off"
          />
          <button
            type="submit"
            id="participant-join-submit"
            className="btn btn--primary btn--sm"
            disabled={isJoining}
          >
            {isJoining ? 'Joining…' : 'Join session'}
          </button>
        </form>
      </section>

      {selectedSession && poll.error && !poll.notConnected && (
        <div className="callout callout--error" role="alert">
          <div className="callout__row">
            <span>
              <strong>Failed to load session workspace:</strong> {poll.error}
            </span>
            <button
              type="button"
              className="btn btn--secondary btn--xs"
              onClick={() => void poll.refresh()}
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* High-priority consent banners when instructor requests or holds active access */}
      {pendingGrants.map((grant) => (
        <section
          key={grant.id}
          className="panel panel--warning"
          role="alert"
          aria-labelledby={`pending-grant-${grant.id}`}
        >
          <div className="panel__header">
            <div>
              <p className="mono-label">Consent decision required</p>
              <h2 id={`pending-grant-${grant.id}`} className="panel__title">
                {instructorDisplayName} requested read-only workspace access
              </h2>
            </div>
            <StatusBadge tone="warning">scope: {grant.scope}</StatusBadge>
          </div>
          <p className="panel__description">
            Approving lets {instructorDisplayName} inspect your task statuses,
            personal notes, and help context in read-only mode for{' '}
            <strong>15 minutes</strong>. No remote desktop or terminal access
            exists, and you can revoke access immediately at any time.
          </p>
          <div className="cell-actions">
            <button
              type="button"
              id={`approve-grant-${grant.id}`}
              className="btn btn--accent btn--sm"
              disabled={busyKey === `decide-${grant.id}`}
              onClick={() => void handleDecidePermission(grant.id, 'approve')}
            >
              {busyKey === `decide-${grant.id}`
                ? 'Approving…'
                : 'Approve (15 min)'}
            </button>
            <button
              type="button"
              id={`deny-grant-${grant.id}`}
              className="btn btn--danger btn--sm"
              disabled={busyKey === `decide-${grant.id}`}
              onClick={() => void handleDecidePermission(grant.id, 'deny')}
            >
              Deny request
            </button>
          </div>
        </section>
      ))}

      {activeApprovedGrants.map((grant) => (
        <section
          key={grant.id}
          className="panel panel--accent"
          role="status"
          aria-labelledby={`active-grant-${grant.id}`}
        >
          <div className="panel__header">
            <div>
              <p className="mono-label mono-label--accent">
                Active read-only grant
              </p>
              <h2 id={`active-grant-${grant.id}`} className="panel__title">
                {instructorDisplayName} can view your task progress &amp; notes
              </h2>
            </div>
            <span className="countdown-pill">
              {formatCountdown(grant.expires_at, effectiveNowMs)} remaining
            </span>
          </div>
          <div className="callout__row">
            <p className="panel__description">
              Approved at {formatClockTime(grant.decided_at)} · expires at{' '}
              {formatClockTime(grant.expires_at)}. Revoking takes effect
              immediately and appends an audit entry.
            </p>
            <button
              type="button"
              id={`revoke-grant-${grant.id}`}
              className="btn btn--danger btn--sm"
              disabled={busyKey === `revoke-${grant.id}`}
              onClick={() => void handleRevokePermission(grant.id)}
            >
              {busyKey === `revoke-${grant.id}`
                ? 'Revoking…'
                : 'Revoke access now'}
            </button>
          </div>
        </section>
      ))}

      {!selectedSession ? (
        <div className="empty-state">
          <p className="empty-state__title">No session joined yet</p>
          <p className="empty-state__desc">
            Enter a join code above to load your instructor&apos;s tasks,
            start sending presence heartbeats, and enable help/consent controls.
          </p>
        </div>
      ) : poll.isLoading && !poll.data ? (
        <div className="empty-state" role="status">
          <p className="empty-state__title">Loading session workspace…</p>
          <p className="empty-state__desc">
            Fetching assigned tasks, your progress, help requests, and
            permission grants from Amplify Gen 3 PostgREST.
          </p>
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
                  <p className="mono-label">Hands-on progress · 4s poll</p>
                  <h2 id="participant-tasks-heading" className="panel__title">
                    Assigned tasks ({tasks.length})
                  </h2>
                </div>
                <span className="row-item__meta">
                  Session expires {formatShortDateTime(selectedSession.expires_at)}
                </span>
              </div>

              {tasks.length === 0 ? (
                <div className="empty-state">
                  <p className="empty-state__title">
                    No tasks published yet
                  </p>
                  <p className="empty-state__desc">
                    Your instructor has not added tasks to this session yet.
                    This view polls every 4 seconds and will update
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
                      <article key={task.id} className="row-item">
                        <div className="row-item__top">
                          <div>
                            <span className="mono-label">
                              Task {String(idx + 1).padStart(2, '0')}
                            </span>
                            <h3 className="row-item__title">{task.title}</h3>
                          </div>
                          {row && (
                            <span className="row-item__meta tabular">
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

                        <div className="inline-form">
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
                            placeholder="Optional note or error output (visible to instructor if you grant read-only access)"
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
                            className="btn btn--secondary btn--sm"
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
              className="panel"
              aria-labelledby="participant-help-heading"
            >
              <div className="panel__header">
                <div>
                  <p className="mono-label">RPC · public.request_help</p>
                  <h2 id="participant-help-heading" className="panel__title">
                    Ask instructor for help
                  </h2>
                </div>
              </div>

              <form
                className="stack"
                onSubmit={handleRequestHelp}
                id="participant-help-form"
              >
                <div className="field">
                  <label htmlFor="help-task-select">
                    <span>Related task</span>
                    <span className="field__hint">optional</span>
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
                    <option value="">General session question</option>
                    {tasks.map((t, idx) => (
                      <option key={t.id} value={t.id}>
                        Task {idx + 1}: {t.title}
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
                    className="textarea"
                    placeholder="Paste the exact error code or step where you are stuck…"
                    value={helpMessage}
                    onChange={(e) => setHelpMessage(e.target.value)}
                    maxLength={2000}
                    disabled={isSubmittingHelp}
                    required
                  />
                </div>

                <button
                  type="submit"
                  id="participant-request-help-btn"
                  className="btn btn--primary btn--sm"
                  disabled={
                    isSubmittingHelp || selectedSession.status !== 'active'
                  }
                >
                  {isSubmittingHelp ? 'Sending…' : 'Submit help request'}
                </button>
              </form>

              <div className="stack">
                <span className="mono-label">
                  My help requests ({helpRequests.length})
                </span>
                {helpRequests.length === 0 ? (
                  <p className="row-item__meta">
                    No help requests submitted in this session.
                  </p>
                ) : (
                  helpRequests.map((hr) => (
                    <div key={hr.id} className="row-item">
                      <div className="row-item__top">
                        <StatusBadge
                          tone={
                            hr.status === 'resolved'
                              ? 'ready'
                              : hr.status === 'claimed'
                                ? 'info'
                                : 'warning'
                          }
                        >
                          {hr.status}
                        </StatusBadge>
                        <span className="row-item__meta tabular">
                          {formatClockTime(hr.created_at)}
                        </span>
                      </div>
                      {hr.task_id && (
                        <span className="row-item__meta">
                          Task:{' '}
                          {taskTitleById[hr.task_id] ?? shortId(hr.task_id)}
                        </span>
                      )}
                      <p className="row-item__body">{hr.message}</p>
                      {hr.status !== 'resolved' && (
                        <div>
                          <button
                            type="button"
                            className="btn btn--ghost btn--xs"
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
            </section>
          </div>

          <section
            className="panel"
            aria-labelledby="participant-permissions-heading"
          >
            <div className="panel__header">
              <div>
                <p className="mono-label">Consent ledger</p>
                <h2
                  id="participant-permissions-heading"
                  className="panel__title"
                >
                  Permission history ({grants.length})
                </h2>
              </div>
            </div>
            <p className="panel__description">
              Every approval, denial, and revocation writes an immutable audit
              record on the server (full session audit-log queries are scoped
              to the instructor under PostgreSQL RLS).
            </p>

            {grants.length === 0 ? (
              <div className="empty-state">
                <p className="empty-state__title">
                  No permission requests received
                </p>
                <p className="empty-state__desc">
                  If your instructor requests read-only access to help debug a
                  task, the request will appear here and at the top of your
                  workspace for approval.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Requested</th>
                      <th>Scope</th>
                      <th>Status</th>
                      <th>Countdown / Decided</th>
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
                          <td className="cell-mono tabular">
                            {formatClockTime(grant.requested_at)}
                          </td>
                          <td className="cell-mono">{grant.scope}</td>
                          <td>
                            <StatusBadge tone={grantTone(displayStatus)}>
                              {displayStatus}
                            </StatusBadge>
                          </td>
                          <td className="cell-mono tabular">
                            {active
                              ? `${formatCountdown(grant.expires_at, effectiveNowMs)} left`
                              : grant.decided_at
                                ? formatClockTime(grant.decided_at)
                                : 'Pending'}
                          </td>
                          <td>
                            {grant.status === 'requested' ? (
                              <div className="cell-actions">
                                <button
                                  type="button"
                                  className="btn btn--accent btn--xs"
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
                                  className="btn btn--danger btn--xs"
                                  disabled={busyKey === `decide-${grant.id}`}
                                  onClick={() =>
                                    void handleDecidePermission(
                                      grant.id,
                                      'deny',
                                    )
                                  }
                                >
                                  Deny
                                </button>
                              </div>
                            ) : active ? (
                              <button
                                type="button"
                                className="btn btn--danger btn--xs"
                                disabled={busyKey === `revoke-${grant.id}`}
                                onClick={() =>
                                  void handleRevokePermission(grant.id)
                                }
                              >
                                Revoke
                              </button>
                            ) : (
                              <span className="row-item__meta">—</span>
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
    </div>
  )
}
