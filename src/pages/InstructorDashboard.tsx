import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  IconChatBubble,
  IconChevronDown,
  IconClipboard,
  IconClock,
  IconCopy,
  IconPlus,
  IconRefresh,
  IconShield,
  IconUsers,
} from '../components/Icons'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import type {
  AuditLogRow,
  HelpRequestRow,
  PermissionGrantRow,
  ProfileRow,
  PublicSession,
  SessionMemberRow,
  TaskProgressRow,
  TaskRow,
} from '../lib/database.types'
import {
  formatClockTime,
  formatCountdown,
  formatRelativeAge,
  formatUserLabel,
  isPresenceOnline,
  shortId,
} from '../lib/format'
import {
  claimHelpRequest,
  listSessionHelpRequests,
  resolveHelpRequest,
} from '../lib/help'
import {
  isPermissionGrantCurrentlyActive,
  listSessionAuditLog,
  listSessionPermissionGrants,
  requestPermission,
} from '../lib/permissions'
import { errorResult, okResult, type DataResult } from '../lib/postgrest'
import {
  createSession,
  listProfilesByIds,
  listSessionMembers,
  sendHeartbeat,
  updateSession,
} from '../lib/sessions'
import {
  createTask,
  deleteTask,
  listSessionTasks,
  listTaskProgress,
} from '../lib/tasks'
import { useNowTick, usePolling } from '../lib/usePolling'
import type {
  WorkspaceAssistanceSnapshot,
  WorkspacePermissionState,
} from '../workspace/types'
import { WorkspaceBoundaryPanel } from '../workspace/WorkspaceBoundaryPanel'

interface InstructorDashboardProps {
  currentUserId: string
  currentUserEmail: string | null
  sessions: readonly PublicSession[]
  selectedSession: PublicSession | null
  onSelectSession: (sessionId: string) => void
  onSessionsChanged: () => Promise<void>
  oneTimeJoinCode: string | null
  onStoreJoinCode: (sessionId: string, code: string) => void
  onDismissJoinCode: (sessionId: string) => void
}

interface InstructorSessionBundle {
  members: SessionMemberRow[]
  tasks: TaskRow[]
  progress: TaskProgressRow[]
  helpRequests: HelpRequestRow[]
  grants: PermissionGrantRow[]
  auditLog: AuditLogRow[]
  profiles: ProfileRow[]
}

type InstructorTab = 'overview' | 'help' | 'permissions'

function helpStatusTone(status: HelpRequestRow['status']): BadgeTone {
  switch (status) {
    case 'open':
      return 'warning'
    case 'claimed':
      return 'info'
    case 'resolved':
      return 'ready'
  }
}

function grantStatusTone(status: PermissionGrantRow['status']): BadgeTone {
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

function taskProgressTone(status: TaskProgressRow['status']): BadgeTone {
  switch (status) {
    case 'done':
      return 'ready'
    case 'in_progress':
      return 'info'
    case 'stuck':
      return 'warning'
    default:
      return 'neutral'
  }
}

function taskProgressLabel(status: TaskProgressRow['status']): string {
  switch (status) {
    case 'done':
      return 'Done'
    case 'in_progress':
      return 'In progress'
    case 'stuck':
      return 'Stuck'
    default:
      return 'Not started'
  }
}

function formatGrantScope(scope: string): string {
  return scope === 'read_only' ? 'Read-only' : scope
}

export function InstructorDashboard({
  currentUserId,
  currentUserEmail,
  sessions,
  selectedSession,
  onSelectSession,
  onSessionsChanged,
  oneTimeJoinCode,
  onStoreJoinCode,
  onDismissJoinCode,
}: InstructorDashboardProps) {
  const [activeTab, setActiveTab] = useState<InstructorTab>('overview')
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [sessionTitleError, setSessionTitleError] = useState<string | null>(null)
  const [isCreatingSession, setIsCreatingSession] = useState(false)

  const [taskTitle, setTaskTitle] = useState('')
  const [taskInstructions, setTaskInstructions] = useState('')
  const [taskTitleError, setTaskTitleError] = useState<string | null>(null)
  const [isAddingTask, setIsAddingTask] = useState(false)

  const [expandedParticipants, setExpandedParticipants] = useState<
    Record<string, boolean>
  >({})
  const [mobileTasksOpen, setMobileTasksOpen] = useState(false)

  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [copiedCodeForSession, setCopiedCodeForSession] = useState<
    string | null
  >(null)
  const [inspectedGrant, setInspectedGrant] = useState<{
    sessionId: string
    grantId: string
  } | null>(null)
  const [dismissedGrantId, setDismissedGrantId] = useState<string | null>(null)
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0)

  const sessionId = selectedSession?.id ?? null
  const nowMs = useNowTick(Boolean(sessionId), 1000)
  const effectiveNowMs = nowMs + serverClockOffsetMs

  const copiedCode = copiedCodeForSession === sessionId
  const inspectedGrantId =
    inspectedGrant?.sessionId === sessionId ? inspectedGrant.grantId : null

  const fetchSessionBundle = useCallback(async (): Promise<
    DataResult<InstructorSessionBundle>
  > => {
    if (!sessionId) {
      return errorResult(new Error('No session selected.'), 'NO_SESSION')
    }

    const [membersRes, tasksRes, helpRes, grantsRes, auditRes] =
      await Promise.all([
        listSessionMembers(sessionId),
        listSessionTasks(sessionId),
        listSessionHelpRequests(sessionId),
        listSessionPermissionGrants(sessionId),
        listSessionAuditLog(sessionId, { limit: 60 }),
      ])

    const firstFailure = [
      membersRes,
      tasksRes,
      helpRes,
      grantsRes,
      auditRes,
    ].find((r) => !r.ok)
    if (firstFailure && !firstFailure.ok) {
      return firstFailure
    }

    const members = membersRes.ok ? membersRes.data : []
    const tasks = tasksRes.ok ? tasksRes.data : []
    const helpRequests = helpRes.ok ? helpRes.data : []
    const grants = grantsRes.ok ? grantsRes.data : []
    const auditLog = auditRes.ok ? auditRes.data : []

    const referencedUserIds = [
      currentUserId,
      ...members.map((m) => m.user_id),
      ...helpRequests.map((h) => h.participant_id),
      ...grants.flatMap((g) => [g.participant_id, g.instructor_id]),
      ...auditLog.map((a) => a.actor_id),
    ]

    const [progressRes, profilesRes] = await Promise.all([
      listTaskProgress(tasks.map((t) => t.id)),
      listProfilesByIds(referencedUserIds),
    ])

    if (!progressRes.ok) {
      return progressRes
    }

    return okResult({
      members,
      tasks,
      progress: progressRes.data,
      helpRequests,
      grants,
      auditLog,
      profiles: profilesRes.ok ? profilesRes.data : [],
    })
  }, [currentUserId, sessionId])

  const poll = usePolling<InstructorSessionBundle>(fetchSessionBundle, {
    enabled: Boolean(sessionId),
    intervalMs: 4000,
    resetKey: sessionId,
  })

  // Send instructor heartbeat every 20s (and on tab focus) while viewing an active session,
  // and use the authoritative DB timestamp to calibrate against client clock skew.
  useEffect(() => {
    if (!sessionId || selectedSession?.status !== 'active') return

    let cancelled = false
    const beat = async () => {
      const res = await sendHeartbeat(sessionId)
      if (cancelled || !res.ok) return
      const serverTs = Date.parse(res.data.lastSeenAt)
      if (Number.isFinite(serverTs)) {
        setServerClockOffsetMs(serverTs - Date.now())
      }
    }

    void beat()

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void beat()
      }
    }, 20_000)

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void beat()
      }
    }

    document.addEventListener('visibilitychange', onFocusOrVisible)
    window.addEventListener('focus', onFocusOrVisible)

    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
      window.removeEventListener('focus', onFocusOrVisible)
    }
  }, [selectedSession?.status, sessionId])

  const bundle = poll.data
  const participants = useMemo(
    () =>
      (bundle?.members ?? []).filter(
        (m) => m.role === 'participant' && m.user_id !== currentUserId,
      ),
    [bundle?.members, currentUserId],
  )
  const tasks = useMemo(() => bundle?.tasks ?? [], [bundle?.tasks])
  const progressRows = useMemo(() => bundle?.progress ?? [], [bundle?.progress])
  const helpRequests = useMemo(
    () => bundle?.helpRequests ?? [],
    [bundle?.helpRequests],
  )
  const grants = useMemo(() => bundle?.grants ?? [], [bundle?.grants])
  const auditLog = useMemo(() => bundle?.auditLog ?? [], [bundle?.auditLog])

  const profilesById = useMemo(() => {
    const map: Record<string, ProfileRow> = {}
    for (const profile of bundle?.profiles ?? []) {
      map[profile.id] = profile
    }
    return map
  }, [bundle?.profiles])

  const resolveUserName = useCallback(
    (userId: string) =>
      formatUserLabel(
        userId,
        profilesById,
        userId === currentUserId ? currentUserEmail : null,
        10,
      ),
    [currentUserEmail, currentUserId, profilesById],
  )

  const taskTitleById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const t of tasks) {
      map[t.id] = t.title
    }
    return map
  }, [tasks])

  const formatAuditTarget = useCallback(
    (entry: AuditLogRow): string => {
      if (entry.target_id) {
        if (profilesById[entry.target_id] || entry.target_id === currentUserId) {
          return resolveUserName(entry.target_id)
        }
        if (taskTitleById[entry.target_id]) {
          return taskTitleById[entry.target_id]
        }
        if (selectedSession && entry.target_id === selectedSession.id) {
          return selectedSession.title
        }
      }

      if (
        entry.metadata &&
        typeof entry.metadata === 'object' &&
        !Array.isArray(entry.metadata)
      ) {
        const meta = entry.metadata as Record<string, unknown>
        if (typeof meta.participant_id === 'string' && meta.participant_id) {
          return resolveUserName(meta.participant_id)
        }
        if (typeof meta.task_id === 'string' && taskTitleById[meta.task_id]) {
          return taskTitleById[meta.task_id]
        }
      }

      return entry.target_id ? shortId(entry.target_id, 10) : '—'
    },
    [currentUserId, profilesById, resolveUserName, selectedSession, taskTitleById],
  )

  const progressByUser = useMemo(() => {
    const map: Record<string, Record<string, TaskProgressRow>> = {}
    for (const row of progressRows) {
      if (!map[row.user_id]) {
        map[row.user_id] = {}
      }
      const existing = map[row.user_id][row.task_id]
      if (!existing || row.updated_at >= existing.updated_at) {
        map[row.user_id][row.task_id] = row
      }
    }
    return map
  }, [progressRows])

  const latestGrantByParticipant = useMemo(() => {
    const map: Record<string, PermissionGrantRow> = {}
    for (const g of grants) {
      if (!map[g.participant_id]) {
        map[g.participant_id] = g
      }
    }
    return map
  }, [grants])

  const onlineParticipantsCount = useMemo(
    () =>
      participants.filter((p) =>
        isPresenceOnline(p.last_seen_at, effectiveNowMs),
      ).length,
    [effectiveNowMs, participants],
  )
  const openHelpCount = useMemo(
    () => helpRequests.filter((h) => h.status === 'open').length,
    [helpRequests],
  )
  const claimedHelpCount = useMemo(
    () => helpRequests.filter((h) => h.status === 'claimed').length,
    [helpRequests],
  )
  const activeGrants = useMemo(
    () =>
      grants.filter((g) => isPermissionGrantCurrentlyActive(g, effectiveNowMs)),
    [effectiveNowMs, grants],
  )
  const pendingGrantsCount = useMemo(
    () => grants.filter((g) => g.status === 'requested').length,
    [grants],
  )

  const resolvedInspectedGrantId = useMemo(() => {
    if (inspectedGrantId) return inspectedGrantId
    const firstActive = activeGrants[0]
    if (firstActive && firstActive.id !== dismissedGrantId) {
      return firstActive.id
    }
    return null
  }, [activeGrants, dismissedGrantId, inspectedGrantId])

  const inspectedSnapshot: WorkspaceAssistanceSnapshot | null = useMemo(() => {
    if (!resolvedInspectedGrantId) return null
    const grant = grants.find((g) => g.id === resolvedInspectedGrantId)
    if (!grant) return null
    return {
      grant,
      participantId: grant.participant_id,
      participantName: resolveUserName(grant.participant_id),
      tasks,
      progressByTaskId: progressByUser[grant.participant_id] ?? {},
      helpRequests: helpRequests.filter(
        (h) => h.participant_id === grant.participant_id,
      ),
    }
  }, [
    grants,
    helpRequests,
    progressByUser,
    resolvedInspectedGrantId,
    resolveUserName,
    tasks,
  ])

  const handleInspectGrant = useCallback(
    (grantId: string) => {
      if (!sessionId) return
      setDismissedGrantId(null)
      setInspectedGrant({ sessionId, grantId })
      window.requestAnimationFrame(() => {
        document
          .getElementById('instructor-readonly-assistance-view')
          ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      })
    },
    [sessionId],
  )

  const boundaryPermissionState: WorkspacePermissionState = useMemo(() => {
    if (inspectedSnapshot) {
      return isPermissionGrantCurrentlyActive(
        inspectedSnapshot.grant,
        effectiveNowMs,
      )
        ? 'approved'
        : inspectedSnapshot.grant.status
    }
    if (activeGrants.length > 0) return 'approved'
    if (grants.some((g) => g.status === 'requested')) return 'requested'
    return 'none'
  }, [activeGrants.length, effectiveNowMs, grants, inspectedSnapshot])

  const handleCreateSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setActionError(null)
    setActionSuccess(null)
    setSessionTitleError(null)

    const trimmedTitle = newTitle.trim()
    if (!trimmedTitle) {
      setSessionTitleError('Enter a workshop title to create a session.')
      return
    }

    setIsCreatingSession(true)
    const res = await createSession({
      title: trimmedTitle,
      description: newDescription.trim(),
    })
    setIsCreatingSession(false)

    if (!res.ok) {
      setActionError(res.error)
      return
    }

    onStoreJoinCode(res.data.id, res.data.join_code)
    onSelectSession(res.data.id)
    setNewTitle('')
    setNewDescription('')
    setShowCreateForm(false)
    setActionSuccess(
      `Session "${res.data.title}" created. Share the one-time join code below.`,
    )
    await onSessionsChanged()
  }

  const handleEndSession = async () => {
    if (!selectedSession) return
    setActionError(null)
    setActionSuccess(null)
    setBusyKey(`end-${selectedSession.id}`)
    const res = await updateSession(selectedSession.id, { status: 'ended' })
    setBusyKey(null)
    if (!res.ok) {
      setActionError(res.error)
      return
    }
    setActionSuccess(`Session "${res.data.title}" marked as ended.`)
    await onSessionsChanged()
  }

  const handleAddTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!sessionId) return
    setActionError(null)
    setActionSuccess(null)
    setTaskTitleError(null)

    const trimmedTitle = taskTitle.trim()
    if (!trimmedTitle) {
      setTaskTitleError('Enter a clear task title before publishing.')
      return
    }

    setIsAddingTask(true)
    const res = await createTask({
      sessionId,
      title: trimmedTitle,
      instructions: taskInstructions.trim(),
      sortOrder: tasks.length,
    })
    setIsAddingTask(false)

    if (!res.ok) {
      setActionError(res.error)
      return
    }

    setTaskTitle('')
    setTaskInstructions('')
    setActionSuccess(`Published task "${res.data.title}".`)
    await poll.refresh()
  }

  const handleDeleteTask = async (taskId: string) => {
    setActionError(null)
    setActionSuccess(null)
    setBusyKey(`del-task-${taskId}`)
    const res = await deleteTask(taskId)
    setBusyKey(null)
    if (!res.ok) {
      setActionError(res.error)
      return
    }
    await poll.refresh()
  }

  const handleClaimHelp = async (helpRequestId: string) => {
    setActionError(null)
    setActionSuccess(null)
    setBusyKey(`claim-${helpRequestId}`)
    const res = await claimHelpRequest(helpRequestId)
    setBusyKey(null)
    if (!res.ok) {
      setActionError(res.error)
      return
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
    await poll.refresh()
  }

  const handleRequestPermission = async (participantId: string) => {
    if (!sessionId) return
    setActionError(null)
    setActionSuccess(null)
    setBusyKey(`perm-${participantId}`)
    const res = await requestPermission({
      sessionId,
      participantId,
      scope: 'read_only',
    })
    setBusyKey(null)
    if (!res.ok) {
      setActionError(res.error)
      return
    }
    setActionSuccess(
      `Requested read-only access from ${resolveUserName(participantId)}. Waiting for approval.`,
    )
    await poll.refresh()
  }

  const handleCopyJoinCode = async () => {
    if (!oneTimeJoinCode || !sessionId) return
    try {
      await navigator.clipboard.writeText(oneTimeJoinCode)
      setCopiedCodeForSession(sessionId)
      window.setTimeout(() => {
        setCopiedCodeForSession((prev) => (prev === sessionId ? null : prev))
      }, 2000)
    } catch {
      setActionError(
        'Clipboard access was blocked. Copy the join code manually from the banner.',
      )
    }
  }

  const toggleParticipantExpanded = (userId: string) => {
    setExpandedParticipants((prev) => ({
      ...prev,
      [userId]: !prev[userId],
    }))
  }

  const createFormVisible = showCreateForm || sessions.length === 0

  return (
    <div className="stack stack--lg" id="instructor-dashboard">
      <div className="console-header">
        <div className="console-header__copy">
          <h1 className="console-header__title">
            {selectedSession ? selectedSession.title : 'Live sessions'}
          </h1>
          <p className="console-header__desc">
            {selectedSession?.description
              ? selectedSession.description
              : 'Create a workshop session, publish tasks, follow learner progress, and request timed read-only help.'}
          </p>
        </div>

        <div className="console-header__actions">
          {selectedSession && (
            <button
              type="button"
              id="instructor-refresh-btn"
              className="btn-text"
              onClick={() => void poll.refresh()}
              disabled={poll.isLoading || poll.isRefreshing}
            >
              <IconRefresh size={14} />
              {poll.isRefreshing ? 'Syncing…' : 'Refresh'}
            </button>
          )}
          {selectedSession?.status === 'active' && (
            <button
              type="button"
              id="instructor-end-session-btn"
              className="btn-text btn-text--danger"
              onClick={() => void handleEndSession()}
              disabled={busyKey === `end-${selectedSession.id}`}
            >
              {busyKey === `end-${selectedSession.id}`
                ? 'Ending…'
                : 'End session'}
            </button>
          )}
          {createFormVisible && sessions.length > 0 ? (
            <button
              type="button"
              id="instructor-toggle-create-btn"
              className="btn-text"
              onClick={() => setShowCreateForm(false)}
            >
              Close form
            </button>
          ) : !createFormVisible ? (
            <button
              type="button"
              id="instructor-toggle-create-btn"
              className="btn btn--primary btn--sm desktop-primary-cta"
              onClick={() => setShowCreateForm(true)}
            >
              <IconPlus size={16} />
              New session
            </button>
          ) : null}
        </div>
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

      {createFormVisible && (
        <section
          className="panel"
          aria-labelledby="instructor-create-session-heading"
        >
          <div className="panel__header">
            <div>
              <h2
                id="instructor-create-session-heading"
                className="panel__title"
              >
                Create a live session
              </h2>
              <p className="panel__subtitle">
                Generates a single-use join code active for 8 hours.
              </p>
            </div>
          </div>

          <form
            className="stack"
            onSubmit={handleCreateSession}
            noValidate
            id="create-session-form"
          >
            <div className="dashboard-grid dashboard-grid--two">
              <div className="field">
                <label htmlFor="new-session-title">Session title</label>
                <input
                  id="new-session-title"
                  type="text"
                  className={
                    sessionTitleError ? 'input input--error' : 'input'
                  }
                  placeholder="e.g. Python REST API Workshop"
                  value={newTitle}
                  onChange={(e) => {
                    setNewTitle(e.target.value)
                    if (sessionTitleError) setSessionTitleError(null)
                  }}
                  aria-invalid={Boolean(sessionTitleError)}
                  aria-describedby={
                    sessionTitleError
                      ? 'new-session-title-error'
                      : 'new-session-title-help'
                  }
                  maxLength={160}
                  disabled={isCreatingSession}
                  required
                />
                {sessionTitleError ? (
                  <p
                    id="new-session-title-error"
                    className="field__error"
                    role="alert"
                  >
                    {sessionTitleError}
                  </p>
                ) : (
                  <p id="new-session-title-help" className="field__helper">
                    Visible to participants when they join.
                  </p>
                )}
              </div>

              <div className="field">
                <label htmlFor="new-session-description">
                  <span>Description</span>
                  <span className="field__optional">Optional</span>
                </label>
                <input
                  id="new-session-description"
                  type="text"
                  className="input"
                  placeholder="Room topic, starter repo, or lab goals"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  maxLength={4000}
                  disabled={isCreatingSession}
                />
                <p className="field__helper">
                  Short context displayed under the session title.
                </p>
              </div>
            </div>

            <div className="cell-actions">
              <button
                type="submit"
                id="instructor-create-session-btn"
                className="btn btn--primary btn--sm"
                disabled={isCreatingSession}
              >
                {isCreatingSession
                  ? 'Creating session…'
                  : 'Create session & join code'}
              </button>
              {sessions.length > 0 && (
                <button
                  type="button"
                  className="btn-text"
                  onClick={() => setShowCreateForm(false)}
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {selectedSession && oneTimeJoinCode && (
        <section
          className="join-code-banner"
          role="status"
          id="one-time-join-code-banner"
        >
          <div className="stack stack--xs">
            <span className="eyebrow">One-time join code · shown once</span>
            <div className="join-code-banner__code mono-text">
              {oneTimeJoinCode}
            </div>
            <p className="join-code-banner__note">
              Share this code with your learners before closing this tab. Once
              dismissed, it cannot be viewed again.
            </p>
          </div>
          <div className="cell-actions">
            <button
              type="button"
              id="copy-join-code-btn"
              className="btn btn--subtle btn--sm"
              onClick={() => void handleCopyJoinCode()}
            >
              <IconCopy size={15} />
              {copiedCode ? 'Copied' : 'Copy code'}
            </button>
            <button
              type="button"
              className="btn-text"
              onClick={() => onDismissJoinCode(selectedSession.id)}
            >
              Dismiss
            </button>
          </div>
        </section>
      )}

      {selectedSession && poll.error && !poll.notConnected && (
        <div className="callout callout--error" role="alert">
          <div className="callout__row">
            <span>
              <strong>Could not load session data:</strong> {poll.error}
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
            <IconUsers size={22} />
          </span>
          <p className="empty-state__title">No workshop session yet</p>
          <p className="empty-state__desc">
            Create your first session above to get a join code and start
            tracking learner progress.
          </p>
        </div>
      ) : (
        <>
          <div className="kpi-strip" aria-label="Session summary">
            <div className="kpi-cell">
              <span className="kpi-cell__label">Participants</span>
              <span className="kpi-cell__value tabular">
                {participants.length}
              </span>
              <span className="kpi-cell__sub tabular">
                {onlineParticipantsCount} active now
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-cell__label">Tasks</span>
              <span className="kpi-cell__value tabular">{tasks.length}</span>
              <span className="kpi-cell__sub">Published steps</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-cell__label">Help queue</span>
              <span
                className={
                  openHelpCount > 0
                    ? 'kpi-cell__value kpi-cell__value--amber tabular'
                    : 'kpi-cell__value tabular'
                }
              >
                {openHelpCount}
              </span>
              <span className="kpi-cell__sub tabular">
                {claimedHelpCount} claimed · {helpRequests.length} total
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-cell__label">Read-only access</span>
              <span
                className={
                  activeGrants.length > 0
                    ? 'kpi-cell__value kpi-cell__value--amber tabular'
                    : 'kpi-cell__value tabular'
                }
              >
                {activeGrants.length}
              </span>
              <span className="kpi-cell__sub">
                {activeGrants.length === 1 ? (
                  <span className="mono-text">
                    {formatCountdown(activeGrants[0].expires_at, effectiveNowMs)}{' '}
                    left
                  </span>
                ) : activeGrants.length > 1 ? (
                  `${activeGrants.length} active grants`
                ) : pendingGrantsCount > 0 ? (
                  `${pendingGrantsCount} awaiting approval`
                ) : (
                  '15 min · learner-approved'
                )}
              </span>
            </div>
          </div>

          <div className="tab-bar" role="tablist" aria-label="Instructor views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              className={
                activeTab === 'overview'
                  ? 'tab-btn tab-btn--active'
                  : 'tab-btn'
              }
              onClick={() => setActiveTab('overview')}
            >
              Progress
              <span className="tab-count tabular">{participants.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'help'}
              className={
                activeTab === 'help' ? 'tab-btn tab-btn--active' : 'tab-btn'
              }
              onClick={() => setActiveTab('help')}
            >
              Help queue
              <span
                className={
                  openHelpCount > 0
                    ? 'tab-count tab-count--amber tabular'
                    : 'tab-count tabular'
                }
              >
                {openHelpCount}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'permissions'}
              className={
                activeTab === 'permissions'
                  ? 'tab-btn tab-btn--active'
                  : 'tab-btn'
              }
              onClick={() => setActiveTab('permissions')}
            >
              Permissions
              <span className="tab-count tabular">{grants.length}</span>
            </button>
          </div>

          {poll.isLoading && !bundle ? (
            <div className="panel" role="status" aria-label="Loading session">
              <div className="skeleton-stack">
                <div className="skeleton-line skeleton-line--sm" />
                <div className="skeleton-row" />
                <div className="skeleton-row" />
                <div className="skeleton-row" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <div className="stack stack--lg">
                  <section
                    className="panel"
                    aria-labelledby="instructor-progress-heading"
                  >
                    <div className="panel__header">
                      <div>
                        <h2
                          id="instructor-progress-heading"
                          className="panel__title"
                        >
                          Class progress
                        </h2>
                        <p className="panel__subtitle">
                          {onlineParticipantsCount} of {participants.length}{' '}
                          participants active · updates every 4s
                        </p>
                      </div>
                      {participants.length > 0 && (
                        <StatusBadge tone="ready" dot>
                          {onlineParticipantsCount} online
                        </StatusBadge>
                      )}
                    </div>

                    {participants.length === 0 ? (
                      <div className="empty-state">
                        <span className="empty-state__icon" aria-hidden="true">
                          <IconUsers size={20} />
                        </span>
                        <p className="empty-state__title">
                          Waiting for participants
                        </p>
                        <p className="empty-state__desc">
                          Share your session join code. Learner presence and
                          task progress appear here automatically.
                        </p>
                      </div>
                    ) : (
                      <div className="roster-table" role="list">
                        <div className="roster-table__head" aria-hidden="true">
                          <span>Participant</span>
                          <span>Progress</span>
                          <span>Status</span>
                          <span>Latest note</span>
                          <span className="roster-table__head-right">
                            Access
                          </span>
                        </div>

                        {participants.map((member) => {
                          const online = isPresenceOnline(
                            member.last_seen_at,
                            effectiveNowMs,
                          )
                          const userProgress =
                            progressByUser[member.user_id] ?? {}
                          const doneCount = tasks.filter(
                            (t) => userProgress[t.id]?.status === 'done',
                          ).length
                          const stuckCount = tasks.filter(
                            (t) => userProgress[t.id]?.status === 'stuck',
                          ).length
                          const pct =
                            tasks.length > 0
                              ? Math.round((doneCount / tasks.length) * 100)
                              : 0
                          const latestGrant =
                            latestGrantByParticipant[member.user_id] ?? null
                          const grantActive =
                            latestGrant !== null &&
                            isPermissionGrantCurrentlyActive(
                              latestGrant,
                              effectiveNowMs,
                            )
                          const participantName = resolveUserName(
                            member.user_id,
                          )
                          const nameParts = participantName
                            .split(/\s+/)
                            .filter(Boolean)
                          const monogram = (
                            nameParts.length >= 2
                              ? `${nameParts[0][0] ?? ''}${nameParts[1][0] ?? ''}`
                              : participantName
                                  .replace(/[^a-zA-Z0-9]/g, '')
                                  .slice(0, 2)
                          ).toUpperCase()

                          // Pick the most informative note (prioritize stuck task note, else latest non-empty note)
                          const userTaskRows = tasks
                            .map((t) => userProgress[t.id])
                            .filter((r): r is TaskProgressRow => Boolean(r))
                          const stuckWithNote = userTaskRows.find(
                            (r) => r.status === 'stuck' && r.note?.trim(),
                          )
                          const latestWithNote = [...userTaskRows]
                            .sort((a, b) =>
                              b.updated_at.localeCompare(a.updated_at),
                            )
                            .find((r) => r.note?.trim())
                          const featuredNote =
                            stuckWithNote?.note?.trim() ??
                            latestWithNote?.note?.trim() ??
                            ''
                          const isExpanded = Boolean(
                            expandedParticipants[member.user_id],
                          )

                          return (
                            <div
                              key={member.user_id}
                              className={
                                stuckCount > 0
                                  ? 'roster-row roster-row--attention'
                                  : 'roster-row'
                              }
                              role="listitem"
                            >
                              <div className="roster-row__main">
                                {/* Col 1: Identity */}
                                <div className="roster-cell-person">
                                  <span
                                    className={
                                      stuckCount > 0
                                        ? 'avatar-circle avatar-circle--amber'
                                        : 'avatar-circle'
                                    }
                                    aria-hidden="true"
                                  >
                                    {monogram || 'P'}
                                    <span
                                      className={
                                        online
                                          ? 'avatar-circle__dot'
                                          : 'avatar-circle__dot avatar-circle__dot--idle'
                                      }
                                    />
                                  </span>
                                  <div className="roster-identity">
                                    <span
                                      className="roster-identity__name"
                                      title={member.user_id}
                                    >
                                      {participantName}
                                    </span>
                                    <span className="roster-identity__sub">
                                      {online ? 'Active' : 'Away'} ·{' '}
                                      {formatRelativeAge(
                                        member.last_seen_at,
                                        effectiveNowMs,
                                      )}
                                    </span>
                                  </div>
                                </div>

                                {/* Col 2: Progress bar + fraction */}
                                <div className="roster-cell-progress">
                                  <div
                                    className="progress-bar"
                                    aria-hidden="true"
                                  >
                                    <div
                                      className="progress-bar__fill"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="progress-fraction tabular">
                                    {doneCount}/{tasks.length}
                                  </span>
                                </div>

                                {/* Col 3: Status badge */}
                                <div className="roster-cell-status">
                                  {stuckCount > 0 ? (
                                    <StatusBadge tone="warning">
                                      {stuckCount} stuck
                                    </StatusBadge>
                                  ) : tasks.length > 0 &&
                                    doneCount === tasks.length ? (
                                    <StatusBadge tone="ready" dot>
                                      Done
                                    </StatusBadge>
                                  ) : (
                                    <StatusBadge tone="neutral">
                                      In progress
                                    </StatusBadge>
                                  )}
                                </div>

                                {/* Col 4: Latest note */}
                                <div className="roster-cell-note">
                                  {featuredNote ? (
                                    <span title={featuredNote}>
                                      {featuredNote}
                                    </span>
                                  ) : (
                                    <span className="muted-dash">—</span>
                                  )}
                                </div>

                                {/* Col 5: Actions */}
                                <div className="roster-cell-actions">
                                  {grantActive && latestGrant ? (
                                    <button
                                      type="button"
                                      className="btn-text btn-text--amber"
                                      onClick={() =>
                                        handleInspectGrant(latestGrant.id)
                                      }
                                    >
                                      <IconClock size={14} />
                                      <span>Inspect</span>
                                      <span className="mono-text">
                                        {formatCountdown(
                                          latestGrant.expires_at,
                                          effectiveNowMs,
                                        )}
                                      </span>
                                    </button>
                                  ) : latestGrant?.status === 'requested' ? (
                                    <StatusBadge tone="warning">
                                      Pending
                                    </StatusBadge>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn-text"
                                      disabled={
                                        selectedSession.status !== 'active' ||
                                        busyKey === `perm-${member.user_id}`
                                      }
                                      onClick={() =>
                                        void handleRequestPermission(
                                          member.user_id,
                                        )
                                      }
                                    >
                                      {busyKey === `perm-${member.user_id}`
                                        ? 'Requesting…'
                                        : 'Request access'}
                                    </button>
                                  )}

                                  {tasks.length > 0 && (
                                    <button
                                      type="button"
                                      className="roster-expand-btn"
                                      aria-expanded={isExpanded}
                                      aria-label={`${isExpanded ? 'Hide' : 'Show'} step details for ${participantName}`}
                                      onClick={() =>
                                        toggleParticipantExpanded(
                                          member.user_id,
                                        )
                                      }
                                    >
                                      <span>Steps</span>
                                      <IconChevronDown
                                        size={14}
                                        className={
                                          isExpanded
                                            ? 'chev chev--open'
                                            : 'chev'
                                        }
                                      />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isExpanded && tasks.length > 0 && (
                                <div
                                  className="participant-task-list"
                                  aria-label={`Step details for ${participantName}`}
                                >
                                  {tasks.map((task, idx) => {
                                    const progressRow = userProgress[task.id]
                                    const status =
                                      progressRow?.status ?? 'not_started'
                                    const noteText =
                                      progressRow?.note?.trim() ?? ''

                                    return (
                                      <div
                                        key={task.id}
                                        className={
                                          status === 'stuck'
                                            ? 'snapshot-item snapshot-item--attention'
                                            : 'snapshot-item'
                                        }
                                      >
                                        <div className="snapshot-item__top">
                                          <div className="snapshot-item__title-wrap">
                                            <span className="step-num-inline tabular">
                                              {String(idx + 1).padStart(2, '0')}
                                            </span>
                                            <span className="snapshot-item__title">
                                              {task.title}
                                            </span>
                                          </div>
                                          <div className="snapshot-item__meta">
                                            <StatusBadge
                                              tone={taskProgressTone(status)}
                                              dot={status === 'done'}
                                            >
                                              {taskProgressLabel(status)}
                                            </StatusBadge>
                                            {progressRow && (
                                              <span className="timestamp-text mono-text">
                                                {formatClockTime(
                                                  progressRow.updated_at,
                                                )}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                        {noteText && (
                                          <p className="task-note-text">
                                            {noteText}
                                          </p>
                                        )}
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </section>

                  <section
                    className={
                      mobileTasksOpen
                        ? 'panel panel--collapsible-mobile panel--mobile-open'
                        : 'panel panel--collapsible-mobile'
                    }
                    aria-labelledby="instructor-tasks-heading"
                  >
                    <div className="panel__header panel__header--nowrap">
                      <div className="panel__header-copy">
                        <h2
                          id="instructor-tasks-heading"
                          className="panel__title"
                        >
                          Session tasks ({tasks.length})
                        </h2>
                        <p className="panel__subtitle">
                          Published steps appear on every learner&apos;s
                          checklist.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="mobile-collapse-toggle"
                        aria-expanded={mobileTasksOpen}
                        onClick={() => setMobileTasksOpen((prev) => !prev)}
                      >
                        <span>{mobileTasksOpen ? 'Hide' : 'Manage'}</span>
                        <IconChevronDown
                          size={15}
                          className={
                            mobileTasksOpen ? 'chev chev--open' : 'chev'
                          }
                        />
                      </button>
                    </div>

                    <div className="panel__collapsible-body">
                      <div className="tasks-manager-grid">
                        <form
                          className="stack"
                          onSubmit={handleAddTask}
                          noValidate
                          id="instructor-add-task-form"
                        >
                          <div className="field">
                            <label htmlFor="new-task-title">Task title</label>
                            <input
                              id="new-task-title"
                              type="text"
                              className={
                                taskTitleError ? 'input input--error' : 'input'
                              }
                              placeholder="e.g. Create /users endpoint and return JSON"
                              value={taskTitle}
                              onChange={(e) => {
                                setTaskTitle(e.target.value)
                                if (taskTitleError) setTaskTitleError(null)
                              }}
                              aria-invalid={Boolean(taskTitleError)}
                              aria-describedby={
                                taskTitleError
                                  ? 'new-task-title-error'
                                  : undefined
                              }
                              maxLength={200}
                              disabled={isAddingTask}
                              required
                            />
                            {taskTitleError && (
                              <p
                                id="new-task-title-error"
                                className="field__error"
                                role="alert"
                              >
                                {taskTitleError}
                              </p>
                            )}
                          </div>
                          <div className="field">
                            <label htmlFor="new-task-instructions">
                              <span>Instructions</span>
                              <span className="field__optional">Optional</span>
                            </label>
                            <textarea
                              id="new-task-instructions"
                              className="textarea"
                              placeholder="Commands, expected output, or hints"
                              value={taskInstructions}
                              onChange={(e) =>
                                setTaskInstructions(e.target.value)
                              }
                              maxLength={10000}
                              disabled={isAddingTask}
                            />
                          </div>
                          <div>
                            <button
                              type="submit"
                              id="instructor-add-task-btn"
                              className="btn btn--subtle btn--sm"
                              disabled={isAddingTask}
                            >
                              {isAddingTask ? 'Publishing…' : 'Publish task'}
                            </button>
                          </div>
                        </form>

                        {tasks.length === 0 ? (
                          <div className="empty-state">
                            <span
                              className="empty-state__icon"
                              aria-hidden="true"
                            >
                              <IconClipboard size={20} />
                            </span>
                            <p className="empty-state__title">No tasks yet</p>
                            <p className="empty-state__desc">
                              Add your first workshop step and learners will see
                              it right away.
                            </p>
                          </div>
                        ) : (
                          <div className="stack stack--sm">
                            {tasks.map((task, idx) => (
                              <div key={task.id} className="row-item">
                                <div className="row-item__top">
                                  <div className="snapshot-item__title-wrap">
                                    <span className="step-num-inline tabular">
                                      {String(idx + 1).padStart(2, '0')}
                                    </span>
                                    <span className="row-item__title">
                                      {task.title}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    className="btn-text btn-text--danger"
                                    disabled={busyKey === `del-task-${task.id}`}
                                    onClick={() =>
                                      void handleDeleteTask(task.id)
                                    }
                                  >
                                    {busyKey === `del-task-${task.id}`
                                      ? 'Removing…'
                                      : 'Delete'}
                                  </button>
                                </div>
                                {task.instructions && (
                                  <p className="row-item__body">
                                    {task.instructions}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {activeTab === 'help' && (
                <section
                  className="panel"
                  aria-labelledby="instructor-help-heading"
                >
                  <div className="panel__header">
                    <div>
                      <h2 id="instructor-help-heading" className="panel__title">
                        Help queue ({helpRequests.length})
                      </h2>
                      <p className="panel__subtitle">
                        Claim requests, ask for read-only access, or mark them
                        resolved.
                      </p>
                    </div>
                    <StatusBadge
                      tone={openHelpCount > 0 ? 'warning' : 'neutral'}
                    >
                      {openHelpCount} open · {claimedHelpCount} claimed
                    </StatusBadge>
                  </div>

                  {helpRequests.length === 0 ? (
                    <div className="empty-state">
                      <span className="empty-state__icon" aria-hidden="true">
                        <IconChatBubble size={20} />
                      </span>
                      <p className="empty-state__title">Help queue is clear</p>
                      <p className="empty-state__desc">
                        When a participant asks for a hand, their request shows
                        up here.
                      </p>
                      <button
                        type="button"
                        className="btn btn--subtle btn--sm"
                        onClick={() => setActiveTab('overview')}
                      >
                        Back to class progress
                      </button>
                    </div>
                  ) : (
                    <div className="stack stack--sm">
                      {helpRequests.map((hr) => {
                        const latestGrant =
                          latestGrantByParticipant[hr.participant_id] ?? null
                        const grantActive =
                          latestGrant !== null &&
                          isPermissionGrantCurrentlyActive(
                            latestGrant,
                            effectiveNowMs,
                          )

                        return (
                          <div
                            key={hr.id}
                            className={
                              hr.status === 'open'
                                ? 'row-item row-item--attention'
                                : 'row-item'
                            }
                          >
                            <div className="row-item__top">
                              <div className="cell-actions">
                                <span
                                  className="help-row__author"
                                  title={hr.participant_id}
                                >
                                  {resolveUserName(hr.participant_id)}
                                </span>
                                <StatusBadge
                                  tone={helpStatusTone(hr.status)}
                                  dot={hr.status === 'resolved'}
                                >
                                  {hr.status}
                                </StatusBadge>
                                {hr.task_id && (
                                  <StatusBadge tone="neutral">
                                    {taskTitleById[hr.task_id] ??
                                      shortId(hr.task_id)}
                                  </StatusBadge>
                                )}
                              </div>
                              <span className="timestamp-text mono-text">
                                {formatClockTime(hr.created_at)}
                              </span>
                            </div>

                            <p className="row-item__body">{hr.message}</p>

                            <div className="cell-actions">
                              {hr.status === 'open' && (
                                <button
                                  type="button"
                                  className="btn btn--subtle btn--sm"
                                  disabled={busyKey === `claim-${hr.id}`}
                                  onClick={() => void handleClaimHelp(hr.id)}
                                >
                                  {busyKey === `claim-${hr.id}`
                                    ? 'Claiming…'
                                    : 'Claim'}
                                </button>
                              )}

                              {grantActive && latestGrant ? (
                                <button
                                  type="button"
                                  className="btn-text btn-text--amber"
                                  onClick={() =>
                                    handleInspectGrant(latestGrant.id)
                                  }
                                >
                                  <IconClock size={14} />
                                  <span>Open view</span>
                                  <span className="mono-text">
                                    {formatCountdown(
                                      latestGrant.expires_at,
                                      effectiveNowMs,
                                    )}
                                  </span>
                                </button>
                              ) : latestGrant?.status === 'requested' ? (
                                <StatusBadge tone="warning">
                                  Permission pending
                                </StatusBadge>
                              ) : (
                                hr.status !== 'resolved' && (
                                  <button
                                    type="button"
                                    className="btn-text"
                                    disabled={
                                      selectedSession.status !== 'active' ||
                                      busyKey === `perm-${hr.participant_id}`
                                    }
                                    onClick={() =>
                                      void handleRequestPermission(
                                        hr.participant_id,
                                      )
                                    }
                                  >
                                    Request read-only
                                  </button>
                                )
                              )}

                              {hr.status !== 'resolved' && (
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
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              )}

              {activeTab === 'permissions' && (
                <div className="dashboard-grid dashboard-grid--two">
                  <section
                    className="panel"
                    aria-labelledby="instructor-grants-heading"
                  >
                    <div className="panel__header">
                      <div>
                        <h2
                          id="instructor-grants-heading"
                          className="panel__title"
                        >
                          Permission grants ({grants.length})
                        </h2>
                        <p className="panel__subtitle">
                          Timed 15-minute read-only grants approved by learners.
                        </p>
                      </div>
                    </div>

                    {grants.length === 0 ? (
                      <div className="empty-state">
                        <span className="empty-state__icon" aria-hidden="true">
                          <IconShield size={20} />
                        </span>
                        <p className="empty-state__title">
                          No permission requests yet
                        </p>
                        <p className="empty-state__desc">
                          Request read-only access from any participant row in
                          Progress or Help.
                        </p>
                        <button
                          type="button"
                          className="btn btn--subtle btn--sm"
                          onClick={() => setActiveTab('overview')}
                        >
                          View class progress
                        </button>
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table className="data-table responsive-table">
                          <thead>
                            <tr>
                              <th>Participant</th>
                              <th>Status</th>
                              <th>Time</th>
                              <th>Action</th>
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
                                    className="cell-primary"
                                    data-label="Participant"
                                    title={grant.participant_id}
                                  >
                                    {resolveUserName(grant.participant_id)}
                                  </td>
                                  <td data-label="Status">
                                    <StatusBadge
                                      tone={grantStatusTone(displayStatus)}
                                      dot={displayStatus === 'approved'}
                                    >
                                      {displayStatus}
                                    </StatusBadge>
                                  </td>
                                  <td
                                    className="cell-mono tabular"
                                    data-label="Time"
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
                                      formatClockTime(grant.requested_at)
                                    )}
                                  </td>
                                  <td data-label="Action">
                                    {active ? (
                                      <button
                                        type="button"
                                        className="btn-text btn-text--amber"
                                        onClick={() =>
                                          handleInspectGrant(grant.id)
                                        }
                                      >
                                        Open view
                                      </button>
                                    ) : (
                                      <span className="muted-copy">
                                        {formatGrantScope(grant.scope)}
                                      </span>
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

                  <section
                    className="panel"
                    aria-labelledby="instructor-audit-heading"
                  >
                    <div className="panel__header">
                      <div>
                        <h2
                          id="instructor-audit-heading"
                          className="panel__title"
                        >
                          Session audit log ({auditLog.length})
                        </h2>
                        <p className="panel__subtitle">
                          Immutable record of session events and permission
                          decisions.
                        </p>
                      </div>
                    </div>

                    {auditLog.length === 0 ? (
                      <div className="empty-state">
                        <span className="empty-state__icon" aria-hidden="true">
                          <IconClipboard size={20} />
                        </span>
                        <p className="empty-state__title">
                          No audit entries yet
                        </p>
                        <p className="empty-state__desc">
                          Session joins, help requests, and permission actions
                          are recorded here automatically.
                        </p>
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table className="data-table responsive-table">
                          <thead>
                            <tr>
                              <th>Time</th>
                              <th>Event</th>
                              <th>Actor</th>
                              <th>Target</th>
                            </tr>
                          </thead>
                          <tbody>
                            {auditLog.map((entry) => (
                              <tr key={entry.id}>
                                <td
                                  className="cell-mono tabular"
                                  data-label="Time"
                                >
                                  {formatClockTime(entry.created_at)}
                                </td>
                                <td
                                  className="cell-primary"
                                  data-label="Event"
                                >
                                  {entry.action}
                                </td>
                                <td
                                  data-label="Actor"
                                  title={entry.actor_id}
                                >
                                  {resolveUserName(entry.actor_id)}
                                </td>
                                <td
                                  data-label="Target"
                                  title={entry.target_id ?? undefined}
                                >
                                  {formatAuditTarget(entry)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </>
      )}

      <WorkspaceBoundaryPanel
        role="instructor"
        permissionState={boundaryPermissionState}
        activeSnapshot={inspectedSnapshot}
        nowMs={effectiveNowMs}
        onCloseSnapshot={() => {
          if (resolvedInspectedGrantId) {
            setDismissedGrantId(resolvedInspectedGrantId)
          }
          setInspectedGrant(null)
        }}
      />

      {!createFormVisible && (
        <div className="mobile-sticky-bar">
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={() => {
              setShowCreateForm(true)
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
          >
            <IconPlus size={17} />
            New session
          </button>
        </div>
      )}
    </div>
  )
}
