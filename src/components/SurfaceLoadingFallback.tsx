import {
  Component,
  Suspense,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import { Navbar } from './Navbar'

interface RouteLoadingFallbackProps {
  title: string
  description: string
  includeNavbar?: boolean
}

export function RouteLoadingFallback({
  title,
  description,
  includeNavbar = false,
}: RouteLoadingFallbackProps) {
  return (
    <div className="page-shell">
      {includeNavbar && <Navbar />}
      <main className={includeNavbar ? 'auth-center' : 'gate-main'}>
        <div
          className="gate-card"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <p className="eyebrow">BridgeLab</p>
          <h1>{title}</h1>
          <p className="gate-card__text">{description}</p>
          <div className="skeleton-stack" aria-hidden="true">
            <div className="skeleton-line skeleton-line--lg" />
            <div className="skeleton-line skeleton-line--md" />
          </div>
        </div>
      </main>
    </div>
  )
}

interface DashboardLoadingFallbackProps {
  role: 'instructor' | 'participant'
}

export function DashboardLoadingFallback({
  role,
}: DashboardLoadingFallbackProps) {
  const isInstructor = role === 'instructor'
  const eyebrow = isInstructor ? 'Instructor console' : 'Participant console'
  const title = isInstructor
    ? 'Loading instructor dashboard…'
    : 'Loading participant dashboard…'
  const description = isInstructor
    ? 'Preparing your hosted sessions, task checklist, and help queue.'
    : 'Preparing your joined sessions, task workspace, and permission controls.'

  return (
    <div className="stack stack--lg">
      <section
        className="panel"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <div className="panel__header">
          <div className="panel__header-copy">
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="panel__title">{title}</h1>
            <p className="panel__subtitle">{description}</p>
          </div>
        </div>
        <div className="skeleton-stack" aria-hidden="true">
          <div className="skeleton-line skeleton-line--lg" />
          <div className="skeleton-line skeleton-line--md" />
        </div>
      </section>

      <div className="kpi-strip" aria-hidden="true">
        <div className="kpi-cell kpi-cell--skeleton">
          <div className="skeleton-line skeleton-line--sm" />
          <div className="skeleton-line skeleton-line--md" />
        </div>
        <div className="kpi-cell kpi-cell--skeleton">
          <div className="skeleton-line skeleton-line--sm" />
          <div className="skeleton-line skeleton-line--md" />
        </div>
        <div className="kpi-cell kpi-cell--skeleton">
          <div className="skeleton-line skeleton-line--sm" />
          <div className="skeleton-line skeleton-line--md" />
        </div>
        <div className="kpi-cell kpi-cell--skeleton">
          <div className="skeleton-line skeleton-line--sm" />
          <div className="skeleton-line skeleton-line--md" />
        </div>
      </div>

      <div className="panel" aria-hidden="true">
        <div className="skeleton-stack">
          <div className="skeleton-line skeleton-line--sm" />
          <div className="skeleton-row" />
          <div className="skeleton-row" />
        </div>
      </div>
    </div>
  )
}

interface PanelLoadingFallbackProps {
  title: string
  description: string
}

export function PanelLoadingFallback({
  title,
  description,
}: PanelLoadingFallbackProps) {
  return (
    <section
      className="panel"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="panel__header">
        <div className="panel__header-copy">
          <h2 className="panel__title">{title}</h2>
          <p className="panel__subtitle">{description}</p>
        </div>
      </div>
      <div className="skeleton-stack" aria-hidden="true">
        <div className="skeleton-line skeleton-line--md" />
        <div className="skeleton-block" />
      </div>
    </section>
  )
}

interface LazyChunkBoundaryProps {
  fallback: ReactNode
  surfaceName: string
  variant?: 'route' | 'panel'
  resetKey?: string
  children: ReactNode
}

interface LazyChunkBoundaryState {
  hasError: boolean
  prevResetKey?: string
}

export class LazyChunkBoundary extends Component<
  LazyChunkBoundaryProps,
  LazyChunkBoundaryState
> {
  state: LazyChunkBoundaryState = {
    hasError: false,
    prevResetKey: this.props.resetKey,
  }

  static getDerivedStateFromError(): Partial<LazyChunkBoundaryState> {
    return { hasError: true }
  }

  static getDerivedStateFromProps(
    props: LazyChunkBoundaryProps,
    state: LazyChunkBoundaryState,
  ): Partial<LazyChunkBoundaryState> | null {
    if (props.resetKey !== state.prevResetKey) {
      return {
        hasError: false,
        prevResetKey: props.resetKey,
      }
    }
    return null
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error is surfaced honestly to the user with a reload action below.
  }

  render() {
    if (this.state.hasError) {
      const { surfaceName, variant = 'panel' } = this.props

      if (variant === 'route') {
        return (
          <div className="page-shell">
            <main className="gate-main">
              <div className="gate-card" role="alert">
                <p className="eyebrow">Loading issue</p>
                <h1>Could not load {surfaceName}</h1>
                <p className="gate-card__text">
                  A network interruption prevented this view from loading.
                  Reload the page to try again.
                </p>
                <div className="gate-card__actions">
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => window.location.reload()}
                  >
                    Reload page
                  </button>
                </div>
              </div>
            </main>
          </div>
        )
      }

      return (
        <section className="panel" role="alert">
          <div className="panel__header">
            <div className="panel__header-copy">
              <h2 className="panel__title">Could not load {surfaceName}</h2>
              <p className="panel__subtitle">
                A network interruption prevented this section from loading.
                Reload the page to try again.
              </p>
            </div>
            <button
              type="button"
              className="btn btn--subtle btn--sm"
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
          </div>
        </section>
      )
    }

    return <Suspense fallback={this.props.fallback}>{this.props.children}</Suspense>
  }
}
