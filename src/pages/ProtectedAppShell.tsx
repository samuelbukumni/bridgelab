import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { AccountRoleSelector } from '../components/AccountRoleSelector'
import {
  BrandLogoMark,
  IconAlert,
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
import {
  clearPendingSignUpRole,
  getDashboardPathForRole,
  getRoleOption,
  MSG_INSTRUCTOR_DASHBOARD_ENFORCED,
  MSG_PARTICIPANT_INSTRUCTOR_DENIED,
  MSG_ROLE_REQUIRED_SETUP,
  resolveDashboardAccess,
  type AccountRole,
} from '../lib/roles'
import { Link } from '../lib/router'
import { useRouter } from '../lib/router-context'
import {
  getOwnProfile,
  listMySessions,
  setAccountRole,
  upsertOwnProfile,
  type ProfileRow,
  type PublicSession,
} from '../lib/sessions'
import { usePolling } from '../lib/usePolling'
import { WorkspaceProvider } from '../workspace/WorkspaceProvider'
import { InstructorDashboard } from './InstructorDashboard'
import { ParticipantDashboard } from './ParticipantDashboard'

export type AppNavSection = 'home' | 'sessions' | 'tasks' | 'help' | 'audit'

export interface DashboardNavBadges {
  openHelpCount?: number
  pendingGrantsCount?: number
  completedTasksCount?: number
  totalTasksCount?: number
}

type ProfileLoadState =
  | { status: 'loading'; userId: string }
  | { status: 'not-connected'; userId: string }
  | { status: 'error'; userId: string; message: string }
  | { status: 'ready'; userId: string; profile: ProfileRow | null }

interface RoleAccessNotice {
  tone: 'error' | 'info'
  message: string
}

const JOIN_CODE_STORAGE_PREFIX = 'bridgelab:one-time-join-code:'

function getUserInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
  }
  const clean = displayName.replace(/[^a-zA-Z0-9]/g, '')
  return (clean.slice(0, 2) || 'BL').toUpperCase()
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
  const { pathname, searchParams, navigate } = useRouter()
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

  const [profileState, setProfileState] = useState<ProfileLoadState>({
    status: 'loading',
    userId: '',
  })
  const [profileReloadToken, setProfileReloadToken] = useState(0)

  // One-time role choice state for existing accounts with no stored role yet
  const [setupRole, setSetupRole] = useState<AccountRole | null>(null)
  const [setupFieldError, setSetupFieldError] = useState<string | null>(null)
  const [setupSubmitError, setSetupSubmitError] = useState<string | null>(null)
  const [isSavingRole, setIsSavingRole] = useState(false)

  const profileNameSyncedUserIdRef = useRef<string | null>(null)
  const signingOutRef = useRef(false)
  const setupFirstRadioRef = useRef<HTMLInputElement | null>(null)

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

  // Authoritatively load the signed-in user's profile and stored account role
  // before rendering any dashboard controls.
  useEffect(() => {
    if (!currentUserId || !dataApiConfig.isConfigured) {
      return
    }

    let cancelled = false

    void getOwnProfile().then((res) => {
      if (cancelled) return
      if (res.ok) {
        setProfileState({
          status: 'ready',
          userId: currentUserId,
          profile: res.data,
        })
      } else if (res.notConnected) {
        setProfileState({ status: 'not-connected', userId: currentUserId })
      } else {
        setProfileState({
          status: 'error',
          userId: currentUserId,
          message: res.error,
        })
      }
    })

    return () => {
      cancelled = true
    }
  }, [currentUserId, profileReloadToken])

  const effectiveProfileState: ProfileLoadState = !dataApiConfig.isConfigured
    ? { status: 'not-connected', userId: currentUserId }
    : currentUserId && profileState.userId === currentUserId
      ? profileState
      : { status: 'loading', userId: currentUserId }

  const storedProfile =
    effectiveProfileState.status === 'ready'
      ? effectiveProfileState.profile
      : null
  const storedAccountRole: AccountRole | null = storedProfile?.role ?? null

  const accessDecision = useMemo(() => {
    if (effectiveProfileState.status !== 'ready') {
      return null
    }
    return resolveDashboardAccess({
      pathname,
      accountRole: storedAccountRole,
    })
  }, [effectiveProfileState.status, pathname, storedAccountRole])

  // Keep display name synced once a profile with a saved role exists
  useEffect(() => {
    if (
      !data?.user?.id ||
      !dataApiConfig.isConfigured ||
      effectiveProfileState.status !== 'ready' ||
      !storedAccountRole
    ) {
      return
    }
    if (profileNameSyncedUserIdRef.current === data.user.id) return

    const displayName = resolveUserDisplayName(data.user)
    if (!displayName || storedProfile?.display_name === displayName) {
      profileNameSyncedUserIdRef.current = data.user.id
      return
    }

    let cancelled = false
    void upsertOwnProfile(displayName, data.user.id).then((res) => {
      if (!cancelled && res.ok) {
        profileNameSyncedUserIdRef.current = data.user.id
      }
    })

    return () => {
      cancelled = true
    }
  }, [
    data?.user,
    effectiveProfileState.status,
    storedAccountRole,
    storedProfile?.display_name,
  ])

  // Enforce role-based dashboard routing and deny unauthorized URL access
  useEffect(() => {
    if (!currentUserId || !accessDecision) {
      return
    }

    if (accessDecision.kind === 'deny-redirect') {
      navigate(`${accessDecision.to}?notice=${accessDecision.reason}`, {
        replace: true,
      })
      return
    }

    if (accessDecision.kind === 'redirect') {
      const target = accessDecision.message
        ? `${accessDecision.to}?notice=${accessDecision.reason}`
        : accessDecision.to
      navigate(target, { replace: true })
    }
  }, [accessDecision, currentUserId, navigate])

  const noticeCode = searchParams.get('notice')
  const roleAccessNotice: RoleAccessNotice | null = useMemo(() => {
    if (
      noticeCode === 'instructor-access-denied' &&
      storedAccountRole === 'participant'
    ) {
      return {
        tone: 'error',
        message: MSG_PARTICIPANT_INSTRUCTOR_DENIED,
      }
    }
    if (
      noticeCode === 'instructor-dashboard-enforced' &&
      storedAccountRole === 'instructor'
    ) {
      return {
        tone: 'info',
        message: MSG_INSTRUCTOR_DASHBOARD_ENFORCED,
      }
    }
    return null
  }, [noticeCode, storedAccountRole])

  const activeRole: AccountRole =
    accessDecision?.kind === 'allow' ? accessDecision.role : 'participant'
  const effectiveSection: AppNavSection =
    activeRole === 'instructor' && activeSection === 'tasks'
      ? 'home'
      : activeSection

  const sessionsPoll = usePolling<PublicSession[]>(
    useCallback(() => listMySessions(), []),
    {
      enabled: Boolean(currentUserId && accessDecision?.kind === 'allow'),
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

  const handleLegacyRoleSetupSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault()
    setSetupSubmitError(null)

    if (!setupRole) {
      setSetupFieldError(MSG_ROLE_REQUIRED_SETUP)
      setupFirstRadioRef.current?.focus()
      return
    }

    setSetupFieldError(null)
    setIsSavingRole(true)
    try {
      const displayName = data?.user
        ? resolveUserDisplayName(data.user)
        : 'BridgeLab User'
      const res = await setAccountRole(setupRole, displayName)

      if (!res.ok) {
        if (
          res.code === '42501' &&
          /already saved|already set/i.test(res.error)
        ) {
          setSetupSubmitError(
            'Your account role was already saved in another tab. Refreshing your dashboard…',
          )
          setProfileReloadToken((prev) => prev + 1)
          return
        }

        setSetupSubmitError(
          res.notConnected
            ? 'Account role saving is not connected to a live backend in this environment yet.'
            : res.error,
        )
        return
      }

      clearPendingSignUpRole(data?.user?.email)
      const persistedRole = res.data.role ?? setupRole
      setProfileState({
        status: 'ready',
        userId: currentUserId,
        profile: res.data,
      })
      navigate(getDashboardPathForRole(persistedRole), { replace: true })
    } finally {
      setIsSavingRole(false)
    }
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
              Sign in to access your instructor or participant workshop
              dashboard.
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

  if (effectiveProfileState.status === 'loading') {
    return (
      <div className="page-shell">
        <main className="gate-main">
          <div className="gate-card" role="status" aria-live="polite">
            <p className="eyebrow">BridgeLab</p>
            <h1>Checking your account role…</h1>
            <p className="gate-card__text">
              Loading your saved profile so we open the right dashboard.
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

  if (effectiveProfileState.status === 'not-connected') {
    return (
      <div className="page-shell">
        <main className="gate-main">
          <div className="gate-card" role="status">
            <p className="eyebrow">Not yet connected</p>
            <h1>Live backend is not connected</h1>
            <p className="gate-card__text">
              Account roles and live workshops require a connected AWS Amplify
              Gen 3 Data API backend. Configure{' '}
              <code>VITE_AMPLIFY_BACKEND_URL</code> and{' '}
              <code>VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY</code> to continue.
            </p>
            <div className="gate-card__actions">
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={handleSignOut}
                disabled={isSigningOut}
              >
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </button>
              <Link to="/" className="btn-text">
                Back to home
              </Link>
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (effectiveProfileState.status === 'error') {
    return (
      <div className="page-shell">
        <main className="gate-main">
          <div className="gate-card" role="alert">
            <p className="eyebrow">Account role unavailable</p>
            <h1>We could not load your account role</h1>
            <p className="gate-card__text">{effectiveProfileState.message}</p>
            {signOutError && (
              <div className="callout callout--error" role="alert">
                {signOutError}
              </div>
            )}
            <div className="gate-card__actions">
              <button
                type="button"
                id="retry-profile-role-btn"
                className="btn btn--primary btn--sm"
                onClick={() => {
                  setProfileState({ status: 'loading', userId: currentUserId })
                  setProfileReloadToken((prev) => prev + 1)
                }}
              >
                Try again
              </button>
              <button
                type="button"
                className="btn-text"
                onClick={handleSignOut}
                disabled={isSigningOut}
              >
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          </div>
        </main>
      </div>
    )
  }

  const displayName = resolveUserDisplayName(data.user)
  const userInitials = getUserInitials(displayName)
  const userEmail = data.user.email?.trim() ?? ''

  // Safe one-time role choice for existing accounts created before roles were stored
  if (accessDecision?.kind === 'require-role-choice') {
    const setupSubmitLabel = isSavingRole
      ? 'Saving role…'
      : setupRole
        ? getRoleOption(setupRole).setupCta
        : 'Save role & continue'

    return (
      <div className="page-shell">
        <header className="site-header">
          <div className="site-header__inner">
            <Link to="/" className="brand" id="role-setup-brand-link">
              <BrandLogoMark size={26} />
              <span>BridgeLab</span>
            </Link>
            <button
              type="button"
              id="role-setup-sign-out"
              className="btn-text"
              onClick={handleSignOut}
              disabled={isSigningOut}
            >
              {isSigningOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </header>

        <main className="gate-main">
          <section
            className="gate-card gate-card--role-setup"
            aria-labelledby="role-setup-heading"
          >
            <div className="auth-card__header">
              <p className="eyebrow">One-time account setup</p>
              <h1 id="role-setup-heading">Choose how you use BridgeLab</h1>
              <p className="gate-card__text">
                Hi {displayName} — your existing account does not have a saved
                role yet. Pick your role once so every sign-in opens the right
                dashboard.
              </p>
            </div>

            {setupSubmitError && (
              <div className="callout callout--error" role="alert">
                <div className="callout__inline">
                  <IconAlert size={17} className="callout__icon" />
                  <span>{setupSubmitError}</span>
                </div>
              </div>
            )}

            {signOutError && (
              <div className="callout callout--error" role="alert">
                {signOutError}
              </div>
            )}

            <form
              className="auth-form"
              onSubmit={handleLegacyRoleSetupSubmit}
              noValidate
              id="legacy-role-setup-form"
            >
              <AccountRoleSelector
                idPrefix="legacy-role"
                name="legacyAccountRole"
                legend="Select your account role"
                helperText="This choice is saved once to your profile and enforced by backend security rules."
                value={setupRole}
                onChange={(role) => {
                  setSetupRole(role)
                  if (setupFieldError) {
                    setSetupFieldError(null)
                  }
                }}
                error={setupFieldError}
                disabled={isSavingRole}
                firstRadioRef={setupFirstRadioRef}
              />

              <button
                type="submit"
                id="legacy-role-submit"
                className="btn btn--primary btn--lg btn--full"
                disabled={isSavingRole}
              >
                {setupSubmitLabel}
              </button>
            </form>
          </section>
        </main>
      </div>
    )
  }

  // Never render the wrong dashboard while redirecting (e.g. participant hitting /app/instructor)
  if (!accessDecision || accessDecision.kind !== 'allow') {
    return (
      <div className="page-shell">
        <main className="gate-main">
          <div className="gate-card" role="status" aria-live="polite">
            <p className="eyebrow">BridgeLab</p>
            <h1>Opening your dashboard…</h1>
            <p className="gate-card__text">
              Taking you to your{' '}
              {storedAccountRole === 'instructor'
                ? 'instructor'
                : 'participant'}{' '}
              workspace.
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
            badge:
              sidebarSessions.length > 0 ? sidebarSessions.length : undefined,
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
            badge:
              sidebarSessions.length > 0 ? sidebarSessions.length : undefined,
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

  const renderAccountRoleBadge = (idPrefix: string) => (
    <div
      className="account-role-pill"
      id={`${idPrefix}-badge`}
      aria-label={`Signed in as ${activeRole === 'instructor' ? 'Instructor' : 'Participant'}`}
    >
      <span className="account-role-pill__icon" aria-hidden="true">
        {activeRole === 'instructor' ? (
          <IconSessions size={16} />
        ) : (
          <IconClipboard size={16} />
        )}
      </span>
      <span className="account-role-pill__copy">
        <span className="account-role-pill__label">
          {activeRole === 'instructor' ? 'Instructor' : 'Participant'}
        </span>
        <span className="account-role-pill__meta">
          {activeRole === 'instructor'
            ? 'Runs live sessions'
            : 'Learner account'}
        </span>
      </span>
    </div>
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
              {renderAccountRoleBadge('account-role')}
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
              {activeRole === 'participant' &&
              activeSession?.status === 'active' ? (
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
                      {activeSession
                        ? activeSession.title
                        : sectionLabelMap[effectiveSection]}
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
                    <span className="sidebar-section-label">Account role</span>
                    {renderAccountRoleBadge('mobile-account-role')}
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
                    tone={
                      activeSession.status === 'active' ? 'live' : 'neutral'
                    }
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
              {roleAccessNotice && (
                <div
                  className={
                    roleAccessNotice.tone === 'error'
                      ? 'callout callout--error'
                      : 'callout callout--info'
                  }
                  role={roleAccessNotice.tone === 'error' ? 'alert' : 'status'}
                  id="role-access-notice"
                >
                  <div className="callout__row">
                    <div className="callout__inline">
                      <IconAlert size={17} className="callout__icon" />
                      <span>{roleAccessNotice.message}</span>
                    </div>
                    <button
                      type="button"
                      className="btn-text"
                      onClick={() => navigate(pathname, { replace: true })}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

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
