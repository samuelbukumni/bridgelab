import { useCallback, useEffect, useRef, useState } from 'react'
import type { DataResult } from './postgrest'

export interface PollingHookOptions {
  enabled: boolean
  intervalMs?: number
  resetKey?: string | null
}

export interface PollingHookState<T> {
  data: T | null
  error: string | null
  notConnected: boolean
  isLoading: boolean
  isRefreshing: boolean
  lastSyncedAt: number | null
  refresh: () => Promise<void>
}

interface InternalPollState<T> {
  key: string | null
  data: T | null
  error: string | null
  notConnected: boolean
  isLoading: boolean
  isRefreshing: boolean
  lastSyncedAt: number | null
}

/**
 * Predictable PostgREST polling hook (default 4s interval).
 * - Pauses automatically while the browser tab is hidden and re-syncs on return.
 * - Never fabricates data on failure; surfaces exact backend/config error state.
 */
export function usePolling<T>(
  fetcher: () => Promise<DataResult<T>>,
  options: PollingHookOptions,
): PollingHookState<T> {
  const { enabled, intervalMs = 4000, resetKey = null } = options

  const [state, setState] = useState<InternalPollState<T>>({
    key: resetKey,
    data: null,
    error: null,
    notConnected: false,
    isLoading: false,
    isRefreshing: false,
    lastSyncedAt: null,
  })

  const fetcherRef = useRef(fetcher)
  const inFlightRef = useRef(false)
  const mountedRef = useRef(true)
  const activeKeyRef = useRef<string | null>(resetKey)

  useEffect(() => {
    fetcherRef.current = fetcher
  }, [fetcher])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const runFetch = useCallback(
    async (targetKey: string | null, isInitial: boolean) => {
      if (inFlightRef.current) return
      inFlightRef.current = true

      setState((prev) => {
        const sameKey = prev.key === targetKey
        return {
          key: targetKey,
          data: sameKey ? prev.data : null,
          error: sameKey ? prev.error : null,
          notConnected: sameKey ? prev.notConnected : false,
          isLoading: isInitial || !sameKey || prev.data === null,
          isRefreshing: !isInitial && sameKey && prev.data !== null,
          lastSyncedAt: sameKey ? prev.lastSyncedAt : null,
        }
      })

      try {
        const result = await fetcherRef.current()
        if (!mountedRef.current || activeKeyRef.current !== targetKey) return

        if (result.ok) {
          setState({
            key: targetKey,
            data: result.data,
            error: null,
            notConnected: false,
            isLoading: false,
            isRefreshing: false,
            lastSyncedAt: Date.now(),
          })
        } else {
          setState((prev) => ({
            key: targetKey,
            data: prev.key === targetKey ? prev.data : null,
            error: result.error,
            notConnected: result.notConnected,
            isLoading: false,
            isRefreshing: false,
            lastSyncedAt: prev.key === targetKey ? prev.lastSyncedAt : null,
          }))
        }
      } catch (err) {
        if (!mountedRef.current || activeKeyRef.current !== targetKey) return
        console.error('[BridgeLab Polling]', err)
        setState((prev) => ({
          key: targetKey,
          data: prev.key === targetKey ? prev.data : null,
          error: 'Unable to sync with BridgeLab right now. Check your connection and try again.',
          notConnected: false,
          isLoading: false,
          isRefreshing: false,
          lastSyncedAt: prev.key === targetKey ? prev.lastSyncedAt : null,
        }))
      } finally {
        inFlightRef.current = false
      }
    },
    [],
  )

  const refresh = useCallback(async () => {
    if (!enabled) return
    await runFetch(resetKey, false)
  }, [enabled, resetKey, runFetch])

  useEffect(() => {
    activeKeyRef.current = resetKey
    if (!enabled) {
      return
    }

    const kickoff = window.setTimeout(() => {
      void runFetch(resetKey, true)
    }, 0)

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runFetch(resetKey, false)
      }
    }, intervalMs)

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runFetch(resetKey, false)
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      window.clearTimeout(kickoff)
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled, intervalMs, resetKey, runFetch])

  if (!enabled) {
    return {
      data: null,
      error: null,
      notConnected: false,
      isLoading: false,
      isRefreshing: false,
      lastSyncedAt: null,
      refresh,
    }
  }

  const matchesKey = state.key === resetKey

  return {
    data: matchesKey ? state.data : null,
    error: matchesKey ? state.error : null,
    notConnected: matchesKey ? state.notConnected : false,
    isLoading: matchesKey ? state.isLoading : true,
    isRefreshing: matchesKey ? state.isRefreshing : false,
    lastSyncedAt: matchesKey ? state.lastSyncedAt : null,
    refresh,
  }
}

/**
 * Lightweight client clock tick for live permission countdowns (`mm:ss`) and
 * relative presence recency without triggering backend calls.
 */
export function useNowTick(enabled = true, intervalMs = 1000): number {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [enabled, intervalMs])

  return nowMs
}
