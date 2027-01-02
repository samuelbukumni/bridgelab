import { lazy, useEffect } from 'react'
import './App.css'
import {
  LazyChunkBoundary,
  RouteLoadingFallback,
} from './components/SurfaceLoadingFallback'
import { RouterProvider } from './lib/router'
import { useRouter } from './lib/router-context'
import { LandingPage } from './pages/LandingPage'

const SignInPage = lazy(() =>
  import('./pages/SignInPage').then((m) => ({ default: m.SignInPage })),
)
const SignUpPage = lazy(() =>
  import('./pages/SignUpPage').then((m) => ({ default: m.SignUpPage })),
)
const ProtectedAppShell = lazy(() =>
  import('./pages/ProtectedAppShell').then((m) => ({
    default: m.ProtectedAppShell,
  })),
)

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
    } else if (pathname.startsWith('/app')) {
      document.title = 'Instructor Dashboard · BridgeLab'
    } else {
      document.title = 'BridgeLab — Learn by doing, together.'
    }
  }, [pathname])

  if (pathname === '/sign-in') {
    return (
      <LazyChunkBoundary
        variant="route"
        surfaceName="sign in"
        resetKey={pathname}
        fallback={
          <RouteLoadingFallback
            includeNavbar
            title="Loading sign in…"
            description="Preparing your BridgeLab sign-in form."
          />
        }
      >
        <SignInPage />
      </LazyChunkBoundary>
    )
  }
  if (pathname === '/sign-up') {
    return (
      <LazyChunkBoundary
        variant="route"
        surfaceName="account registration"
        resetKey={pathname}
        fallback={
          <RouteLoadingFallback
            includeNavbar
            title="Loading account registration…"
            description="Preparing your BridgeLab sign-up form."
          />
        }
      >
        <SignUpPage />
      </LazyChunkBoundary>
    )
  }
  if (
    pathname === '/app' ||
    pathname === '/app/instructor' ||
    pathname === '/app/participant'
  ) {
    const appLoadingTitle =
      pathname === '/app/participant'
        ? 'Loading participant workspace…'
        : pathname === '/app/instructor'
          ? 'Loading instructor workspace…'
          : 'Loading your workspace…'
    const appLoadingDescription =
      pathname === '/app/participant'
        ? 'Preparing your participant console and workshop tasks.'
        : pathname === '/app/instructor'
          ? 'Preparing your instructor console and workshop sessions.'
          : 'Preparing your BridgeLab session view.'

    return (
      <LazyChunkBoundary
        variant="route"
        surfaceName="workspace"
        resetKey={pathname}
        fallback={
          <RouteLoadingFallback
            title={appLoadingTitle}
            description={appLoadingDescription}
          />
        }
      >
        <ProtectedAppShell />
      </LazyChunkBoundary>
    )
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
