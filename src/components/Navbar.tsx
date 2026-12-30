import { useState } from 'react'
import { signOutUser, useAuthSession } from '../lib/auth'
import { resolveUserDisplayName } from '../lib/format'
import { Link } from '../lib/router'
import { useRouter } from '../lib/router-context'
import { BrandLogoMark } from './Icons'

export function Navbar() {
  const { data } = useAuthSession()
  const { pathname, navigate } = useRouter()
  const [isSigningOut, setIsSigningOut] = useState(false)

  const isAuthPage = pathname === '/sign-in' || pathname === '/sign-up'
  const isLanding = pathname === '/'

  const handleSignOut = async () => {
    setIsSigningOut(true)
    await signOutUser()
    setIsSigningOut(false)
    navigate('/', { replace: true })
  }

  const userName = data ? resolveUserDisplayName(data.user) : ''
  const userEmail = data?.user.email?.trim() ?? ''

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to="/" className="brand" id="nav-brand-link">
          <BrandLogoMark size={28} />
          <span>BridgeLab</span>
        </Link>

        {isLanding && (
          <nav className="site-nav-links" aria-label="Page sections">
            <a href="#how-it-works" className="nav-link">
              How it works
            </a>
            <a href="#consent" className="nav-link">
              Permissions
            </a>
            <a href="#roles" className="nav-link">
              For teams
            </a>
          </nav>
        )}

        <nav className="site-nav" aria-label="Account">
          {data ? (
            <>
              <div
                className="user-chip user-chip--hide-sm"
                title={userEmail ? `${userName} (${userEmail})` : userName}
              >
                <span className="user-chip__text">{userName}</span>
              </div>
              <button
                type="button"
                id="nav-sign-out"
                className="nav-link nav-link--btn"
                onClick={handleSignOut}
                disabled={isSigningOut}
              >
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </button>
              <Link
                to="/app"
                id="nav-open-app"
                className="btn btn--subtle btn--sm"
              >
                Open app
              </Link>
            </>
          ) : isAuthPage ? (
            pathname === '/sign-in' ? (
              <Link to="/sign-up" id="nav-sign-up" className="nav-link">
                Create account
              </Link>
            ) : (
              <Link to="/sign-in" id="nav-sign-in" className="nav-link">
                Sign in
              </Link>
            )
          ) : (
            <Link to="/sign-in" id="nav-sign-in" className="nav-link">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}
