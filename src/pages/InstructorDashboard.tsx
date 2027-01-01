import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  IconCalendar,
  IconChatBubble,
  IconCheck,
  IconChevronDown,
  IconClipboard,
  IconClock,
  IconCodeBadge,
  IconCopy,
  IconPlus,
  IconRefresh,
  IconSend,
  IconSessions,
  IconShield,
  IconTerminal,
  IconUsers,
} from '../components/Icons'
import { SessionMeetCard } from '../components/SessionMeetCard'
import { IconSwap } from '../components/IconSwap'
import { OdometerCount } from '../components/OdometerCount'
import { StatusBadge, type BadgeTone } from '../components/StatusBadge'
import { getRowStaggerStyle } from '../lib/motion'
import type {
  AssistanceNoteRow,
  AuditLogRow,
  HelpRequestRow,
  PermissionGrantRow,
  PracticeTerminalLogRow,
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
  formatShortDateTime,
  formatUserLabel,
  isPresenceOnline,
  shortId,
} from '../lib/format'
import {
  claimHelpRequest,
  listSessionAssistanceNotes,
  listSessionHelpRequests,
  resolveHelpRequest,
  sendAssistanceNote,
  sortHelpRequestsForQueue,
} from '../lib/help'
import {
  GOOGLE_MEET_CREATE_URL,
  validateAndNormalizeMeetUrl,
} from '../lib/meet'
import {
  isPermissionGrantCurrentlyActive,
  listSessionAuditLog,
  listSessionPermissionGrants,
  requestPermission,
} from '../lib/permissions'
import { errorResult, okResult, type DataResult } from '../lib/postgrest'
import { listPracticeTerminalLogs } from '../lib/practiceTerminal'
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
import { resolveTaskAutoCheckRule } from '../workspace/practiceAutoCheck'
import type {
  WorkspaceAssistanceSnapshot,
  WorkspacePermissionState,
} from '../workspace/types'
import { WorkspaceBoundaryPanel } from '../workspace/WorkspaceBoundaryPanel'
import type { AppNavSection, DashboardNavBadges } from './ProtectedAppShell'

interface InstructorDashboardProps {
  currentUserId: string
  currentUserName: string
  currentUserEmail: string | null
  sessions: readonly PublicSession[]
  selectedSession: PublicSession | null
  activeSection: AppNavSection
  onSelectSection: (section: AppNavSection) => void
  onSelectSession: (sessionId: string) => void
  onSessionsChanged: () => Promise<void>
  onBadgeSummary: (badges: DashboardNavBadges) => void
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
  assistanceNotes: AssistanceNoteRow[]
  terminalLogs: PracticeTerminalLogRow[]
}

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

function compareIsoDesc(a: string, b: string): number {
  const aMs = Date.parse(a)
  const bMs = Date.parse(b)
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
    return bMs - aMs
  }
  return b.localeCompare(a)
}

export function InstructorDashboard({
  currentUserId,
  currentUserName,
  currentUserEmail,
  sessions,
  selectedSession,
  activeSection,
  onSelectSection,
  onSelectSession,
  onSessionsChanged,
  onBadgeSummary,
  oneTimeJoinCode,
  onStoreJoinCode,
  onDismissJoinCode,
}: InstructorDashboardProps) {
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newMeetUrl, setNewMeetUrl] = useState('')
  const [sessionTitleError, setSessionTitleError] = useState<string | null>(null)
  const [newMeetUrlError, setNewMeetUrlError] = useState<string | null>(null)
  const [isCreatingSession, setIsCreatingSession] = useState(false)

  const [taskTitle, setTaskTitle] = useState('')
  const [taskInstructions, setTaskInstructions] = useState('')
  const [taskCheckCommand, setTaskCheckCommand] = useState('')
  const [taskTitleError, setTaskTitleError] = useState<string | null>(null)
  const [isAddingTask, setIsAddingTask] = useState(false)

  const [noteComposerHelpId, setNoteComposerHelpId] = useState<string | null>(
    null,
  )
  const [helpNoteDrafts, setHelpNoteDrafts] = useState<Record<string, string>>(
    {},
  )
  const [helpNoteError, setHelpNoteError] = useState<string | null>(null)

  const [expandedParticipants, setExpandedParticipants] = useState<
    Record<string, boolean>
  >({})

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

    const [
      membersRes,
      tasksRes,
      helpRes,
      grantsRes,
      auditRes,
      notesRes,
      terminalLogsRes,
    ] = await Promise.all([
      listSessionMembers(sessionId),
      listSessionTasks(sessionId),
      listSessionHelpRequests(sessionId),
      listSessionPermissionGrants(sessionId),
      listSessionAuditLog(sessionId, { limit: 60 }),
      listSessionAssistanceNotes(sessionId),
      listPracticeTerminalLogs(sessionId, { limit: 120 }),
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
    const assistanceNotes = notesRes.ok ? notesRes.data : []
    const terminalLogs = terminalLogsRes.ok ? terminalLogsRes.data : []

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
      assistanceNotes,
      terminalLogs,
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
    () => sortHelpRequestsForQueue(bundle?.helpRequests ?? []),
    [bundle?.helpRequests],
  )
  const assistanceNotes = useMemo(
    () => bundle?.assistanceNotes ?? [],
    [bundle?.assistanceNotes],
  )
  const terminalLogs = useMemo(
    () => bundle?.terminalLogs ?? [],
    [bundle?.terminalLogs],
  )
  const activeHelpQueuePositionById = useMemo(() => {
    const map: Record<string, number> = {}
    let pos = 0
    for (const hr of helpRequests) {
      if (hr.status !== 'resolved') {
        pos += 1
        map[hr.id] = pos
      }
    }
    return map
  }, [helpRequests])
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
      if (!existing || compareIsoDesc(row.updated_at, existing.updated_at) <= 0) {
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

  const activeSessionsCount = useMemo(
    () => sessions.filter((s) => s.status === 'active').length,
    [sessions],
  )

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

  useEffect(() => {
    onBadgeSummary({
      openHelpCount,
      pendingGrantsCount: pendingGrantsCount + activeGrants.length,
    })
  }, [activeGrants.length, onBadgeSummary, openHelpCount, pendingGrantsCount])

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
      terminalLogs: terminalLogs.filter(
        (log) => log.participant_id === grant.participant_id,
      ),
      assistanceNotes: assistanceNotes.filter(
        (note) => note.participant_id === grant.participant_id,
      ),
    }
  }, [
    assistanceNotes,
    grants,
    helpRequests,
    progressByUser,
    resolvedInspectedGrantId,
    resolveUserName,
    tasks,
    terminalLogs,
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
    setNewMeetUrlError(null)

    const trimmedTitle = newTitle.trim()
    if (!trimmedTitle) {
      setSessionTitleError('Enter a workshop title to create a session.')
      return
    }

    const meetValidation = validateAndNormalizeMeetUrl(newMeetUrl)
    if (!meetValidation.ok) {
      setNewMeetUrlError(meetValidation.error)
      return
    }

    setIsCreatingSession(true)
    const res = await createSession({
      title: trimmedTitle,
      description: newDescription.trim(),
      meetUrl: meetValidation.url,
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
    setNewMeetUrl('')
    setShowCreateForm(false)
    if (res.data.meet_url_error) {
      setActionError(
        `Session "${res.data.title}" was created (save the join code below), but the Google Meet link could not be saved: ${res.data.meet_url_error}`,
      )
    } else {
      setActionSuccess(
        `Session "${res.data.title}" created. Share the one-time join code below.`,
      )
    }
    await onSessionsChanged()
  }

  const handleSaveMeetUrl = async (
    nextUrl: string | null,
  ): Promise<{ ok: boolean; error?: string | null }> => {
    if (!selectedSession) {
      return { ok: false, error: 'Select a session first.' }
    }
    setActionError(null)
    setActionSuccess(null)
    const res = await updateSession(selectedSession.id, { meet_url: nextUrl })
    if (!res.ok) {
      setActionError(res.error)
      return { ok: false, error: res.error }
    }
    setActionSuccess(
      nextUrl
        ? 'Google Meet link saved. Participants can now open it in a new tab.'
        : 'Google Meet link removed from this session.',
    )
    await onSessionsChanged()
    return { ok: true }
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
      checkCommand: taskCheckCommand.trim(),
      sortOrder: tasks.length,
    })
    setIsAddingTask(false)

    if (!res.ok) {
      setActionError(res.error)
      return
    }

    setTaskTitle('')
    setTaskInstructions('')
    setTaskCheckCommand('')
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

  const handleSendAssistanceNote = async (params: {
    participantId: string
    body: string
    taskId?: string | null
    helpRequestId?: string | null
  }): Promise<boolean> => {
    if (!sessionId) return false
    setActionError(null)
    setActionSuccess(null)
    setBusyKey('send-note')
    const res = await sendAssistanceNote({
      sessionId,
      participantId: params.participantId,
      body: params.body,
      taskId: params.taskId ?? null,
      helpRequestId: params.helpRequestId ?? null,
    })
    setBusyKey(null)
    if (!res.ok) {
      setActionError(res.error)
      return false
    }
    setActionSuccess(
      `Assistance note sent to ${resolveUserName(params.participantId)}'s workspace.`,
    )
    await poll.refresh()
    return true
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

  const firstName = getFirstName(currentUserName)
  const createFormVisible =
    showCreateForm || (sessions.length === 0 && activeSection === 'sessions')

  const renderCreateSessionPanel = () => (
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
            Start a live session
          </h2>
          <p className="panel__subtitle">
            Generates a single-use join code active for 8 hours.
          </p>
        </div>
        {sessions.length > 0 && (
          <button
            type="button"
            className="btn-text"
            onClick={() => setShowCreateForm(false)}
          >
            Close
          </button>
        )}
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
              className={sessionTitleError ? 'input input--error' : 'input'}
              placeholder="e.g. Cloud Fundamentals with AWS"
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
                Shown to participants when they join with your code.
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
              placeholder="Lab goal, starter repo, or environment notes"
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

        <div className="field">
          <label htmlFor="new-session-meet-url">
            <span>Google Meet link</span>
            <a
              href={GOOGLE_MEET_CREATE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="field__optional meet-strip__helper-link"
            >
              Optional · Create Meet room in new tab ↗
            </a>
          </label>
          <input
            id="new-session-meet-url"
            type="url"
            className={newMeetUrlError ? 'input input--error' : 'input'}
            placeholder="https://meet.google.com/abc-defg-hij"
            value={newMeetUrl}
            onChange={(e) => {
              setNewMeetUrl(e.target.value)
              if (newMeetUrlError) setNewMeetUrlError(null)
            }}
            aria-invalid={Boolean(newMeetUrlError)}
            aria-describedby={
              newMeetUrlError
                ? 'new-session-meet-url-error'
                : 'new-session-meet-url-help'
            }
            maxLength={500}
            disabled={isCreatingSession}
          />
          {newMeetUrlError ? (
            <p
              id="new-session-meet-url-error"
              className="field__error"
              role="alert"
            >
              {newMeetUrlError}
            </p>
          ) : (
            <p id="new-session-meet-url-help" className="field__helper">
              External Google Meet link only — opens in a new tab for learners
              (no embedded video or remote control).
            </p>
          )}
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
  )

  const renderSessionCards = (maxItems?: number) => {
    const displayed = maxItems ? sessions.slice(0, maxItems) : sessions
    if (displayed.length === 0) {
      return (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <IconSessions size={20} />
          </span>
          <p className="empty-state__title">No sessions created yet</p>
          <p className="empty-state__desc">
            Start a session to generate a workshop join code and publish tasks.
          </p>
          {!showCreateForm && (
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => setShowCreateForm(true)}
            >
              <IconPlus size={15} />
              Start a Session
            </button>
          )}
        </div>
      )
    }

    return (
      <div className="session-card-list" role="list">
        {displayed.map((session) => {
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
                onClick={() => onSelectSession(session.id)}
              >
                <span className="session-card__icon" aria-hidden="true">
                  <IconCodeBadge size={18} />
                </span>
                <span className="session-card__info">
                  <span className="session-card__title">{session.title}</span>
                  <span className="session-card__sub">
                    {session.description?.trim()
                      ? session.description
                      : `Hosted by ${currentUserName}`}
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
    <div className="stack stack--lg" id="instructor-dashboard">
      {/* Greeting Banner on Home */}
      {activeSection === 'home' ? (
        <section className="greeting-banner" aria-labelledby="greeting-heading">
          <div className="greeting-banner__motif" aria-hidden="true" />
          <div className="greeting-banner__content">
            <h1 id="greeting-heading" className="greeting-banner__title">
              {getTimeGreeting()}, {firstName}.
            </h1>
            <p className="greeting-banner__subtitle">
              {selectedSession
                ? `Managing "${selectedSession.title}" · ${onlineParticipantsCount} of ${participants.length} learners active now.`
                : 'Ready to teach, guide learners, and run a hands-on workshop today?'}
            </p>
            <div className="greeting-banner__actions">
              {!showCreateForm ? (
                <button
                  type="button"
                  id="instructor-toggle-create-btn"
                  className="btn btn--primary"
                  onClick={() => setShowCreateForm(true)}
                >
                  <IconPlus size={16} />
                  Start a Session
                </button>
              ) : (
                <button
                  type="button"
                  id="instructor-toggle-create-btn"
                  className="btn btn--subtle"
                  onClick={() => setShowCreateForm(false)}
                >
                  Close form
                </button>
              )}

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
            </div>
          </div>
        </section>
      ) : (
        <div className="console-header">
          <div className="console-header__copy">
            <h1 className="console-header__title">
              {activeSection === 'sessions'
                ? 'Sessions & Tasks'
                : activeSection === 'help'
                  ? 'Help Queue'
                  : 'Permissions & Audit Log'}
            </h1>
            <p className="console-header__desc">
              {selectedSession
                ? `Active room: ${selectedSession.title}`
                : 'Select or start a session to manage tasks, help requests, and permissions.'}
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
                className="btn btn--danger btn--sm"
                onClick={() => void handleEndSession()}
                disabled={busyKey === `end-${selectedSession.id}`}
              >
                {busyKey === `end-${selectedSession.id}`
                  ? 'Ending…'
                  : 'End Session'}
              </button>
            )}
            {activeSection === 'sessions' && !createFormVisible && (
              <button
                type="button"
                id="instructor-toggle-create-btn"
                className="btn btn--primary btn--sm"
                onClick={() => setShowCreateForm(true)}
              >
                <IconPlus size={16} />
                Start a Session
              </button>
            )}
          </div>
        </div>
      )}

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

      {createFormVisible && renderCreateSessionPanel()}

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
              <IconSwap
                active={copiedCode}
                size={15}
                defaultIcon={<IconCopy size={15} />}
                activeIcon={<IconCheck size={15} />}
              />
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

      {selectedSession &&
        (activeSection === 'home' || activeSection === 'sessions') && (
          <SessionMeetCard
            key={selectedSession.id}
            role="instructor"
            sessionActive={selectedSession.status === 'active'}
            meetUrl={selectedSession.meet_url}
            onSaveMeetUrl={handleSaveMeetUrl}
          />
        )}

      {/* Active read-only permission countdown banner whenever a grant is live */}
      {selectedSession && activeGrants.length > 0 && !inspectedSnapshot && (
        <section className="permission-banner" role="status">
          <div className="permission-banner__main">
            <span className="consent-icon-wrap" aria-hidden="true">
              <IconShield size={18} />
            </span>
            <div className="permission-banner__copy">
              <h2 className="permission-banner__title">
                Read-only access active ·{' '}
                {resolveUserName(activeGrants[0].participant_id)}
              </h2>
              <p className="permission-banner__meta">
                Task statuses, notes &amp; simulated practice terminal log
                shared with learner consent
              </p>
            </div>
          </div>
          <div className="permission-banner__right">
            <span className="countdown-pill mono-text">
              <IconClock size={14} />
              {formatCountdown(activeGrants[0].expires_at, effectiveNowMs)} left
            </span>
            <button
              type="button"
              className="btn btn--subtle btn--sm"
              onClick={() => handleInspectGrant(activeGrants[0].id)}
            >
              Inspect view
            </button>
          </div>
        </section>
      )}

      {/* HOME SECTION */}
      {activeSection === 'home' && (
        <>
          {/* 4 real summary cards — zero inflated metrics */}
          <div className="kpi-strip" aria-label="Workspace summary">
            <button
              type="button"
              className="kpi-cell kpi-cell--interactive"
              onClick={() => onSelectSection('sessions')}
            >
              <span className="kpi-cell__icon" aria-hidden="true">
                <IconSessions size={16} />
              </span>
              <span className="kpi-cell__label">Hosted Sessions</span>
              <span className="kpi-cell__value tabular">
                <OdometerCount value={sessions.length} />
              </span>
              <span className="kpi-cell__sub tabular">
                {activeSessionsCount} live now
              </span>
            </button>

            <div className="kpi-cell">
              <span className="kpi-cell__icon" aria-hidden="true">
                <IconUsers size={16} />
              </span>
              <span className="kpi-cell__label">Active Participants</span>
              <span className="kpi-cell__value tabular">
                <OdometerCount value={onlineParticipantsCount} />
              </span>
              <span className="kpi-cell__sub tabular">
                {participants.length} joined in selected
              </span>
            </div>

            <button
              type="button"
              className="kpi-cell kpi-cell--interactive"
              onClick={() => onSelectSection('help')}
            >
              <span className="kpi-cell__icon" aria-hidden="true">
                <IconChatBubble size={16} />
              </span>
              <span className="kpi-cell__label">Open Help Queue</span>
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
                {claimedHelpCount} claimed · {helpRequests.length} total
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
                  activeGrants.length > 0
                    ? 'kpi-cell__value kpi-cell__value--accent tabular'
                    : 'kpi-cell__value tabular'
                }
              >
                <OdometerCount value={activeGrants.length} />
              </span>
              <span className="kpi-cell__sub">
                {activeGrants.length === 1 ? (
                  <span className="mono-text">
                    {formatCountdown(activeGrants[0].expires_at, effectiveNowMs)}{' '}
                    left
                  </span>
                ) : pendingGrantsCount > 0 ? (
                  `${pendingGrantsCount} awaiting approval`
                ) : (
                  '15 min · learner-approved'
                )}
              </span>
            </button>
          </div>

          {/* Sessions preview section */}
          <section className="panel" aria-labelledby="home-sessions-heading">
            <div className="panel__header">
              <div>
                <h2 id="home-sessions-heading" className="panel__title">
                  Your Sessions
                </h2>
                <p className="panel__subtitle">
                  Select any workshop to view participant progress and manage
                  tasks.
                </p>
              </div>
              {sessions.length > 0 && (
                <button
                  type="button"
                  className="btn-text"
                  onClick={() => onSelectSection('sessions')}
                >
                  Manage tasks &amp; all ({sessions.length})
                </button>
              )}
            </div>
            {renderSessionCards(4)}
          </section>

          {/* Participant Progress Rows for Selected Session */}
          {selectedSession && (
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
                    Participant Progress · {selectedSession.title}
                  </h2>
                  <p className="panel__subtitle">
                    {onlineParticipantsCount} of {participants.length} active ·{' '}
                    {tasks.length} published{' '}
                    {tasks.length === 1 ? 'task' : 'tasks'} · syncs every 4s
                  </p>
                </div>
                <div className="cell-actions">
                  {participants.length > 0 && (
                    <StatusBadge tone="ready" dot>
                      {onlineParticipantsCount} online
                    </StatusBadge>
                  )}
                  <button
                    type="button"
                    className="btn btn--subtle btn--sm"
                    onClick={() => onSelectSection('sessions')}
                  >
                    Manage tasks
                  </button>
                  {selectedSession.status === 'active' && (
                    <button
                      type="button"
                      id="instructor-end-session-btn"
                      className="btn btn--danger btn--sm"
                      onClick={() => void handleEndSession()}
                      disabled={busyKey === `end-${selectedSession.id}`}
                    >
                      {busyKey === `end-${selectedSession.id}`
                        ? 'Ending…'
                        : 'End Session'}
                    </button>
                  )}
                </div>
              </div>

              {poll.isLoading && !bundle ? (
                <div className="skeleton-stack" role="status">
                  <div className="skeleton-row" />
                  <div className="skeleton-row" />
                  <div className="skeleton-row" />
                </div>
              ) : participants.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-state__icon" aria-hidden="true">
                    <IconUsers size={20} />
                  </span>
                  <p className="empty-state__title">Waiting for participants</p>
                  <p className="empty-state__desc">
                    Share your session join code. Learner presence, checklist
                    progress, and notes appear here automatically.
                  </p>
                </div>
              ) : (
                <div className="roster-table" role="list">
                  <div className="roster-table__head" aria-hidden="true">
                    <span>Participant</span>
                    <span>Progress</span>
                    <span>Status</span>
                    <span>Latest note</span>
                    <span className="roster-table__head-right">Access</span>
                  </div>

                  {participants.map((member, memberIdx) => {
                    const online = isPresenceOnline(
                      member.last_seen_at,
                      effectiveNowMs,
                    )
                    const userProgress = progressByUser[member.user_id] ?? {}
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
                    const participantName = resolveUserName(member.user_id)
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

                    const sortedUserTaskRows = tasks
                      .map((t) => userProgress[t.id])
                      .filter((r): r is TaskProgressRow => Boolean(r))
                      .sort((a, b) => compareIsoDesc(a.updated_at, b.updated_at))
                    const stuckWithNote = sortedUserTaskRows.find(
                      (r) => r.status === 'stuck' && r.note?.trim(),
                    )
                    const latestWithNote = sortedUserTaskRows.find((r) =>
                      r.note?.trim(),
                    )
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
                        style={getRowStaggerStyle(memberIdx)}
                        className={
                          stuckCount > 0
                            ? 'roster-row roster-row--attention stagger-row'
                            : 'roster-row stagger-row'
                        }
                        role="listitem"
                      >
                        <div className="roster-row__main">
                          <div className="roster-cell-person">
                            <span
                              className={
                                stuckCount > 0
                                  ? 'avatar-circle avatar-circle--accent'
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

                          <div className="roster-cell-progress">
                            <div className="progress-bar" aria-hidden="true">
                              <div
                                className="progress-bar__fill"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="progress-fraction tabular">
                              {doneCount}/{tasks.length}
                            </span>
                          </div>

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

                          <div className="roster-cell-note">
                            {featuredNote ? (
                              <span title={featuredNote}>{featuredNote}</span>
                            ) : (
                              <span className="muted-dash">—</span>
                            )}
                          </div>

                          <div className="roster-cell-actions">
                            {grantActive && latestGrant ? (
                              <button
                                type="button"
                                className="btn-text btn-text--accent"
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
                              <StatusBadge tone="warning">Pending</StatusBadge>
                            ) : (
                              <button
                                type="button"
                                className="btn-text"
                                disabled={
                                  selectedSession.status !== 'active' ||
                                  busyKey === `perm-${member.user_id}`
                                }
                                onClick={() =>
                                  void handleRequestPermission(member.user_id)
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
                                  toggleParticipantExpanded(member.user_id)
                                }
                              >
                                <span>Steps</span>
                                <IconChevronDown
                                  size={14}
                                  className={
                                    isExpanded ? 'chev chev--open' : 'chev'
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
                              const noteText = progressRow?.note?.trim() ?? ''

                              return (
                                <div
                                  key={task.id}
                                  style={getRowStaggerStyle(idx)}
                                  className={
                                    status === 'stuck'
                                      ? 'snapshot-item snapshot-item--attention stagger-row'
                                      : 'snapshot-item stagger-row'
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
                                    <p className="task-note-text">{noteText}</p>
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
          )}
        </>
      )}

      {/* SESSIONS & TASKS SECTION */}
      {activeSection === 'sessions' && (
        <div className="stack stack--lg">
          <section className="panel" aria-labelledby="all-sessions-heading">
            <div className="panel__header">
              <div>
                <h2 id="all-sessions-heading" className="panel__title">
                  Hosted Sessions ({sessions.length})
                </h2>
                <p className="panel__subtitle">
                  Choose a session to publish or edit workshop tasks.
                </p>
              </div>
            </div>
            {renderSessionCards()}
          </section>

          {selectedSession && (
            <section
              className="panel"
              aria-labelledby="instructor-tasks-heading"
            >
              <div className="panel__header">
                <div>
                  <h2 id="instructor-tasks-heading" className="panel__title">
                    Tasks for {selectedSession.title} ({tasks.length})
                  </h2>
                  <p className="panel__subtitle">
                    Published steps appear immediately on every learner&apos;s
                    checklist.
                  </p>
                </div>
              </div>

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
                      placeholder="e.g. Generate a practice SSH key"
                      value={taskTitle}
                      onChange={(e) => {
                        setTaskTitle(e.target.value)
                        if (taskTitleError) setTaskTitleError(null)
                      }}
                      aria-invalid={Boolean(taskTitleError)}
                      aria-describedby={
                        taskTitleError ? 'new-task-title-error' : undefined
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
                      placeholder="Steps, commands (e.g. `ssh-keygen -t ed25519`), expected output, or hints"
                      value={taskInstructions}
                      onChange={(e) => setTaskInstructions(e.target.value)}
                      maxLength={10000}
                      disabled={isAddingTask}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="new-task-check-command">
                      <span>Practice terminal auto-check</span>
                      <span className="field__optional">Optional</span>
                    </label>
                    <input
                      id="new-task-check-command"
                      type="text"
                      className="input input--mono"
                      placeholder="e.g. ssh-keygen, ls -la, file:~/.ssh/id_ed25519.pub"
                      value={taskCheckCommand}
                      onChange={(e) => setTaskCheckCommand(e.target.value)}
                      maxLength={300}
                      disabled={isAddingTask}
                    />
                    <p className="field__helper">
                      Auto-marks this step done when a learner runs a matching
                      command or creates a virtual file in the simulated
                      practice terminal.
                    </p>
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
                    <span className="empty-state__icon" aria-hidden="true">
                      <IconClipboard size={20} />
                    </span>
                    <p className="empty-state__title">No tasks yet</p>
                    <p className="empty-state__desc">
                      Publish your first workshop step so learners can check it
                      off and leave notes.
                    </p>
                  </div>
                ) : (
                  <div className="stack stack--sm">
                    {tasks.map((task, idx) => {
                      const autoRule = resolveTaskAutoCheckRule(task)
                      return (
                        <div
                          key={task.id}
                          style={getRowStaggerStyle(idx)}
                          className="row-item stagger-row"
                        >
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
                              onClick={() => void handleDeleteTask(task.id)}
                            >
                              {busyKey === `del-task-${task.id}`
                                ? 'Removing…'
                                : 'Delete'}
                            </button>
                          </div>
                          {task.instructions && (
                            <p className="row-item__body">{task.instructions}</p>
                          )}
                          {autoRule && (
                            <div className="cell-actions">
                              <StatusBadge tone="neutral">
                                <IconTerminal size={12} />
                                <span>Auto-check: {autoRule.label}</span>
                              </StatusBadge>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* HELP QUEUE SECTION */}
      {activeSection === 'help' && (
        <section className="panel" aria-labelledby="instructor-help-heading">
          <div className="panel__header">
            <div>
              <h2 id="instructor-help-heading" className="panel__title">
                Help Queue ({helpRequests.length})
              </h2>
              <p className="panel__subtitle">
                Ordered live in FIFO queue order (claimed first, then oldest
                open request first). Claim requests, send assistance notes to
                the participant&apos;s workspace, or request timed read-only
                access.
              </p>
            </div>
            <StatusBadge tone={openHelpCount > 0 ? 'warning' : 'neutral'}>
              {openHelpCount} open · {claimedHelpCount} claimed
            </StatusBadge>
          </div>

          {!selectedSession ? (
            <div className="empty-state">
              <span className="empty-state__icon" aria-hidden="true">
                <IconChatBubble size={20} />
              </span>
              <p className="empty-state__title">No active session selected</p>
              <p className="empty-state__desc">
                Start or select a session to view learner help requests.
              </p>
            </div>
          ) : helpRequests.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state__icon" aria-hidden="true">
                <IconChatBubble size={20} />
              </span>
              <p className="empty-state__title">Help queue is clear</p>
              <p className="empty-state__desc">
                When a participant requests assistance, it appears here in live
                queue order with their selected task.
              </p>
              <button
                type="button"
                className="btn btn--subtle btn--sm"
                onClick={() => onSelectSection('home')}
              >
                Back to Home
              </button>
            </div>
          ) : (
            <div className="stack stack--sm">
              {helpRequests.map((hr) => {
                const queuePosition = activeHelpQueuePositionById[hr.id] ?? null
                const totalActiveQueue = openHelpCount + claimedHelpCount
                const latestGrant =
                  latestGrantByParticipant[hr.participant_id] ?? null
                const grantActive =
                  latestGrant !== null &&
                  isPermissionGrantCurrentlyActive(latestGrant, effectiveNowMs)
                const linkedNotes = assistanceNotes.filter(
                  (n) =>
                    n.help_request_id === hr.id ||
                    (n.help_request_id === null &&
                      n.participant_id === hr.participant_id &&
                      (!hr.task_id || n.task_id === hr.task_id)),
                )
                const composerOpen = noteComposerHelpId === hr.id
                const draftNote = helpNoteDrafts[hr.id] ?? ''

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
                        {queuePosition !== null && (
                          <span
                            className="queue-pos-pill mono-text tabular"
                            title={`Queue position ${queuePosition} of ${totalActiveQueue}`}
                          >
                            #{queuePosition}
                            {totalActiveQueue > 1 ? ` / ${totalActiveQueue}` : ''}
                          </span>
                        )}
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
                            {taskTitleById[hr.task_id] ?? shortId(hr.task_id)}
                          </StatusBadge>
                        )}
                      </div>
                      <span className="timestamp-text mono-text">
                        {formatClockTime(hr.created_at)}
                      </span>
                    </div>

                    <p className="row-item__body">{hr.message}</p>

                    {linkedNotes.length > 0 && (
                      <div className="help-sent-notes">
                        <span className="help-sent-notes__label">
                          Assistance notes sent to learner ({linkedNotes.length})
                        </span>
                        {linkedNotes.slice(0, 3).map((note) => (
                          <div key={note.id} className="help-sent-note-item">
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

                    {composerOpen && (
                      <form
                        className="help-note-composer"
                        onSubmit={(e) => {
                          e.preventDefault()
                          void (async () => {
                            setHelpNoteError(null)
                            if (!draftNote.trim()) {
                              setHelpNoteError(
                                'Write a short assistance note before sending.',
                              )
                              return
                            }
                            const ok = await handleSendAssistanceNote({
                              participantId: hr.participant_id,
                              body: draftNote,
                              taskId: hr.task_id,
                              helpRequestId: hr.id,
                            })
                            if (ok) {
                              setHelpNoteDrafts((prev) => {
                                const next = { ...prev }
                                delete next[hr.id]
                                return next
                              })
                              setNoteComposerHelpId(null)
                            }
                          })()
                        }}
                        noValidate
                      >
                        <div className="field">
                          <label htmlFor={`help-note-input-${hr.id}`}>
                            Assistance note for{' '}
                            {resolveUserName(hr.participant_id)}
                          </label>
                          <textarea
                            id={`help-note-input-${hr.id}`}
                            className={
                              helpNoteError
                                ? 'textarea input--error'
                                : 'textarea'
                            }
                            placeholder="Share guidance or a command tip — it appears directly in the learner's workspace…"
                            value={draftNote}
                            onChange={(e) => {
                              setHelpNoteDrafts((prev) => ({
                                ...prev,
                                [hr.id]: e.target.value,
                              }))
                              if (helpNoteError) setHelpNoteError(null)
                            }}
                            aria-invalid={Boolean(helpNoteError)}
                            aria-describedby={
                              helpNoteError
                                ? `help-note-error-${hr.id}`
                                : undefined
                            }
                            maxLength={2000}
                            disabled={busyKey === 'send-note'}
                          />
                          {helpNoteError && (
                            <p
                              id={`help-note-error-${hr.id}`}
                              className="field__error"
                              role="alert"
                            >
                              {helpNoteError}
                            </p>
                          )}
                        </div>
                        <div className="cell-actions">
                          <button
                            type="submit"
                            className="btn btn--subtle btn--sm"
                            disabled={busyKey === 'send-note'}
                          >
                            <IconSend size={14} />
                            {busyKey === 'send-note'
                              ? 'Sending…'
                              : 'Send note to workspace'}
                          </button>
                          <button
                            type="button"
                            className="btn-text"
                            onClick={() => {
                              setNoteComposerHelpId(null)
                              setHelpNoteError(null)
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}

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

                      {selectedSession.status === 'active' && (
                        <button
                          type="button"
                          className="btn-text"
                          onClick={() => {
                            setHelpNoteError(null)
                            setNoteComposerHelpId((prev) =>
                              prev === hr.id ? null : hr.id,
                            )
                          }}
                        >
                          <IconSend size={13} />
                          <span>
                            {composerOpen
                              ? 'Close note'
                              : 'Send assistance note'}
                          </span>
                        </button>
                      )}

                      {grantActive && latestGrant ? (
                        <button
                          type="button"
                          className="btn-text btn-text--accent"
                          onClick={() => handleInspectGrant(latestGrant.id)}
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
                              void handleRequestPermission(hr.participant_id)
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

      {/* AUDIT & PERMISSIONS SECTION */}
      {activeSection === 'audit' && (
        <div className="dashboard-grid dashboard-grid--two">
          <section
            className="panel"
            aria-labelledby="instructor-grants-heading"
          >
            <div className="panel__header">
              <div>
                <h2 id="instructor-grants-heading" className="panel__title">
                  Permission Grants ({grants.length})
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
                <p className="empty-state__title">No permission requests yet</p>
                <p className="empty-state__desc">
                  Request read-only access from any participant row on Home or
                  in the Help Queue.
                </p>
                <button
                  type="button"
                  className="btn btn--subtle btn--sm"
                  onClick={() => onSelectSection('home')}
                >
                  View Participant Progress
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
                          <td className="cell-mono tabular" data-label="Time">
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
                                className="btn-text btn-text--accent"
                                onClick={() => handleInspectGrant(grant.id)}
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

          <section className="panel" aria-labelledby="instructor-audit-heading">
            <div className="panel__header">
              <div>
                <h2 id="instructor-audit-heading" className="panel__title">
                  Session Audit Log ({auditLog.length})
                </h2>
                <p className="panel__subtitle">
                  Immutable record of joins, help requests, and permission
                  transitions.
                </p>
              </div>
            </div>

            {auditLog.length === 0 ? (
              <div className="empty-state">
                <span className="empty-state__icon" aria-hidden="true">
                  <IconClipboard size={20} />
                </span>
                <p className="empty-state__title">No audit entries yet</p>
                <p className="empty-state__desc">
                  Session joins, help requests, and permission actions are
                  recorded here automatically.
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
                        <td className="cell-mono tabular" data-label="Time">
                          {formatClockTime(entry.created_at)}
                        </td>
                        <td className="cell-primary" data-label="Event">
                          {entry.action}
                        </td>
                        <td data-label="Actor" title={entry.actor_id}>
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

      {/* Workspace Boundary Panel (shows active read-only snapshot whenever inspecting, plus honest disclosure on Audit) */}
      {(inspectedSnapshot || activeSection === 'audit') && (
        <WorkspaceBoundaryPanel
          key={inspectedSnapshot?.participantId ?? 'none'}
          role="instructor"
          permissionState={boundaryPermissionState}
          activeSnapshot={inspectedSnapshot}
          nowMs={effectiveNowMs}
          onSendAssistanceNote={handleSendAssistanceNote}
          isSendingNote={busyKey === 'send-note'}
          onCloseSnapshot={() => {
            if (resolvedInspectedGrantId) {
              setDismissedGrantId(resolvedInspectedGrantId)
            }
            setInspectedGrant(null)
          }}
        />
      )}
    </div>
  )
}
