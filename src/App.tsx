import { useEffect } from 'react'
import './App.css'
import { RouterProvider } from './lib/router'
import { useRouter } from './lib/router-context'
import { LandingPage } from './pages/LandingPage'
import { ProtectedAppShell } from './pages/ProtectedAppShell'
import { SignInPage } from './pages/SignInPage'
import { SignUpPage } from './pages/SignUpPage'

function AppRoutes() {
  const { pathname, navigate } = useRouter()

  const isKnownRoute =
    pathname === '/' ||
    pathname === '/sign-in' ||
    pathname === '/sign-up' ||
    pathname === '/app' ||
    pathname === '/app/instructor' ||
    pathname === '/app/participant'

  useEffect(() => {
    if (!isKnownRoute) {
      navigate('/', { replace: true })
    }
  }, [isKnownRoute, navigate])

  useEffect(() => {
    if (pathname === '/sign-in') {
      document.title = 'Sign in · BridgeLab'
    } else if (pathname === '/sign-up') {
      document.title = 'Create account · BridgeLab'
    } else if (pathname === '/app/participant') {
      document.title = 'Participant Dashboard · BridgeLab'
    } else if (pathname === '/app/instructor') {
      document.title = 'Instructor Dashboard · BridgeLab'
    } else if (pathname === '/app') {
      document.title = 'Workspace · BridgeLab'
    } else {
      document.title = 'BridgeLab — Learn by doing, together.'
    }
  }, [pathname])

  if (pathname === '/sign-in') {
    return <SignInPage />
  }
  if (pathname === '/sign-up') {
    return <SignUpPage />
  }
  if (
    pathname === '/app' ||
    pathname === '/app/instructor' ||
    pathname === '/app/participant'
  ) {
    return <ProtectedAppShell />
  }

  return <LandingPage />
}

function App() {
  return (
    <RouterProvider>
      <AppRoutes />
    </RouterProvider>
  )
}

export default App
