'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

const RELOAD_WINDOW_MS = 5 * 60 * 1000
const MAX_RELOADS_PER_WINDOW = 3
const SOFT_REFRESH_AFTER_HIDDEN_MS = 10 * 60 * 1000

const RELOAD_STATE_KEY = '__shn_google_reload_state__'
const PENDING_RELOAD_KEY = '__shn_google_pending_reload__'

function getErrorMessage(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Error) return value.message
  if (value && typeof value === 'object' && 'message' in value) {
    const msg = (value as { message?: unknown }).message
    if (typeof msg === 'string') return msg
  }
  return ''
}

function looksLikeChunkLoadError(message: string): boolean {
  const normalized = message.toLowerCase()
  return (
    normalized.includes('chunkloaderror') ||
    normalized.includes('loading chunk') ||
    normalized.includes('css chunk load failed') ||
    normalized.includes('failed to fetch dynamically imported module') ||
    normalized.includes('importing a module script failed') ||
    normalized.includes('error loading dynamically imported module')
  )
}

function looksLikeHashedNextAsset(url: string): boolean {
  try {
    const parsed = new URL(url, window.location.href)
    return (
      parsed.pathname.includes('/_next/static/') &&
      (parsed.pathname.endsWith('.js') || parsed.pathname.endsWith('.css'))
    )
  } catch {
    return false
  }
}

function readReloadState(): { windowStart: number; count: number } {
  if (typeof sessionStorage === 'undefined') {
    return { windowStart: Date.now(), count: 0 }
  }
  try {
    const raw = sessionStorage.getItem(RELOAD_STATE_KEY)
    if (!raw) return { windowStart: Date.now(), count: 0 }
    const parsed = JSON.parse(raw) as { windowStart?: unknown; count?: unknown }
    return {
      windowStart: typeof parsed.windowStart === 'number' ? parsed.windowStart : Date.now(),
      count: typeof parsed.count === 'number' ? parsed.count : 0,
    }
  } catch {
    return { windowStart: Date.now(), count: 0 }
  }
}

function writeReloadState(state: { windowStart: number; count: number }) {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(RELOAD_STATE_KEY, JSON.stringify(state))
  } catch {
    // Ignore private-mode storage errors.
  }
}

function markPendingReload(reason: string) {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(PENDING_RELOAD_KEY, reason || '1')
  } catch {
    // Ignore.
  }
}

function clearPendingReload() {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.removeItem(PENDING_RELOAD_KEY)
  } catch {
    // Ignore.
  }
}

function hasPendingReload(): boolean {
  if (typeof sessionStorage === 'undefined') return false
  try {
    return Boolean(sessionStorage.getItem(PENDING_RELOAD_KEY))
  } catch {
    return false
  }
}

function canHardReloadNow(): boolean {
  const now = Date.now()
  const state = readReloadState()
  const nextState = now - state.windowStart < RELOAD_WINDOW_MS ? state : { windowStart: now, count: 0 }
  if (nextState.count >= MAX_RELOADS_PER_WINDOW) {
    return false
  }
  writeReloadState({ windowStart: nextState.windowStart, count: nextState.count + 1 })
  return true
}

function triggerHardReload(reason: string) {
  if (typeof window === 'undefined') return
  if (!navigator.onLine) {
    markPendingReload(reason)
    return
  }
  if (!canHardReloadNow()) {
    markPendingReload(reason)
    return
  }
  clearPendingReload()
  window.location.reload()
}

/**
 * Automatically recovers from stale hashed `/_next/static/` chunk failures
 * after a new Cloud Run `--no-build` deployment while capping reload frequency.
 */
export function RuntimeRecovery() {
  const router = useRouter()
  const lastHiddenAtRef = useRef<number | null>(null)

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        lastHiddenAtRef.current = Date.now()
        return
      }

      const hiddenAt = lastHiddenAtRef.current
      lastHiddenAtRef.current = null

      if (hasPendingReload()) {
        triggerHardReload('pending_reload')
        return
      }

      if (hiddenAt && Date.now() - hiddenAt >= SOFT_REFRESH_AFTER_HIDDEN_MS) {
        try {
          router.refresh()
        } catch {
          // Ignore refresh failure; chunk errors trigger hard recovery.
        }
      }
    }

    const onOnline = () => {
      if (hasPendingReload()) {
        triggerHardReload('back_online')
      }
    }

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const msg = getErrorMessage(event.reason)
      if (looksLikeChunkLoadError(msg)) {
        triggerHardReload(`rejection:${msg}`)
      }
    }

    const onWindowError = (event: Event) => {
      if (event instanceof ErrorEvent) {
        const msg = getErrorMessage(event.error || event.message)
        if (looksLikeChunkLoadError(msg)) {
          triggerHardReload(`error:${msg}`)
        }
        return
      }

      const target = event.target
      if (target instanceof HTMLScriptElement && target.src && looksLikeHashedNextAsset(target.src)) {
        triggerHardReload(`script:${target.src}`)
      } else if (
        target instanceof HTMLLinkElement &&
        target.href &&
        looksLikeHashedNextAsset(target.href)
      ) {
        triggerHardReload(`link:${target.href}`)
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('online', onOnline)
    window.addEventListener('unhandledrejection', onUnhandledRejection)
    window.addEventListener('error', onWindowError, true)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('unhandledrejection', onUnhandledRejection)
      window.removeEventListener('error', onWindowError, true)
    }
  }, [router])

  return null
}
