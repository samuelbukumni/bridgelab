import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BrandLogoMark,
  IconChatBubble,
  IconChevronDown,
  IconClipboard,
  IconHome,
  IconMenu,
  IconRefresh,
  IconSessions,
  IconShield,
  IconX,
} from '../components/Icons'
import { StatusBadge } from '../components/StatusBadge'
import {
  DashboardLoadingFallback,
  LazyChunkBoundary,
} from '../components/SurfaceLoadingFallback'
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

const InstructorDashboard = lazy(() =>
  import('./InstructorDashboard').then((m) => ({
    default: m.InstructorDashboard,
  })),
)
const ParticipantDashboard = lazy(() =>
  import('./ParticipantDashboard').then((m) => ({
    default: m.ParticipantDashboard,
  })),
)

type DashboardRoleView = 'instructor' | 'participant'
export type AppNavSection = 'home' | 'sessions' | 'tasks' | 'help' | 'audit'

export interface DashboardNavBadges {
  openHelpCount?: number
  pendingGrantsCount?: number
  completedTasksCount?: number
  totalTasksCount?: number
}

const JOIN_CODE_STORAGE_PREFIX = 'bridgelab:one-time-join-code:'
const PERSPECTIVE_STORAGE_PREFIX = 'bridgelab:perspective:'

function resolveRoleView(pathname: string): DashboardRoleView {
  if (pathname === '/app/participant') {
    return 'participant'
  }
  return 'instructor'
}

function getUserInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
  }
  const clean = displayName.replace(/[^a-zA-Z0-9]/g, '')
  return (clean.slice(0, 2) || 'BL').toUpperCase()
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [activeSection, setActiveSection] = useState<AppNavSection>('home')
  const [navBadges, setNavBadges] = useState<DashboardNavBadges>({})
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
  const effectiveSection: AppNavSection =
    activeRole === 'instructor' && activeSection === 'tasks'
      ? 'home'
      : activeSection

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

  const handleBadgeSummary = useCallback((next: DashboardNavBadges) => {
    setNavBadges((prev) => {
      if (
        prev.openHelpCount === next.openHelpCount &&
        prev.pendingGrantsCount === next.pendingGrantsCount &&
        prev.completedTasksCount === next.completedTasksCount &&
        prev.totalTasksCount === next.totalTasksCount
      ) {
        return prev
      }
      return next
    })
  }, [])

  const handleSelectSection = useCallback((section: AppNavSection) => {
    setActiveSection(section)
    setMobileNavOpen(false)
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
            <p className="eyebrow">BridgeLab</p>
            <h1>Checking your session…</h1>
            <p className="gate-card__text">
              Verifying your account and loading your workshops.
            </p>
            <div className="skeleton-stack" aria-hidden="true">
              <div className="skeleton-line skeleton-line--lg" />
              <div className="skeleton-line skeleton-line--md" />
            </div>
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
            <p className="eyebrow">Connection issue</p>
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
            <p className="eyebrow">BridgeLab</p>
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
            <p className="eyebrow">BridgeLab</p>
            <h1>Loading your workspace…</h1>
            <p className="gate-card__text">
              Opening the view matching your most recent workshop.
            </p>
            <div className="skeleton-stack" aria-hidden="true">
              <div className="skeleton-line skeleton-line--lg" />
              <div className="skeleton-line skeleton-line--md" />
            </div>
          </div>
        </main>
      </div>
    )
  }

  const displayName = resolveUserDisplayName(data.user)
  const userInitials = getUserInitials(displayName)
  const userEmail = data.user.email?.trim() ?? ''
  const sidebarSessions =
    activeRole === 'instructor' ? instructorSessions : participantSessions
  const activeSession =
    activeRole === 'instructor'
      ? activeInstructorSession
      : activeParticipantSession

  const selectSession = (sessionId: string) => {
    if (activeRole === 'instructor') {
      setSelectedInstructorSessionId(sessionId)
    } else {
      setSelectedParticipantSessionId(sessionId)
    }
    setMobileNavOpen(false)
  }

  const syncTone =
    !dataApiConfig.isConfigured || sessionsPoll.notConnected
      ? 'unconnected'
      : sessionsPoll.error
        ? 'danger'
        : 'ready'

  const syncLabel =
    !dataApiConfig.isConfigured || sessionsPoll.notConnected
      ? 'Not connected'
      : sessionsPoll.error
        ? 'Sync error'
        : 'Live'

  const primaryNavItems: readonly {
    id: AppNavSection
    label: string
    shortLabel: string
    icon: React.ReactNode
    badge?: string | number
    badgeAccent?: boolean
  }[] =
    activeRole === 'instructor'
      ? [
          {
            id: 'home',
            label: 'Home',
            shortLabel: 'Home',
            icon: <IconHome size={18} />,
          },
          {
            id: 'sessions',
            label: 'Sessions',
            shortLabel: 'Sessions',
            icon: <IconSessions size={18} />,
            badge: sidebarSessions.length > 0 ? sidebarSessions.length : undefined,
          },
          {
            id: 'help',
            label: 'Help Queue',
            shortLabel: 'Help',
            icon: <IconChatBubble size={18} />,
            badge:
              (navBadges.openHelpCount ?? 0) > 0
                ? navBadges.openHelpCount
                : undefined,
            badgeAccent: (navBadges.openHelpCount ?? 0) > 0,
          },
          {
            id: 'audit',
            label: 'Audit',
            shortLabel: 'Audit',
            icon: <IconShield size={18} />,
            badge:
              (navBadges.pendingGrantsCount ?? 0) > 0
                ? navBadges.pendingGrantsCount
                : undefined,
            badgeAccent: (navBadges.pendingGrantsCount ?? 0) > 0,
          },
        ]
      : [
          {
            id: 'home',
            label: 'Home',
            shortLabel: 'Home',
            icon: <IconHome size={18} />,
          },
          {
            id: 'sessions',
            label: 'Sessions',
            shortLabel: 'Sessions',
            icon: <IconSessions size={18} />,
            badge: sidebarSessions.length > 0 ? sidebarSessions.length : undefined,
          },
          {
            id: 'tasks',
            label: 'Tasks',
            shortLabel: 'Tasks',
            icon: <IconClipboard size={18} />,
            badge:
              (navBadges.totalTasksCount ?? 0) > 0
                ? `${navBadges.completedTasksCount ?? 0}/${navBadges.totalTasksCount}`
                : undefined,
          },
          {
            id: 'help',
            label: 'Help Queue',
            shortLabel: 'Help',
            icon: <IconChatBubble size={18} />,
            badge:
              (navBadges.openHelpCount ?? 0) > 0
                ? navBadges.openHelpCount
                : undefined,
            badgeAccent: (navBadges.openHelpCount ?? 0) > 0,
          },
          {
            id: 'audit',
            label: 'Audit',
            shortLabel: 'Audit',
            icon: <IconShield size={18} />,
            badge:
              (navBadges.pendingGrantsCount ?? 0) > 0
                ? navBadges.pendingGrantsCount
                : undefined,
            badgeAccent: (navBadges.pendingGrantsCount ?? 0) > 0,
          },
        ]

  // 4 concise bottom-nav tabs on mobile 375px
  const mobileBottomNavItems =
    activeRole === 'instructor'
      ? primaryNavItems
      : primaryNavItems.filter((item) => item.id !== 'sessions')

  const renderRoleSwitch = (idPrefix: string) => (
    <nav className="segmented-control" aria-label="Workspace view">
      <Link
        to="/app/instructor"
        id={`${idPrefix}-instructor`}
        onClick={() => {
          writeStoredPerspective(currentUserId, 'instructor')
          setActiveSection('home')
          setMobileNavOpen(false)
        }}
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
        id={`${idPrefix}-participant`}
        onClick={() => {
          writeStoredPerspective(currentUserId, 'participant')
          setActiveSection('home')
          setMobileNavOpen(false)
        }}
        className={
          activeRole === 'participant'
            ? 'segmented-control__item segmented-control__item--active'
            : 'segmented-control__item'
        }
      >
        Participant
      </Link>
    </nav>
  )

  const renderSessionList = () => {
    if (sessionsPoll.isLoading && sidebarSessions.length === 0) {
      return (
        <div className="skeleton-stack" aria-label="Loading sessions">
          <div className="skeleton-block" />
          <div className="skeleton-block" />
        </div>
      )
    }

    if (sidebarSessions.length === 0) {
      return (
        <p className="sidebar-empty">
          {activeRole === 'instructor'
            ? 'No hosted sessions yet.'
            : 'No joined sessions yet.'}
        </p>
      )
    }

    return (
      <div className="sidebar-list" role="list">
        {sidebarSessions.slice(0, 6).map((session) => {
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
              onClick={() => selectSession(session.id)}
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
                {session.status === 'active' ? 'Live' : 'Ended'} ·{' '}
                <span className="mono-text">
                  {formatShortDateTime(session.expires_at)}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  const sectionLabelMap: Record<AppNavSection, string> = {
    home: 'Home',
    sessions: 'Sessions',
    tasks: 'Tasks',
    help: 'Help Queue',
    audit: 'Audit & Permissions',
  }

  return (
    <WorkspaceProvider>
      <div className="page-shell page-shell--app">
        <div className="app-layout">
          {/* Desktop persistent sidebar */}
          <aside className="app-sidebar" aria-label="Workspace navigation">
            <div className="app-sidebar__head">
              <Link to="/" className="brand" id="app-brand-link">
                <BrandLogoMark size={26} />
                <span>BridgeLab</span>
              </Link>
              <span
                className={
                  syncTone === 'ready'
                    ? 'presence-dot'
                    : 'presence-dot presence-dot--idle'
                }
                title={syncLabel}
              />
            </div>

            <div className="app-sidebar__section">
              {renderRoleSwitch('switch-role')}
            </div>

            <nav className="sidebar-primary-nav" aria-label="Primary sections">
              {primaryNavItems.map((item) => {
                const isActive = effectiveSection === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    id={`sidebar-nav-${item.id}`}
                    className={
                      isActive
                        ? 'sidebar-nav-item sidebar-nav-item--active'
                        : 'sidebar-nav-item'
                    }
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelectSection(item.id)}
                  >
                    <span className="sidebar-nav-item__icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="sidebar-nav-item__label">
                      {item.label}
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={
                          item.badgeAccent
                            ? 'sidebar-nav-item__badge sidebar-nav-item__badge--accent tabular'
                            : 'sidebar-nav-item__badge tabular'
                        }
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>

            <div className="app-sidebar__section app-sidebar__section--grow">
              <div className="sidebar-section-head">
                <span className="sidebar-section-label">
                  {activeRole === 'instructor'
                    ? 'Active workshops'
                    : 'Joined workshops'}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Refresh sessions"
                  onClick={() => void sessionsPoll.refresh()}
                  disabled={sessionsPoll.isLoading || sessionsPoll.isRefreshing}
                >
                  <IconRefresh size={14} />
                </button>
              </div>
              {renderSessionList()}
            </div>

            <div className="app-sidebar__foot">
              {activeRole === 'participant' && activeSession?.status === 'active' ? (
                <div className="sidebar-help-card">
                  <p className="sidebar-help-card__title">Need Help?</p>
                  <p className="sidebar-help-card__desc">
                    Request assistance from your instructor.
                  </p>
                  <button
                    type="button"
                    id="sidebar-request-help-btn"
                    className="btn btn--primary btn--sm btn--full"
                    onClick={() => {
                      handleSelectSection('help')
                      window.requestAnimationFrame(() => {
                        document.getElementById('help-message-input')?.focus()
                      })
                    }}
                  >
                    Request Help
                  </button>
                </div>
              ) : (
                <div className="sidebar-brand-card">
                  <div className="sidebar-brand-card__arc" aria-hidden="true" />
                  <p className="sidebar-brand-card__title">Build. Learn.</p>
                  <p className="sidebar-brand-card__sub">With BridgeLab.</p>
                  <span className="sidebar-sync-time">
                    {dataApiConfig.isConfigured
                      ? sessionsPoll.lastSyncedAt
                        ? `Synced ${formatClockTime(new Date(sessionsPoll.lastSyncedAt).toISOString())}`
                        : 'Polling every 4s'
                      : 'Not yet connected'}
                  </span>
                </div>
              )}
            </div>
          </aside>

          <div className="app-workspace">
            {/* Mobile-first sticky session header (visible <= 1024px) */}
            <header className="mobile-session-header">
              <div className="mobile-session-header__bar">
                <Link to="/" className="brand brand--compact">
                  <BrandLogoMark size={24} />
                </Link>

                <button
                  type="button"
                  className="mobile-session-trigger"
                  aria-expanded={mobileNavOpen}
                  aria-controls="mobile-session-drawer"
                  onClick={() => setMobileNavOpen((prev) => !prev)}
                >
                  <span className="mobile-session-trigger__eyebrow">
                    {activeRole === 'instructor' ? 'Instructor' : 'Participant'}
                    {activeSession?.status === 'active' && (
                      <span className="presence-dot" aria-hidden="true" />
                    )}
                  </span>
                  <span className="mobile-session-trigger__title">
                    <span>
                      {activeSession ? activeSession.title : sectionLabelMap[effectiveSection]}
                    </span>
                    <IconChevronDown
                      size={15}
                      className={
                        mobileNavOpen
                          ? 'mobile-session-trigger__chev mobile-session-trigger__chev--open'
                          : 'mobile-session-trigger__chev'
                      }
                    />
                  </span>
                </button>

                <button
                  type="button"
                  className="mobile-menu-btn"
                  aria-label={
                    mobileNavOpen ? 'Close menu' : 'Open workspace menu'
                  }
                  aria-expanded={mobileNavOpen}
                  aria-controls="mobile-session-drawer"
                  onClick={() => setMobileNavOpen((prev) => !prev)}
                >
                  {mobileNavOpen ? <IconX size={19} /> : <IconMenu size={19} />}
                </button>
              </div>

              {mobileNavOpen && (
                <div
                  id="mobile-session-drawer"
                  className="mobile-session-drawer"
                >
                  <div className="mobile-drawer-section">
                    <span className="sidebar-section-label">Switch view</span>
                    {renderRoleSwitch('mobile-switch-role')}
                  </div>

                  {activeRole === 'participant' && (
                    <div className="mobile-drawer-section">
                      <button
                        type="button"
                        className="btn btn--subtle btn--sm btn--full"
                        onClick={() => handleSelectSection('sessions')}
                      >
                        Manage joined sessions ({sidebarSessions.length})
                      </button>
                    </div>
                  )}

                  <div className="mobile-drawer-section">
                    <div className="sidebar-section-head">
                      <span className="sidebar-section-label">
                        {activeRole === 'instructor'
                          ? `Hosted sessions (${sidebarSessions.length})`
                          : `Joined sessions (${sidebarSessions.length})`}
                      </span>
                      <StatusBadge tone={syncTone} dot>
                        {syncLabel}
                      </StatusBadge>
                    </div>
                    {renderSessionList()}
                  </div>

                  <div className="mobile-drawer-foot">
                    <div className="mobile-drawer-identity">
                      <span className="topbar-avatar" aria-hidden="true">
                        {userInitials}
                      </span>
                      <span className="mobile-drawer-user">{displayName}</span>
                    </div>
                    <button
                      type="button"
                      id="mobile-sign-out"
                      className="btn-text"
                      onClick={handleSignOut}
                      disabled={isSigningOut}
                    >
                      {isSigningOut ? 'Signing out…' : 'Sign out'}
                    </button>
                  </div>
                </div>
              )}
            </header>

            {/* Desktop utility topbar */}
            <header className="app-topbar">
              <div className="app-topbar__left">
                <span className="app-topbar__breadcrumb">
                  <span>{sectionLabelMap[effectiveSection]}</span>
                  {activeSession && (
                    <>
                      <span className="app-topbar__sep" aria-hidden="true">
                        /
                      </span>
                      <span className="app-topbar__session-name">
                        {activeSession.title}
                      </span>
                    </>
                  )}
                </span>
                {activeSession && (
                  <StatusBadge
                    tone={activeSession.status === 'active' ? 'live' : 'neutral'}
                  >
                    {activeSession.status === 'active' ? 'Live' : 'Ended'}
                  </StatusBadge>
                )}
              </div>

              <div className="app-topbar__right">
                <div
                  className="topbar-profile"
                  id="app-user-chip"
                  title={
                    userEmail ? `${displayName} (${userEmail})` : displayName
                  }
                >
                  <span className="topbar-avatar" aria-hidden="true">
                    {userInitials}
                  </span>
                  <span className="topbar-profile__name">{displayName}</span>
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
                  <strong>Not yet connected:</strong> Live session data is not
                  configured in this environment.
                </div>
              )}

              {sessionsPoll.error && !sessionsPoll.notConnected && (
                <div className="callout callout--error" role="alert">
                  <div className="callout__row">
                    <span>
                      <strong>Could not sync sessions:</strong>{' '}
                      {sessionsPoll.error}
                    </span>
                    <button
                      type="button"
                      className="btn-text"
                      onClick={() => void sessionsPoll.refresh()}
                    >
                      Try again
                    </button>
                  </div>
                </div>
              )}

              {signOutError && (
                <div className="callout callout--error" role="alert">
                  {signOutError}
                </div>
              )}

              <LazyChunkBoundary
                variant="panel"
                surfaceName={
                  activeRole === 'instructor'
                    ? 'instructor dashboard'
                    : 'participant dashboard'
                }
                resetKey={activeRole}
                fallback={<DashboardLoadingFallback role={activeRole} />}
              >
                {activeRole === 'instructor' ? (
                  <InstructorDashboard
                    currentUserId={currentUserId}
                    currentUserName={displayName}
                    currentUserEmail={userEmail || null}
                    sessions={instructorSessions}
                    selectedSession={activeInstructorSession}
                    activeSection={effectiveSection}
                    onSelectSection={handleSelectSection}
                    onSelectSession={setSelectedInstructorSessionId}
                    onSessionsChanged={sessionsPoll.refresh}
                    onBadgeSummary={handleBadgeSummary}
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
                    currentUserName={displayName}
                    sessions={participantSessions}
                    selectedSession={activeParticipantSession}
                    activeSection={effectiveSection}
                    onSelectSection={handleSelectSection}
                    onSelectSession={setSelectedParticipantSessionId}
                    onSessionsChanged={sessionsPoll.refresh}
                    onBadgeSummary={handleBadgeSummary}
                  />
                )}
              </LazyChunkBoundary>
            </main>

            {/* Mobile first-class bottom navigation (visible <= 1024px) */}
            <nav
              className="mobile-bottom-nav"
              aria-label="Mobile workspace navigation"
            >
              {mobileBottomNavItems.map((item) => {
                const isActive = effectiveSection === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={
                      isActive
                        ? 'mobile-bottom-nav__item mobile-bottom-nav__item--active'
                        : 'mobile-bottom-nav__item'
                    }
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelectSection(item.id)}
                  >
                    <span className="mobile-bottom-nav__icon-wrap">
                      {item.icon}
                      {item.badge !== undefined && item.badgeAccent && (
                        <span
                          className="mobile-bottom-nav__dot"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="mobile-bottom-nav__label">
                      {item.shortLabel}
                    </span>
                  </button>
                )
              })}
            </nav>
          </div>
        </div>
      </div>
    </WorkspaceProvider>
  )
}
