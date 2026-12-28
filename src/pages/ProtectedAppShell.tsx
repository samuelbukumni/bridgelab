import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BrandLogoMark } from '../components/Icons'
import { StatusBadge } from '../components/StatusBadge'
import {
  isAuthRetryableFetchError,
  signOutUser,
  useAuthSession,
} from '../lib/auth'
import {
  formatClockTime,
  formatShortDateTime,
  resolveUserDisplayName,
} from '../lib/format'
import { dataApiConfig } from '../lib/postgrest'
import { Link } from '../lib/router'
import { useRouter } from '../lib/router-context'
import {
  listMyMemberships,
  listMySessions,
  upsertOwnProfile,
  type PublicSession,
} from '../lib/sessions'
import { usePolling } from '../lib/usePolling'
import { WorkspaceProvider } from '../workspace/WorkspaceProvider'
import { InstructorDashboard } from './InstructorDashboard'
import { ParticipantDashboard } from './ParticipantDashboard'

type DashboardRoleView = 'instructor' | 'participant'

const JOIN_CODE_STORAGE_PREFIX = 'bridgelab:one-time-join-code:'
const PERSPECTIVE_STORAGE_PREFIX = 'bridgelab:perspective:'

function resolveRoleView(pathname: string): DashboardRoleView {
  if (pathname === '/app/participant') {
    return 'participant'
  }
  return 'instructor'
}

function readStoredPerspective(userId: string): DashboardRoleView | null {
  if (!userId || typeof window === 'undefined') return null
  try {
    const value = window.localStorage.getItem(
      `${PERSPECTIVE_STORAGE_PREFIX}${userId}`,
    )
    return value === 'instructor' || value === 'participant' ? value : null
  } catch {
    return null
  }
}

function writeStoredPerspective(userId: string, role: DashboardRoleView): void {
  if (!userId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${PERSPECTIVE_STORAGE_PREFIX}${userId}`, role)
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

function readStoredJoinCodes(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  try {
    const out: Record<string, string> = {}
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i)
      if (key?.startsWith(JOIN_CODE_STORAGE_PREFIX)) {
        const sessionId = key.slice(JOIN_CODE_STORAGE_PREFIX.length)
        const val = window.sessionStorage.getItem(key)
        if (sessionId && val) {
          out[sessionId] = val
        }
      }
    }
    return out
  } catch {
    return {}
  }
}

export function ProtectedAppShell() {
  const { data, isPending, likelySignedIn, error, refetch } = useAuthSession()
  const { pathname, navigate } = useRouter()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const [selectedInstructorSessionId, setSelectedInstructorSessionId] =
    useState<string | null>(null)
  const [selectedParticipantSessionId, setSelectedParticipantSessionId] =
    useState<string | null>(null)
  const [joinCodeBySessionId, setJoinCodeBySessionId] = useState<
    Record<string, string>
  >(readStoredJoinCodes)

  const profileSyncedUserIdRef = useRef<string | null>(null)
  const signingOutRef = useRef(false)

  const activeRole = resolveRoleView(pathname)
  const hasRetryableError = !data && isAuthRetryableFetchError(error)
  const isCheckingSession = isPending && likelySignedIn !== false
  const currentUserId = data?.user?.id ?? ''

  useEffect(() => {
    if (
      !signingOutRef.current &&
      !isCheckingSession &&
      !hasRetryableError &&
      !data
    ) {
      const nextParam = encodeURIComponent(pathname || '/app')
      navigate(`/sign-in?reason=auth-required&next=${nextParam}`, {
        replace: true,
      })
    }
  }, [data, hasRetryableError, isCheckingSession, navigate, pathname])

  // Ensure the signed-in user has an up-to-date profile row with display name from auth metadata
  useEffect(() => {
    if (!data?.user?.id || !dataApiConfig.isConfigured) return
    if (profileSyncedUserIdRef.current === data.user.id) return

    let cancelled = false
    const displayName = resolveUserDisplayName(data.user)
    if (!displayName) return

    void upsertOwnProfile(displayName, data.user.id).then((res) => {
      if (!cancelled && res.ok) {
        profileSyncedUserIdRef.current = data.user.id
      }
    })

    return () => {
      cancelled = true
    }
  }, [data?.user])

  // Resolve landing perspective on `/app`: prefer remembered per-user choice,
  // otherwise match the user's most recent membership (instructor vs participant).
  useEffect(() => {
    if (!currentUserId || pathname !== '/app') {
      return
    }

    const remembered = readStoredPerspective(currentUserId)
    if (remembered) {
      navigate(`/app/${remembered}`, { replace: true })
      return
    }

    if (!dataApiConfig.isConfigured) {
      navigate('/app/instructor', { replace: true })
      return
    }

    let cancelled = false

    void listMyMemberships(currentUserId).then((res) => {
      if (cancelled) return
      const latestRole: DashboardRoleView =
        res.ok && res.data[0]?.role === 'participant'
          ? 'participant'
          : 'instructor'
      navigate(`/app/${latestRole}`, { replace: true })
    })

    return () => {
      cancelled = true
    }
  }, [currentUserId, navigate, pathname])

  const sessionsPoll = usePolling<PublicSession[]>(
    useCallback(() => listMySessions(), []),
    {
      enabled: Boolean(currentUserId),
      intervalMs: 4000,
    },
  )

  const allSessions = useMemo(
    () => sessionsPoll.data ?? [],
    [sessionsPoll.data],
  )

  const instructorSessions = useMemo(
    () => allSessions.filter((s) => s.instructor_id === currentUserId),
    [allSessions, currentUserId],
  )

  const participantSessions = useMemo(
    () => allSessions.filter((s) => s.instructor_id !== currentUserId),
    [allSessions, currentUserId],
  )

  // Keep selected session IDs valid as sessions load/change
  const activeInstructorSession = useMemo(() => {
    if (selectedInstructorSessionId) {
      const match = instructorSessions.find(
        (s) => s.id === selectedInstructorSessionId,
      )
      if (match) return match
    }
    return (
      instructorSessions.find((s) => s.status === 'active') ??
      instructorSessions[0] ??
      null
    )
  }, [instructorSessions, selectedInstructorSessionId])

  const activeParticipantSession = useMemo(() => {
    if (selectedParticipantSessionId) {
      const match =
        participantSessions.find(
          (s) => s.id === selectedParticipantSessionId,
        ) ?? allSessions.find((s) => s.id === selectedParticipantSessionId)
      if (match) return match
    }
    return (
      participantSessions.find((s) => s.status === 'active') ??
      participantSessions[0] ??
      null
    )
  }, [allSessions, participantSessions, selectedParticipantSessionId])

  const handleStoreJoinCode = useCallback((sessionId: string, code: string) => {
    setJoinCodeBySessionId((prev) => ({ ...prev, [sessionId]: code }))
    try {
      window.sessionStorage.setItem(
        `${JOIN_CODE_STORAGE_PREFIX}${sessionId}`,
        code,
      )
    } catch {
      // Ignore storage quota / private-mode restrictions; state still holds code for this tab.
    }
  }, [])

  const handleDismissJoinCode = useCallback((sessionId: string) => {
    setJoinCodeBySessionId((prev) => {
      const next = { ...prev }
      delete next[sessionId]
      return next
    })
    try {
      window.sessionStorage.removeItem(`${JOIN_CODE_STORAGE_PREFIX}${sessionId}`)
    } catch {
      // Ignore storage errors.
    }
  }, [])

  const handleSignOut = async () => {
    setSignOutError(null)
    setIsSigningOut(true)
    signingOutRef.current = true
    const result = await signOutUser()
    setIsSigningOut(false)

    if (result.error) {
      signingOutRef.current = false
      setSignOutError(result.error)
      return
    }
    navigate('/', { replace: true })
  }

  if (isCheckingSession) {
    return (
      <div className="page-shell">
        <main className="gate-main">
          <div className="gate-card" role="status" aria-live="polite">
            <p className="mono-label mono-label--amber">BridgeLab</p>
            <h1>Checking your session…</h1>
            <p className="gate-card__text">
              Just a moment while we verify your account and load your
              workshops.
            </p>
          </div>
        </main>
      </div>
    )
  }

  if (hasRetryableError) {
    return (
      <div className="page-shell">
        <main className="gate-main">
          <div className="gate-card" role="alert">
            <p className="mono-label mono-label--amber">Connection issue</p>
            <h1>We could not verify your session</h1>
            <p className="gate-card__text">
              The authentication service did not respond in time. Try again or
              return to sign in.
            </p>
            <div className="gate-card__actions">
              <button
                type="button"
                id="retry-session-btn"
                className="btn btn--primary btn--sm"
                onClick={() => void refetch()}
              >
                Try again
              </button>
              <Link
                to="/sign-in"
                id="gate-sign-in-link"
                className="btn-text"
              >
                Go to sign in
              </Link>
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="page-shell">
        <main className="gate-main">
          <div className="gate-card" role="status">
            <p className="mono-label mono-label--amber">BridgeLab</p>
            <h1>Redirecting to sign in…</h1>
            <p className="gate-card__text">
              Sign in to access your instructor and participant workshops.
            </p>
            <div className="gate-card__actions">
              <Link
                to="/sign-in?reason=auth-required&next=%2Fapp"
                className="btn btn--primary btn--sm"
              >
                Continue to sign in
              </Link>
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (pathname === '/app') {
    return (
      <div className="page-shell">
        <main className="gate-main">
          <div className="gate-card" role="status" aria-live="polite">
            <p className="mono-label mono-label--amber">BridgeLab</p>
            <h1>Loading your workspace…</h1>
            <p className="gate-card__text">
              Opening the perspective matching your most recent session
              membership.
            </p>
          </div>
        </main>
      </div>
    )
  }

  const displayName = resolveUserDisplayName(data.user)
  const userEmail = data.user.email?.trim() ?? ''
  const showSeparateEmail = Boolean(
    userEmail && displayName.toLowerCase() !== userEmail.toLowerCase(),
  )
  const sidebarSessions =
    activeRole === 'instructor' ? instructorSessions : participantSessions
  const activeSession =
    activeRole === 'instructor'
      ? activeInstructorSession
      : activeParticipantSession

  return (
    <WorkspaceProvider>
      <div className="page-shell page-shell--app">
        <div className="app-layout">
          <aside className="app-sidebar" aria-label="Workshop navigation">
            <div className="app-sidebar__head">
              <Link to="/" className="brand" id="app-brand-link">
                <BrandLogoMark size={26} />
                <span>BridgeLab</span>
              </Link>
              <StatusBadge
                tone={
                  !dataApiConfig.isConfigured || sessionsPoll.notConnected
                    ? 'unconnected'
                    : sessionsPoll.error
                      ? 'danger'
                      : 'ready'
                }
                dot
              >
                {!dataApiConfig.isConfigured || sessionsPoll.notConnected
                  ? 'Not connected'
                  : sessionsPoll.error
                    ? 'Sync error'
                    : 'Live'}
              </StatusBadge>
            </div>

            <div className="app-sidebar__section">
              <span className="mono-label">Perspective</span>
              <nav
                className="segmented-control"
                aria-label="Dashboard perspective"
              >
                <Link
                  to="/app/instructor"
                  id="switch-role-instructor"
                  onClick={() =>
                    writeStoredPerspective(currentUserId, 'instructor')
                  }
                  className={
                    activeRole === 'instructor'
                      ? 'segmented-control__item segmented-control__item--active'
                      : 'segmented-control__item'
                  }
                >
                  Instructor
                </Link>
                <Link
                  to="/app/participant"
                  id="switch-role-participant"
                  onClick={() =>
                    writeStoredPerspective(currentUserId, 'participant')
                  }
                  className={
                    activeRole === 'participant'
                      ? 'segmented-control__item segmented-control__item--active'
                      : 'segmented-control__item'
                  }
                >
                  Participant
                </Link>
              </nav>
            </div>

            <div className="app-sidebar__section app-sidebar__section--grow">
              <div className="preview-col__head">
                <span className="mono-label">
                  {activeRole === 'instructor'
                    ? `Hosted (${sidebarSessions.length})`
                    : `Joined (${sidebarSessions.length})`}
                </span>
                <button
                  type="button"
                  className="btn-text"
                  onClick={() => void sessionsPoll.refresh()}
                  disabled={sessionsPoll.isLoading || sessionsPoll.isRefreshing}
                >
                  Sync
                </button>
              </div>

              {sessionsPoll.isLoading && sidebarSessions.length === 0 ? (
                <p className="row-item__meta">Loading sessions…</p>
              ) : sidebarSessions.length === 0 ? (
                <p className="row-item__meta">
                  {activeRole === 'instructor'
                    ? 'No hosted sessions yet. Create one to get started.'
                    : 'No joined sessions yet. Enter a join code to attach.'}
                </p>
              ) : (
                <div className="sidebar-list" role="list">
                  {sidebarSessions.map((session) => {
                    const isSelected = activeSession?.id === session.id
                    return (
                      <button
                        key={session.id}
                        type="button"
                        role="listitem"
                        className={
                          isSelected
                            ? 'sidebar-session-btn sidebar-session-btn--active'
                            : 'sidebar-session-btn'
                        }
                        onClick={() => {
                          if (activeRole === 'instructor') {
                            setSelectedInstructorSessionId(session.id)
                          } else {
                            setSelectedParticipantSessionId(session.id)
                          }
                        }}
                      >
                        <span className="sidebar-session-btn__top">
                          <span className="sidebar-session-btn__title">
                            {session.title}
                          </span>
                          <span
                            className={
                              session.status === 'active'
                                ? 'presence-dot'
                                : 'presence-dot presence-dot--idle'
                            }
                            title={session.status}
                          />
                        </span>
                        <span className="sidebar-session-btn__meta">
                          {session.status} · ends{' '}
                          {formatShortDateTime(session.expires_at)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="app-sidebar__foot">
              <span className="mono-label">Sync status</span>
              <span className="row-item__meta tabular">
                {dataApiConfig.isConfigured
                  ? sessionsPoll.lastSyncedAt
                    ? `Updated ${formatClockTime(new Date(sessionsPoll.lastSyncedAt).toISOString())}`
                    : 'Auto-refreshing every 4s'
                  : 'Backend not yet connected'}
              </span>
            </div>
          </aside>

          <div className="app-workspace">
            <header className="app-topbar">
              <div className="app-topbar__left">
                <div className="app-breadcrumb">
                  <span className="mono-label">
                    {activeRole === 'instructor' ? 'Instructor' : 'Participant'}
                  </span>
                  <span aria-hidden="true">/</span>
                  <strong>
                    {activeSession ? activeSession.title : 'No active session'}
                  </strong>
                </div>
                {activeSession && (
                  <StatusBadge
                    tone={
                      activeSession.status === 'active' ? 'ready' : 'neutral'
                    }
                    dot={activeSession.status === 'active'}
                  >
                    {activeSession.status}
                  </StatusBadge>
                )}
              </div>

              <div className="app-topbar__right">
                <div
                  className="user-chip"
                  id="app-user-chip"
                  title={
                    userEmail ? `${displayName} (${userEmail})` : displayName
                  }
                >
                  <span className="user-chip__text">{displayName}</span>
                  {showSeparateEmail && (
                    <span className="user-chip__sub">{userEmail}</span>
                  )}
                </div>
                <button
                  type="button"
                  id="app-sign-out"
                  className="btn-text"
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                >
                  {isSigningOut ? 'Signing out…' : 'Sign out'}
                </button>
              </div>
            </header>

            <main className="app-content">
              {dataApiConfig.configWarning && (
                <div className="callout callout--warning" role="status">
                  <strong>Not yet connected:</strong>{' '}
                  {dataApiConfig.configWarning}
                </div>
              )}

              {sessionsPoll.error && !sessionsPoll.notConnected && (
                <div className="callout callout--error" role="alert">
                  <div className="callout__row">
                    <span>
                      <strong>Session sync failed:</strong> {sessionsPoll.error}
                    </span>
                    <button
                      type="button"
                      className="btn-text"
                      onClick={() => void sessionsPoll.refresh()}
                    >
                      Retry
                    </button>
                  </div>
                </div>
              )}

              {signOutError && (
                <div className="callout callout--error" role="alert">
                  {signOutError}
                </div>
              )}

              {activeRole === 'instructor' ? (
                <InstructorDashboard
                  currentUserId={currentUserId}
                  currentUserEmail={userEmail || null}
                  sessions={instructorSessions}
                  selectedSession={activeInstructorSession}
                  onSelectSession={setSelectedInstructorSessionId}
                  onSessionsChanged={sessionsPoll.refresh}
                  oneTimeJoinCode={
                    activeInstructorSession
                      ? (joinCodeBySessionId[activeInstructorSession.id] ??
                        null)
                      : null
                  }
                  onStoreJoinCode={handleStoreJoinCode}
                  onDismissJoinCode={handleDismissJoinCode}
                />
              ) : (
                <ParticipantDashboard
                  currentUserId={currentUserId}
                  selectedSession={activeParticipantSession}
                  onSelectSession={setSelectedParticipantSessionId}
                  onSessionsChanged={sessionsPoll.refresh}
                />
              )}
            </main>
          </div>
        </div>
      </div>
    </WorkspaceProvider>
  )
}
