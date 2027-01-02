import { lazy, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  IconCalendar,
  IconChatBubble,
  IconClipboard,
  IconClock,
  IconCodeBadge,
  IconRefresh,
  IconSessions,
  IconShield,
  IconTerminal,
} from '../components/Icons'
import { SessionMeetCard } from '../components/SessionMeetCard'
import { OdometerCount } from '../components/OdometerCount'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import {
  LazyChunkBoundary,
  PanelLoadingFallback,
} from '../components/SurfaceLoadingFallback'
import { TaskCompletionRing } from '../components/TaskCompletionRing'
import { getRowStaggerStyle } from '../lib/motion'
import type {
  AssistanceNoteRow,
  HelpQueuePositionRow,
  HelpRequestRow,
  PermissionGrantRow,
  PracticeTerminalLogRow,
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
  listHelpQueuePositions,
  listSessionAssistanceNotes,
  listSessionHelpRequests,
  requestHelp,
  resolveHelpRequest,
  sortHelpRequestsForQueue,
} from '../lib/help'
import {
  decidePermission,
  isPermissionGrantCurrentlyActive,
  listSessionPermissionGrants,
  revokePermission,
} from '../lib/permissions'
import { errorResult, okResult, type DataResult } from '../lib/postgrest'
import { listPracticeTerminalLogs } from '../lib/practiceTerminal'
import { joinSession, listProfilesByIds, sendHeartbeat } from '../lib/sessions'
import {
  listSessionTasks,
  listTaskProgress,
  upsertOwnTaskProgress,
} from '../lib/tasks'
import { useNowTick, usePolling } from '../lib/usePolling'
import {
  resolveTaskAutoCheckRule,
  type TaskAutoCheckRule,
} from '../workspace/practiceAutoCheck'
import type { WorkspacePermissionState } from '../workspace/types'
import type { AppNavSection, DashboardNavBadges } from './ProtectedAppShell'

const PracticeTerminalPanel = lazy(() =>
  import('../workspace/PracticeTerminalPanel').then((m) => ({
    default: m.PracticeTerminalPanel,
  })),
)
const WorkspaceBoundaryPanel = lazy(() =>
  import('../workspace/WorkspaceBoundaryPanel').then((m) => ({
    default: m.WorkspaceBoundaryPanel,
  })),
)

interface ParticipantDashboardProps {
  currentUserId: string
  currentUserName: string
  sessions: readonly PublicSession[]
  selectedSession: PublicSession | null
  activeSection: AppNavSection
  onSelectSection: (section: AppNavSection) => void
  onSelectSession: (sessionId: string) => void
  onSessionsChanged: () => Promise<void>
  onBadgeSummary: (badges: DashboardNavBadges) => void
}

interface ParticipantSessionBundle {
  tasks: TaskRow[]
  progress: TaskProgressRow[]
  helpRequests: HelpRequestRow[]
  queuePositions: HelpQueuePositionRow[]
  assistanceNotes: AssistanceNoteRow[]
  terminalLogs: PracticeTerminalLogRow[]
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

function getTimeGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function getFirstName(fullName: string): string {
  const trimmed = fullName.trim()
  if (!trimmed) return 'there'
  return trimmed.split(/\s+/)[0] ?? trimmed
}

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
  currentUserName,
  sessions,
  selectedSession,
  activeSection,
  onSelectSection,
  onSelectSession,
  onSessionsChanged,
  onBadgeSummary,
}: ParticipantDashboardProps) {
  const [joinCode, setJoinCode] = useState('')
  const [joinCodeError, setJoinCodeError] = useState<string | null>(null)
  const [isJoining, setIsJoining] = useState(false)

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [helpTaskBySession, setHelpTaskBySession] = useState<
    Record<string, string>
  >({})
  const [helpMessage, setHelpMessage] = useState('')
  const [helpMessageError, setHelpMessageError] = useState<string | null>(null)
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

    const [
      tasksRes,
      helpRes,
      grantsRes,
      profilesRes,
      queueRes,
      notesRes,
      terminalLogsRes,
    ] = await Promise.all([
      listSessionTasks(sessionId),
      listSessionHelpRequests(sessionId),
      listSessionPermissionGrants(sessionId),
      instructorId
        ? listProfilesByIds([instructorId])
        : Promise.resolve(okResult([])),
      listHelpQueuePositions(sessionId),
      listSessionAssistanceNotes(sessionId),
      listPracticeTerminalLogs(sessionId, {
        participantId: currentUserId,
        limit: 80,
      }),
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
      queuePositions: queueRes.ok ? queueRes.data : [],
      assistanceNotes: notesRes.ok ? notesRes.data : [],
      terminalLogs: terminalLogsRes.ok ? terminalLogsRes.data : [],
      grants: grantsRes.ok ? grantsRes.data : [],
      instructorProfile:
        profilesRes.ok && profilesRes.data.length > 0
          ? profilesRes.data[0]
          : null,
    })
  }, [currentUserId, instructorId, sessionId])

  const poll = usePolling<ParticipantSessionBundle>(fetchParticipantBundle, {
    enabled: Boolean(sessionId),
    intervalMs: 4000,
    resetKey: sessionId,
  })

  // Periodic presence heartbeat while participating in an active session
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
    () => sortHelpRequestsForQueue(poll.data?.helpRequests ?? []),
    [poll.data?.helpRequests],
  )
  const queuePositions = useMemo(
    () => poll.data?.queuePositions ?? [],
    [poll.data?.queuePositions],
  )
  const assistanceNotes = useMemo(
    () => poll.data?.assistanceNotes ?? [],
    [poll.data?.assistanceNotes],
  )
  const terminalLogs = useMemo(
    () => poll.data?.terminalLogs ?? [],
    [poll.data?.terminalLogs],
  )
  const grants = useMemo(() => poll.data?.grants ?? [], [poll.data?.grants])
  const instructorDisplayName =
    poll.data?.instructorProfile?.display_name?.trim() || 'Your instructor'

  const queuePositionByHelpId = useMemo(() => {
    const map: Record<string, HelpQueuePositionRow> = {}
    for (const slot of queuePositions) {
      if (slot.help_request_id) {
        map[slot.help_request_id] = slot
      }
    }
    return map
  }, [queuePositions])

  const myTopQueueSlot = useMemo(
    () => queuePositions.find((slot) => slot.is_mine) ?? null,
    [queuePositions],
  )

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

  const completedTaskIds = useMemo(() => {
    const set = new Set<string>()
    for (const task of tasks) {
      if (ownProgressByTaskId[task.id]?.status === 'done') {
        set.add(task.id)
      }
    }
    return set
  }, [ownProgressByTaskId, tasks])

  const completedTasksCount = completedTaskIds.size

  const openHelpCount = useMemo(
    () => helpRequests.filter((h) => h.status !== 'resolved').length,
    [helpRequests],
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

  useEffect(() => {
    onBadgeSummary({
      openHelpCount,
      pendingGrantsCount: pendingGrants.length + activeApprovedGrants.length,
      completedTasksCount,
      totalTasksCount: tasks.length,
    })
  }, [
    activeApprovedGrants.length,
    completedTasksCount,
    onBadgeSummary,
    openHelpCount,
    pendingGrants.length,
    tasks.length,
  ])

  const activeTask = useMemo(() => {
    if (selectedTaskId) {
      const match = tasks.find((t) => t.id === selectedTaskId)
      if (match) return match
    }
    return (
      tasks.find((t) => ownProgressByTaskId[t.id]?.status !== 'done') ??
      tasks[0] ??
      null
    )
  }, [ownProgressByTaskId, selectedTaskId, tasks])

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
    onSelectSection('tasks')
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

  const handleTaskAutoChecked = async (
    task: TaskRow,
    rule: TaskAutoCheckRule,
    command: string,
  ) => {
    const existingNote = ownProgressByTaskId[task.id]?.note?.trim() ?? ''
    const nextNote = existingNote
      ? existingNote
      : `Auto-checked via practice terminal: ${command} (${rule.label})`
    await handleProgressUpdate(task.id, 'done', nextNote)
    setActionSuccess(
      `Step "${task.title}" auto-checked as Done from the practice terminal.`,
    )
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

  const jumpToHelpForTask = (taskId: string) => {
    if (sessionId) {
      setHelpTaskBySession((prev) => ({
        ...prev,
        [sessionId]: taskId,
      }))
    }
    onSelectSection('help')
    window.requestAnimationFrame(() => {
      document.getElementById('help-message-input')?.focus()
    })
  }

  const hasPendingGrant = pendingGrants.length > 0
  const firstName = getFirstName(currentUserName)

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
              primaryCta ? 'btn btn--primary btn--sm' : 'btn btn--subtle btn--sm'
            }
            disabled={isJoining}
          >
            {isJoining ? 'Joining…' : 'Join Session'}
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

  const renderJoinedSessionsList = () => {
    if (sessions.length === 0) {
      return (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <IconCodeBadge size={20} />
          </span>
          <p className="empty-state__title">No sessions joined yet</p>
          <p className="empty-state__desc">
            Enter the join code from your instructor to open your workshop
            checklist.
          </p>
        </div>
      )
    }

    return (
      <div className="session-card-list" role="list">
        {sessions.map((session) => {
          const isSelected = selectedSession?.id === session.id
          return (
            <div
              key={session.id}
              role="listitem"
              className={
                isSelected
                  ? 'session-card session-card--active'
                  : 'session-card'
              }
            >
              <button
                type="button"
                className="session-card__select"
                onClick={() => {
                  onSelectSession(session.id)
                  onSelectSection('tasks')
                }}
              >
                <span className="session-card__icon" aria-hidden="true">
                  <IconCodeBadge size={18} />
                </span>
                <span className="session-card__info">
                  <span className="session-card__title">{session.title}</span>
                  <span className="session-card__sub">
                    {session.description?.trim() || 'Live technical workshop'}
                  </span>
                </span>
              </button>

              <div className="session-card__meta">
                <span className="session-card__date">
                  <IconCalendar size={14} />
                  <span className="mono-text">
                    {formatShortDateTime(session.expires_at)}
                  </span>
                </span>
                <StatusBadge
                  tone={session.status === 'active' ? 'live' : 'neutral'}
                >
                  {session.status === 'active' ? 'Live' : 'Ended'}
                </StatusBadge>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="stack stack--lg" id="participant-dashboard">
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

      {/* Always-visible permission request & active countdown banners */}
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
            notes, help messages, and simulated practice terminal log for 15
            minutes. No screen sharing or real remote shell control exists, and
            you can revoke access anytime.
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
                Task statuses, notes &amp; simulated practice log only · Approved{' '}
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
              className="btn btn--danger btn--sm"
              disabled={busyKey === `revoke-${grant.id}`}
              onClick={() => void handleRevokePermission(grant.id)}
            >
              {busyKey === `revoke-${grant.id}` ? 'Revoking…' : 'Revoke access'}
            </button>
          </div>
        </section>
      ))}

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

      {/* HOME SECTION */}
      {activeSection === 'home' && (
        <>
          <section className="greeting-banner" aria-labelledby="greeting-heading">
            <div className="greeting-banner__motif" aria-hidden="true" />
            <div className="greeting-banner__content">
              <h1 id="greeting-heading" className="greeting-banner__title">
                {getTimeGreeting()}, {firstName}.
              </h1>
              <p className="greeting-banner__subtitle">
                {selectedSession
                  ? `Active workshop: "${selectedSession.title}" · ${completedTasksCount} of ${tasks.length} tasks done.`
                  : 'Enter a workshop join code to follow tasks, take notes, and ask for help.'}
              </p>
              <div className="greeting-banner__actions">
                {selectedSession ? (
                  <button
                    type="button"
                    className={
                      hasPendingGrant ? 'btn btn--subtle' : 'btn btn--primary'
                    }
                    onClick={() => onSelectSection('tasks')}
                  >
                    Open Tasks ({completedTasksCount}/{tasks.length})
                  </button>
                ) : (
                  <button
                    type="button"
                    className={
                      hasPendingGrant ? 'btn btn--subtle' : 'btn btn--primary'
                    }
                    onClick={() => {
                      document.getElementById('participant-join-code')?.focus()
                    }}
                  >
                    Join a Session
                  </button>
                )}

                {selectedSession && (
                  <button
                    type="button"
                    className="btn btn--subtle"
                    onClick={() => onSelectSection('help')}
                  >
                    Request Help
                  </button>
                )}
              </div>
            </div>
          </section>

          {selectedSession && (
            <SessionMeetCard
              role="participant"
              sessionActive={selectedSession.status === 'active'}
              meetUrl={selectedSession.meet_url}
            />
          )}

          <div className="kpi-strip" aria-label="Participant summary">
            <button
              type="button"
              className="kpi-cell kpi-cell--interactive"
              onClick={() => onSelectSection('sessions')}
            >
              <span className="kpi-cell__icon" aria-hidden="true">
                <IconSessions size={16} />
              </span>
              <span className="kpi-cell__label">Joined Sessions</span>
              <span className="kpi-cell__value tabular">
                <OdometerCount value={sessions.length} />
              </span>
              <span className="kpi-cell__sub">
                {selectedSession?.status === 'active'
                  ? '1 live selected'
                  : 'Enter code to join'}
              </span>
            </button>

            <button
              type="button"
              className="kpi-cell kpi-cell--interactive"
              onClick={() => onSelectSection('tasks')}
            >
              <span className="kpi-cell__icon" aria-hidden="true">
                <IconClipboard size={16} />
              </span>
              <span className="kpi-cell__label">Tasks Completed</span>
              <span className="kpi-cell__value odometer-fraction tabular">
                <OdometerCount value={completedTasksCount} />
                <span className="odometer-fraction__sep" aria-hidden="true">
                  /
                </span>
                <span className="sr-only"> of </span>
                <OdometerCount value={tasks.length} />
              </span>
              <span className="kpi-cell__sub">
                {tasks.length > 0
                  ? `${Math.round((completedTasksCount / tasks.length) * 100)}% of checklist`
                  : 'No tasks published yet'}
              </span>
            </button>

            <button
              type="button"
              className="kpi-cell kpi-cell--interactive"
              onClick={() => onSelectSection('help')}
            >
              <span className="kpi-cell__icon" aria-hidden="true">
                <IconChatBubble size={16} />
              </span>
              <span className="kpi-cell__label">Help Requests</span>
              <span
                className={
                  openHelpCount > 0
                    ? 'kpi-cell__value kpi-cell__value--accent tabular'
                    : 'kpi-cell__value tabular'
                }
              >
                <OdometerCount value={openHelpCount} />
              </span>
              <span className="kpi-cell__sub tabular">
                {helpRequests.length} total in session
              </span>
            </button>

            <button
              type="button"
              className="kpi-cell kpi-cell--interactive"
              onClick={() => onSelectSection('audit')}
            >
              <span className="kpi-cell__icon" aria-hidden="true">
                <IconShield size={16} />
              </span>
              <span className="kpi-cell__label">Active Permissions</span>
              <span
                className={
                  activeApprovedGrants.length > 0
                    ? 'kpi-cell__value kpi-cell__value--accent tabular'
                    : 'kpi-cell__value tabular'
                }
              >
                <OdometerCount value={activeApprovedGrants.length} />
              </span>
              <span className="kpi-cell__sub">
                {activeApprovedGrants.length > 0
                  ? `${formatCountdown(activeApprovedGrants[0].expires_at, effectiveNowMs)} left`
                  : 'Always revocable'}
              </span>
            </button>
          </div>

          <section className="panel" aria-labelledby="participant-join-heading">
            <div className="panel__header">
              <div>
                <h2 id="participant-join-heading" className="panel__title">
                  Join a Live Session
                </h2>
                <p className="panel__subtitle">
                  Ask your instructor for the active session code to begin.
                </p>
              </div>
            </div>
            {renderJoinForm(!selectedSession && !hasPendingGrant)}
          </section>

          {sessions.length > 0 && (
            <section className="panel" aria-labelledby="joined-sessions-heading">
              <div className="panel__header">
                <div>
                  <h2 id="joined-sessions-heading" className="panel__title">
                    Your Sessions ({sessions.length})
                  </h2>
                  <p className="panel__subtitle">
                    Select a session to open its task checklist and notes.
                  </p>
                </div>
              </div>
              {renderJoinedSessionsList()}
            </section>
          )}
        </>
      )}

      {/* SESSIONS SECTION */}
      {activeSection === 'sessions' && (
        <div className="stack stack--lg">
          <div className="console-header">
            <div className="console-header__copy">
              <h1 className="console-header__title">Joined Sessions</h1>
              <p className="console-header__desc">
                Join another live workshop with a code or switch between active
                sessions.
              </p>
            </div>
          </div>

          <section className="panel" aria-labelledby="sessions-join-heading">
            <div className="panel__header">
              <div>
                <h2 id="sessions-join-heading" className="panel__title">
                  Enter a join code
                </h2>
                <p className="panel__subtitle">
                  Paste the code provided by your instructor.
                </p>
              </div>
            </div>
            {renderJoinForm(!hasPendingGrant)}
          </section>

          <section className="panel" aria-labelledby="sessions-list-heading">
            <div className="panel__header">
              <div>
                <h2 id="sessions-list-heading" className="panel__title">
                  Workshops ({sessions.length})
                </h2>
              </div>
            </div>
            {renderJoinedSessionsList()}
          </section>
        </div>
      )}

      {/* TASKS VIEW (Checklist + Notes/Snippet + Assistance Notes + Practice Terminal) */}
      {activeSection === 'tasks' && (
        <>
          <div className="console-header">
            <div className="console-header__copy">
              <h1 className="console-header__title">
                {selectedSession ? selectedSession.title : 'Workshop Tasks'}
              </h1>
              <p className="console-header__desc">
                {selectedSession?.description?.trim()
                  ? selectedSession.description
                  : 'Check off steps as you complete them, practice Linux commands, and see guidance notes from your instructor.'}
              </p>
            </div>

            {selectedSession && (
              <div className="console-header__actions">
                {myTopQueueSlot && (
                  <button
                    type="button"
                    className="queue-pos-pill queue-pos-pill--btn mono-text tabular"
                    onClick={() => onSelectSection('help')}
                    title="View your live position in the help queue"
                  >
                    Help queue #{myTopQueueSlot.queue_position} /{' '}
                    {myTopQueueSlot.total_waiting}
                  </button>
                )}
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

          {selectedSession && (
            <SessionMeetCard
              role="participant"
              sessionActive={selectedSession.status === 'active'}
              meetUrl={selectedSession.meet_url}
            />
          )}

          {!selectedSession ? (
            <section className="panel">
              <div className="empty-state">
                <span className="empty-state__icon" aria-hidden="true">
                  <IconCodeBadge size={22} />
                </span>
                <p className="empty-state__title">No session joined yet</p>
                <p className="empty-state__desc">
                  Join a workshop first to load your interactive task checklist,
                  simulated practice terminal, and notes workspace.
                </p>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => onSelectSection('sessions')}
                >
                  Enter join code
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* Instructor Assistance Notes directly in the participant workspace */}
              <section
                className={
                  assistanceNotes.length > 0
                    ? 'panel panel--attention'
                    : 'panel'
                }
                id="participant-assistance-notes"
                aria-labelledby="participant-assistance-notes-heading"
              >
                <div className="panel__header">
                  <div>
                    <h2
                      id="participant-assistance-notes-heading"
                      className="panel__title"
                    >
                      Instructor Assistance Notes ({assistanceNotes.length})
                    </h2>
                    <p className="panel__subtitle">
                      Guidance and tips sent by {instructorDisplayName} appear
                      here live via polling.
                    </p>
                  </div>
                  {assistanceNotes.length > 0 && (
                    <StatusBadge tone="ready" dot>
                      {assistanceNotes.length}{' '}
                      {assistanceNotes.length === 1 ? 'note' : 'notes'}
                    </StatusBadge>
                  )}
                </div>

                {assistanceNotes.length === 0 ? (
                  <p className="muted-copy">
                    No assistance notes from {instructorDisplayName} yet. When
                    your instructor sends guidance from the help queue or
                    read-only assistance view, it shows up right here.
                  </p>
                ) : (
                  <div className="stack stack--sm" role="list">
                    {assistanceNotes.map((note, idx) => (
                      <div
                        key={note.id}
                        role="listitem"
                        style={getRowStaggerStyle(idx)}
                        className="row-item row-item--attention stagger-row"
                      >
                        <div className="row-item__top">
                          <div className="cell-actions">
                            <span className="help-row__author">
                              {instructorDisplayName}
                            </span>
                            {note.task_id && (
                              <StatusBadge tone="neutral">
                                {taskTitleById[note.task_id] ??
                                  shortId(note.task_id)}
                              </StatusBadge>
                            )}
                          </div>
                          <span className="timestamp-text mono-text">
                            {formatClockTime(note.created_at)}
                          </span>
                        </div>
                        <p className="row-item__body">{note.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {poll.isLoading && !poll.data ? (
                <div className="panel" role="status" aria-label="Loading tasks">
                  <div className="skeleton-stack">
                    <div className="skeleton-line skeleton-line--sm" />
                    <div className="skeleton-row" />
                    <div className="skeleton-row" />
                    <div className="skeleton-row" />
                  </div>
                </div>
              ) : tasks.length === 0 ? (
                <section className="panel">
                  <div className="empty-state">
                    <span className="empty-state__icon" aria-hidden="true">
                      <IconClipboard size={22} />
                    </span>
                    <p className="empty-state__title">No tasks published yet</p>
                    <p className="empty-state__desc">
                      Your instructor has not added tasks yet. New steps appear
                      here automatically every 4 seconds, and you can use the
                      simulated practice terminal below anytime.
                    </p>
                  </div>
                </section>
              ) : (
                <div className="task-workspace-grid">
                  {/* Left column: Checklist */}
                  <section
                    className="panel"
                    aria-labelledby="participant-tasks-heading"
                  >
                    <div className="panel__header panel__header--row">
                      <div className="panel__header-copy">
                        <h2
                          id="participant-tasks-heading"
                          className="panel__title"
                        >
                          Checklist ({completedTasksCount}/{tasks.length})
                        </h2>
                        <p className="panel__subtitle">
                          Select a step to update status or edit notes.
                        </p>
                      </div>
                      <span className="progress-fraction tabular">
                        <OdometerCount
                          value={Math.round(
                            (completedTasksCount / tasks.length) * 100,
                          )}
                          suffix="%"
                        />
                      </span>
                    </div>

                    <div className="progress-bar" aria-hidden="true">
                      <div
                        className="progress-bar__fill"
                        style={{
                          width: `${Math.round((completedTasksCount / tasks.length) * 100)}%`,
                        }}
                      />
                    </div>

                    <div className="task-checklist" role="list">
                      {tasks.map((task, idx) => {
                        const row = ownProgressByTaskId[task.id]
                        const status: TaskProgressStatus =
                          row?.status ?? 'not_started'
                        const isSelected = activeTask?.id === task.id
                        const isSaving = busyKey === `progress-${task.id}`
                        const autoRule = resolveTaskAutoCheckRule(task)

                        return (
                          <div
                            key={task.id}
                            role="listitem"
                            style={getRowStaggerStyle(idx)}
                            className={
                              isSelected
                                ? 'checklist-row checklist-row--selected stagger-row'
                                : 'checklist-row stagger-row'
                            }
                          >
                            <button
                              type="button"
                              className="checklist-row__check"
                              aria-label={
                                status === 'done'
                                  ? `Mark "${task.title}" in progress`
                                  : `Mark "${task.title}" done`
                              }
                              disabled={isSaving}
                              onClick={() =>
                                void handleProgressUpdate(
                                  task.id,
                                  status === 'done' ? 'in_progress' : 'done',
                                )
                              }
                            >
                              <TaskCompletionRing status={status} size={20} />
                            </button>

                            <button
                              type="button"
                              className="checklist-row__body"
                              onClick={() => setSelectedTaskId(task.id)}
                            >
                              <span className="checklist-row__title">
                                <span className="step-num-inline tabular">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>{' '}
                                {task.title}
                              </span>
                              <span className="checklist-row__meta">
                                {status === 'done'
                                  ? 'Done'
                                  : status === 'in_progress'
                                    ? 'In progress'
                                    : status === 'stuck'
                                      ? 'Stuck · needs help'
                                      : 'Not started'}
                                {autoRule ? ' · Auto-check' : ''}
                                {row?.note?.trim() ? ' · Note saved' : ''}
                              </span>
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </section>

                  {/* Right column: Active task instructions + Notes / Code Snippet editor */}
                  {activeTask && (
                    <section
                      className="panel task-editor-panel"
                      aria-labelledby="active-task-heading"
                    >
                      {(() => {
                        const row = ownProgressByTaskId[activeTask.id]
                        const currentStatus: TaskProgressStatus =
                          row?.status ?? 'not_started'
                        const currentNote =
                          noteDrafts[activeTask.id] !== undefined
                            ? noteDrafts[activeTask.id]
                            : (row?.note ?? '')
                        const noteDirty =
                          noteDrafts[activeTask.id] !== undefined &&
                          noteDrafts[activeTask.id] !== (row?.note ?? '')
                        const isSaving = busyKey === `progress-${activeTask.id}`
                        const autoRule = resolveTaskAutoCheckRule(activeTask)

                        return (
                          <>
                            <div className="panel__header">
                              <div>
                                <p className="eyebrow">Selected Task</p>
                                <h2
                                  id="active-task-heading"
                                  className="panel__title"
                                >
                                  {activeTask.title}
                                </h2>
                              </div>
                              {row && (
                                <span className="timestamp-text mono-text">
                                  Saved {formatClockTime(row.updated_at)}
                                </span>
                              )}
                            </div>

                            {activeTask.instructions && (
                              <div className="task-instructions-box">
                                <p>{activeTask.instructions}</p>
                              </div>
                            )}

                            {autoRule && (
                              <div className="cell-actions">
                                <StatusBadge
                                  tone={
                                    currentStatus === 'done'
                                      ? 'ready'
                                      : 'neutral'
                                  }
                                  dot={currentStatus === 'done'}
                                >
                                  <IconTerminal size={12} />
                                  <span>
                                    Practice auto-check: {autoRule.label}
                                  </span>
                                </StatusBadge>
                              </div>
                            )}

                            <div className="field">
                              <label>Step status</label>
                              <div
                                className="status-selector"
                                role="group"
                                aria-label={`Progress status for ${activeTask.title}`}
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
                                      void handleProgressUpdate(
                                        activeTask.id,
                                        opt.value,
                                      )
                                    }
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="field">
                              <label htmlFor={`task-note-${activeTask.id}`}>
                                <span>Notes &amp; code snippet</span>
                                <span className="field__optional">
                                  Visible to your session instructor
                                </span>
                              </label>
                              <textarea
                                id={`task-note-${activeTask.id}`}
                                className="textarea snippet-editor"
                                placeholder="Paste a command, error output, or code snippet for this step…"
                                value={currentNote}
                                onChange={(e) =>
                                  setNoteDrafts((prev) => ({
                                    ...prev,
                                    [activeTask.id]: e.target.value,
                                  }))
                                }
                                maxLength={2000}
                                disabled={isSaving}
                              />
                            </div>

                            <div className="task-editor-panel__actions">
                              <button
                                type="button"
                                className="btn btn--subtle btn--sm"
                                disabled={isSaving || !noteDirty}
                                onClick={() =>
                                  void handleProgressUpdate(
                                    activeTask.id,
                                    currentStatus,
                                    currentNote,
                                  )
                                }
                              >
                                {isSaving ? 'Saving…' : 'Save note'}
                              </button>

                              <button
                                type="button"
                                className={
                                  !hasPendingGrant
                                    ? 'btn btn--subtle btn--sm task-editor-panel__help-btn'
                                    : 'btn btn--subtle btn--sm'
                                }
                                disabled={selectedSession.status !== 'active'}
                                onClick={() => jumpToHelpForTask(activeTask.id)}
                              >
                                <IconChatBubble size={15} />
                                Ask about this step
                              </button>
                            </div>
                          </>
                        )
                      })()}
                    </section>
                  )}
                </div>
              )}

              {/* Simulated Practice Terminal inside the Participant Workspace */}
              <LazyChunkBoundary
                variant="panel"
                surfaceName="practice terminal"
                resetKey={selectedSession.id}
                fallback={
                  <PanelLoadingFallback
                    title="Loading practice terminal…"
                    description="Preparing the browser-only simulated practice shell for this workshop."
                  />
                }
              >
                <PracticeTerminalPanel
                  key={selectedSession.id}
                  sessionId={selectedSession.id}
                  participantId={currentUserId}
                  sessionActive={selectedSession.status === 'active'}
                  tasks={tasks}
                  activeTask={activeTask}
                  completedTaskIds={completedTaskIds}
                  hasActivePermissionGrant={activeApprovedGrants.length > 0}
                  persistedLogs={terminalLogs}
                  onTaskAutoChecked={handleTaskAutoChecked}
                  onLogPersisted={() => {
                    if (selectedSession.status === 'active') {
                      void pulseHeartbeat(selectedSession.id)
                    }
                  }}
                />
              </LazyChunkBoundary>
            </>
          )}
        </>
      )}

      {/* HELP QUEUE SECTION */}
      {activeSection === 'help' && (
        <div className="stack stack--lg">
          <div className="console-header">
            <div className="console-header__copy">
              <h1 className="console-header__title">Request Help</h1>
              <p className="console-header__desc">
                Queue a quiet request, track your live place in line, and read
                assistance notes from your instructor.
              </p>
            </div>
          </div>

          {!selectedSession ? (
            <section className="panel">
              <div className="empty-state">
                <span className="empty-state__icon" aria-hidden="true">
                  <IconChatBubble size={20} />
                </span>
                <p className="empty-state__title">No session joined yet</p>
                <p className="empty-state__desc">
                  Join a workshop session first to request help from your
                  instructor.
                </p>
              </div>
            </section>
          ) : (
            <>
              {/* Live privacy-preserving Session Help Queue Order */}
              <section
                className="panel"
                id="participant-queue-order-panel"
                aria-labelledby="participant-queue-order-heading"
              >
                <div className="panel__header">
                  <div>
                    <h2
                      id="participant-queue-order-heading"
                      className="panel__title"
                    >
                      Live Help Queue Order ({queuePositions.length})
                    </h2>
                    <p className="panel__subtitle">
                      First-in, first-out queue order for this session. Other
                      learners&apos; names and questions stay private.
                    </p>
                  </div>
                  {myTopQueueSlot ? (
                    <StatusBadge tone="warning" dot>
                      You are #{myTopQueueSlot.queue_position} of{' '}
                      {myTopQueueSlot.total_waiting}
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">
                      {queuePositions.length === 0
                        ? 'Queue clear'
                        : `${queuePositions.length} waiting`}
                    </StatusBadge>
                  )}
                </div>

                {queuePositions.length === 0 ? (
                  <p className="muted-copy">
                    No open help requests ahead of you right now.
                  </p>
                ) : (
                  <div className="queue-order-strip" role="list">
                    {queuePositions.map((slot) => (
                      <div
                        key={`${slot.queue_position}-${slot.help_request_id ?? 'anon'}`}
                        role="listitem"
                        className={
                          slot.is_mine
                            ? 'queue-slot queue-slot--mine'
                            : 'queue-slot'
                        }
                      >
                        <span className="queue-slot__num mono-text tabular">
                          #{slot.queue_position}
                        </span>
                        <span className="queue-slot__label">
                          {slot.is_mine ? 'You' : 'Participant'}
                        </span>
                        <StatusBadge
                          tone={slot.status === 'claimed' ? 'info' : 'neutral'}
                        >
                          {slot.status === 'claimed'
                            ? 'Being helped'
                            : 'Waiting'}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <div className="dashboard-grid dashboard-grid--two">
                <section
                  id="participant-help-section"
                  className="panel"
                  aria-labelledby="participant-help-heading"
                >
                  <div className="panel__header">
                    <div>
                      <h2
                        id="participant-help-heading"
                        className="panel__title"
                      >
                        Ask your instructor
                      </h2>
                      <p className="panel__subtitle">
                        Tie your question to a specific step for faster support.
                      </p>
                    </div>
                  </div>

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
                          isSubmittingHelp ||
                          selectedSession.status !== 'active'
                        }
                      >
                        {isSubmittingHelp ? 'Sending…' : 'Send Help Request'}
                      </button>
                    </div>
                  </form>
                </section>

                <section
                  className="panel"
                  aria-labelledby="your-requests-heading"
                >
                  <div className="panel__header">
                    <div>
                      <h2 id="your-requests-heading" className="panel__title">
                        Your requests ({helpRequests.length})
                      </h2>
                      <p className="panel__subtitle">
                        Live queue position and instructor assistance notes.
                      </p>
                    </div>
                  </div>

                  {helpRequests.length === 0 ? (
                    <div className="empty-state">
                      <span className="empty-state__icon" aria-hidden="true">
                        <IconChatBubble size={20} />
                      </span>
                      <p className="empty-state__title">No help requests yet</p>
                      <p className="empty-state__desc">
                        Submitted requests appear here with your place in the
                        queue until marked resolved.
                      </p>
                    </div>
                  ) : (
                    <div className="stack stack--sm">
                      {helpRequests.map((hr) => {
                        const slot = queuePositionByHelpId[hr.id] ?? null
                        const linkedNotes = assistanceNotes.filter(
                          (n) => n.help_request_id === hr.id,
                        )

                        return (
                          <div
                            key={hr.id}
                            className={
                              hr.status === 'open' || hr.status === 'claimed'
                                ? 'row-item row-item--attention'
                                : 'row-item'
                            }
                          >
                            <div className="row-item__top">
                              <div className="cell-actions">
                                {slot && (
                                  <span className="queue-pos-pill mono-text tabular">
                                    #{slot.queue_position} of{' '}
                                    {slot.total_waiting}
                                  </span>
                                )}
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
                              </div>
                              <span className="timestamp-text mono-text">
                                {formatClockTime(hr.created_at)}
                              </span>
                            </div>
                            {hr.task_id && (
                              <span className="muted-copy">
                                Step:{' '}
                                {taskTitleById[hr.task_id] ??
                                  shortId(hr.task_id)}
                              </span>
                            )}
                            <p className="row-item__body">{hr.message}</p>

                            {linkedNotes.length > 0 && (
                              <div className="help-sent-notes">
                                <span className="help-sent-notes__label">
                                  Assistance notes from {instructorDisplayName}
                                </span>
                                {linkedNotes.map((note) => (
                                  <div
                                    key={note.id}
                                    className="help-sent-note-item"
                                  >
                                    <p className="help-sent-note-item__body">
                                      {note.body}
                                    </p>
                                    <span className="timestamp-text mono-text">
                                      {formatClockTime(note.created_at)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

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
                        )
                      })}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {/* AUDIT / PERMISSION HISTORY SECTION */}
      {activeSection === 'audit' && (
        <div className="stack stack--lg">
          <div className="console-header">
            <div className="console-header__copy">
              <h1 className="console-header__title">Permissions &amp; Audit</h1>
              <p className="console-header__desc">
                Review every instructor access request, expiry countdown, and
                revocation in this session.
              </p>
            </div>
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
                  Permission History ({grants.length})
                </h2>
                <p className="panel__subtitle">
                  Every request, approval, and revocation is logged
                  automatically.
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
                  approve, decline, or revoke it here.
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
                                  className="btn-text btn-text--accent"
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

          <LazyChunkBoundary
            variant="panel"
            surfaceName="workspace view"
            resetKey={activeSection}
            fallback={
              <PanelLoadingFallback
                title="Loading workspace view…"
                description="Preparing the workspace boundary and permission summary."
              />
            }
          >
            <WorkspaceBoundaryPanel
              role="participant"
              permissionState={boundaryPermissionState}
            />
          </LazyChunkBoundary>
        </div>
      )}
    </div>
  )
}
