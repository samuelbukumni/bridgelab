import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react'
import {
  RouterContext,
  useRouter,
  type RouterContextValue,
} from './router-context'

interface LocationState {
  pathname: string
  search: string
}

function normalizePathname(rawPathname: string): string {
  if (!rawPathname || rawPathname === '/') {
    return '/'
  }
  const normalized = rawPathname.replace(/\/+$/, '')
  return normalized || '/'
}

function readWindowLocation(): LocationState {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '' }
  }
  return {
    pathname: normalizePathname(window.location.pathname || '/'),
    search: window.location.search || '',
  }
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<LocationState>(readWindowLocation)

  useEffect(() => {
    const handlePopState = () => {
      setLocation(readWindowLocation())
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    const targetUrl = new URL(to, window.location.origin)
    const nextLocation: LocationState = {
      pathname: normalizePathname(targetUrl.pathname || '/'),
      search: targetUrl.search || '',
    }

    if (options?.replace) {
      window.history.replaceState(
        null,
        '',
        `${nextLocation.pathname}${nextLocation.search}`,
      )
    } else {
      window.history.pushState(
        null,
        '',
        `${nextLocation.pathname}${nextLocation.search}`,
      )
    }

    setLocation(nextLocation)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  const value = useMemo<RouterContextValue>(
    () => ({
      pathname: location.pathname,
      search: location.search,
      searchParams: new URLSearchParams(location.search),
      navigate,
    }),
    [location.pathname, location.search, navigate],
  )

  return (
    <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
  )
}

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
  replace?: boolean
}

export function Link({ to, replace, onClick, children, ...rest }: LinkProps) {
  const { navigate } = useRouter()

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      rest.target === '_blank'
    ) {
      return
    }
    event.preventDefault()
    navigate(to, { replace })
  }

  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  )
}
