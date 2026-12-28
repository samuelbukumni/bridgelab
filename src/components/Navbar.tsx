import { useState } from 'react'
import { signOutUser, useAuthSession } from '../lib/auth'
import { Link } from '../lib/router'
import { useRouter } from '../lib/router-context'

export function Navbar() {
  const { data } = useAuthSession()
  const { pathname, navigate } = useRouter()
  const [isSigningOut, setIsSigningOut] = useState(false)

  const handleSignOut = async () => {
    setIsSigningOut(true)
    await signOutUser()
    setIsSigningOut(false)
    navigate('/')
  }

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to="/" className="brand" id="nav-brand-link">
          <span className="brand__mark" aria-hidden="true">
            BL
          </span>
          <span className="brand__name">BridgeLab</span>
        </Link>

        <nav className="site-nav" aria-label="Primary">
          {data ? (
            <>
              <Link
                to="/app"
                id="nav-open-app"
                className={
                  pathname.startsWith('/app')
                    ? 'btn btn--primary btn--sm'
                    : 'btn btn--ghost btn--sm'
                }
              >
                Open app
              </Link>
              <button
                type="button"
                id="nav-sign-out"
                className="btn btn--secondary btn--sm"
                onClick={handleSignOut}
                disabled={isSigningOut}
              >
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </button>
            </>
          ) : (
            <>
              <Link
                to="/sign-in"
                id="nav-sign-in"
                className={
                  pathname === '/sign-in'
                    ? 'nav-link nav-link--active'
                    : 'nav-link'
                }
              >
                Sign in
              </Link>
              <Link
                to="/sign-up"
                id="nav-sign-up"
                className="btn btn--primary btn--sm"
              >
                Create account
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
