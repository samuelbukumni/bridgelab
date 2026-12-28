import { useState } from 'react'
import { signOutUser, useAuthSession } from '../lib/auth'
import { Link } from '../lib/router'
import { useRouter } from '../lib/router-context'
import { BrandLogoMark } from './Icons'

export function Navbar() {
  const { data } = useAuthSession()
  const { pathname, navigate } = useRouter()
  const [isSigningOut, setIsSigningOut] = useState(false)

  const isAuthPage = pathname === '/sign-in' || pathname === '/sign-up'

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
          <BrandLogoMark size={30} />
          <span>BridgeLab</span>
        </Link>

        <nav className="site-nav" aria-label="Primary">
          {data ? (
            <>
              <button
                type="button"
                id="nav-sign-out"
                className="btn-text"
                onClick={handleSignOut}
                disabled={isSigningOut}
              >
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </button>
              <Link
                to="/app"
                id="nav-open-app"
                className="btn btn--primary btn--sm"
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
            <>
              <Link to="/sign-in" id="nav-sign-in" className="nav-link">
                Sign in
              </Link>
              <Link
                to="/sign-up"
                id="nav-sign-up"
                className="btn btn--primary btn--sm"
              >
                Get started
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
