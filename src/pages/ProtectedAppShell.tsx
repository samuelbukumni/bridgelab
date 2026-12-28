import { useEffect, useState } from 'react'
import { StatusBadge } from '../components/StatusBadge'
import {
  isAuthRetryableFetchError,
  signOutUser,
  useAuthSession,
} from '../lib/auth'
import { Link } from '../lib/router'
import { useRouter } from '../lib/router-context'
import { WorkspaceProvider } from '../workspace/WorkspaceProvider'
import { InstructorDashboard } from './InstructorDashboard'
import { ParticipantDashboard } from './ParticipantDashboard'

type DashboardRoleView = 'instructor' | 'participant'

function resolveRoleView(pathname: string): DashboardRoleView {
  if (pathname === '/app/participant') {
    return 'participant'
  }
  return 'instructor'
}

export function ProtectedAppShell() {
  const { data, isPending, likelySignedIn, error, refetch } = useAuthSession()
  const { pathname, navigate } = useRouter()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)

  const activeRole = resolveRoleView(pathname)
  const hasRetryableError = !data && isAuthRetryableFetchError(error)
  const isCheckingSession = isPending && likelySignedIn !== false

  useEffect(() => {
    if (!isCheckingSession && !hasRetryableError && !data) {
      const nextParam = encodeURIComponent(pathname || '/app')
      navigate(`/sign-in?reason=auth-required&next=${nextParam}`, {
        replace: true,
      })
    }
  }, [data, hasRetryableError, isCheckingSession, navigate, pathname])

  const handleSignOut = async () => {
    setSignOutError(null)
    setIsSigningOut(true)
    const result = await signOutUser()
    setIsSigningOut(false)

    if (result.error) {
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
            <h1>Verifying your session…</h1>
            <p className="gate-card__text">
              Checking your Amplify Gen 3 authentication session before loading{' '}
              <code>/app</code>.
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
            <p className="eyebrow">BridgeLab</p>
            <h1>Unable to verify session</h1>
            <p className="gate-card__text">
              The auth backend could not be reached. Retry the session check or
              return to sign in.
            </p>
            <div className="gate-card__actions">
              <button
                type="button"
                id="retry-session-btn"
                className="btn btn--primary btn--sm"
                onClick={() => void refetch()}
              >
                Retry session check
              </button>
              <Link
                to="/sign-in"
                id="gate-sign-in-link"
                className="btn btn--secondary btn--sm"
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
              <code>/app</code> requires an active session.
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

  const displayName = data.user.name || data.user.email || 'Signed-in user'

  return (
    <WorkspaceProvider>
      <div className="page-shell page-shell--app">
        <header className="app-topbar">
          <div className="app-topbar__inner">
            <div className="app-topbar__left">
              <Link to="/" className="brand" id="app-brand-link">
                <span className="brand__mark" aria-hidden="true">
                  BL
                </span>
                <span className="brand__name">BridgeLab</span>
              </Link>

              <nav
                className="role-switcher"
                aria-label="Dashboard perspective"
              >
                <Link
                  to="/app/instructor"
                  id="switch-role-instructor"
                  className={
                    activeRole === 'instructor'
                      ? 'role-switcher__tab role-switcher__tab--active'
                      : 'role-switcher__tab'
                  }
                >
                  Instructor dashboard
                </Link>
                <Link
                  to="/app/participant"
                  id="switch-role-participant"
                  className={
                    activeRole === 'participant'
                      ? 'role-switcher__tab role-switcher__tab--active'
                      : 'role-switcher__tab'
                  }
                >
                  Participant dashboard
                </Link>
              </nav>
            </div>

            <div className="app-topbar__right">
              <div className="user-pill" title={data.user.email || displayName}>
                <span className="user-pill__name">{displayName}</span>
                {data.user.email && data.user.name && (
                  <span className="user-pill__email">{data.user.email}</span>
                )}
              </div>
              <button
                type="button"
                id="app-sign-out"
                className="btn btn--secondary btn--sm"
                onClick={handleSignOut}
                disabled={isSigningOut}
              >
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          </div>
        </header>

        <main className="app-main">
          <div className="app-notice" role="status">
            <div className="app-notice__top">
              <StatusBadge tone="unconnected">
                Backend features not connected yet
              </StatusBadge>
              <span className="app-notice__label">
                App shell &amp; auth milestone
              </span>
            </div>
            <p>
              You are viewing the protected <code>/app</code> route shell.
              Authentication uses <code>@aws-amplifygen3/auth-js</code>, while
              sessions, join codes, tasks, progress tracking, presence
              heartbeats, help requests, permission approvals, and the audit log
              are placeholders until PostgreSQL + RLS migrations and polling
              queries are added. The role switcher above switches local UI
              views only.
            </p>
          </div>

          {signOutError && (
            <div className="callout callout--error" role="alert">
              {signOutError}
            </div>
          )}

          {activeRole === 'instructor' ? (
            <InstructorDashboard />
          ) : (
            <ParticipantDashboard />
          )}
        </main>
      </div>
    </WorkspaceProvider>
  )
}
