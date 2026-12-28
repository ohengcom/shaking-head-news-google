import type { NextRequest } from 'next/server'

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

const MAX_RATE_LIMIT_KEYS = 4_096
const MAX_COOLDOWN_KEYS = 256

const slidingWindows = new Map<string, number[]>()
const refreshCooldowns = new Map<string, number>()

function pruneBuckets(now: number, maxWindowMs: number): void {
  if (slidingWindows.size <= MAX_RATE_LIMIT_KEYS) return
  for (const [key, timestamps] of slidingWindows.entries()) {
    const last = timestamps[timestamps.length - 1]
    if (last === undefined || now - last >= maxWindowMs) {
      slidingWindows.delete(key)
    }
  }
  while (slidingWindows.size > MAX_RATE_LIMIT_KEYS) {
    const oldest = slidingWindows.keys().next().value
    if (oldest === undefined) break
    slidingWindows.delete(oldest)
  }
}

/**
 * In-memory sliding-window rate limiter designed for single-instance
 * Google Cloud Run Starter Tier (`max=1`) with zero external storage quota cost.
 */
export function checkMemoryRateLimit(
  identifier: string,
  options: { limit: number; windowSeconds: number; now?: number }
): RateLimitResult {
  const now = options.now ?? Date.now()
  const windowMs = Math.max(1, options.windowSeconds) * 1000
  const cutoff = now - windowMs

  const existing = slidingWindows.get(identifier) ?? []
  const recent = existing.filter((ts) => ts > cutoff)

  if (recent.length >= options.limit) {
    slidingWindows.set(identifier, recent)
    const oldestInWindow = recent[0] ?? now
    const retryAfterMs = Math.max(1000, oldestInWindow + windowMs - now)
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    }
  }

  recent.push(now)
  slidingWindows.set(identifier, recent)
  pruneBuckets(now, windowMs)

  return {
    allowed: true,
    remaining: Math.max(0, options.limit - recent.length),
    retryAfterSeconds: 0,
  }
}

/**
 * Cooldown guard for expensive `?refresh=1` cache-bypass requests so rapid
 * refresh clicks or automated loops cannot hammer upstream sources.
 */
export function tryConsumeRefreshCooldown(
  scopeKey: string,
  cooldownMs: number,
  now = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  const expiresAt = refreshCooldowns.get(scopeKey)
  if (expiresAt !== undefined && now < expiresAt) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((expiresAt - now) / 1000)),
    }
  }

  if (refreshCooldowns.size >= MAX_COOLDOWN_KEYS) {
    for (const [key, exp] of refreshCooldowns.entries()) {
      if (now >= exp) refreshCooldowns.delete(key)
    }
    while (refreshCooldowns.size >= MAX_COOLDOWN_KEYS) {
      const oldest = refreshCooldowns.keys().next().value
      if (oldest === undefined) break
      refreshCooldowns.delete(oldest)
    }
  }

  refreshCooldowns.set(scopeKey, now + cooldownMs)
  return { allowed: true, retryAfterSeconds: 0 }
}

/**
 * Extract a stable client IP key from Cloud Run / reverse-proxy headers.
 *
 * On Google Cloud Run (behind Google Front End), GFE appends the connecting
 * client's real IP to the end of `X-Forwarded-For`, so reading the rightmost
 * entry prevents clients from bypassing per-IP rate limits with a spoofed
 * leading `X-Forwarded-For` header.
 */
export function getClientIpKey(request: Pick<NextRequest, 'headers'>): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const parts = forwarded
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
    const rightmost = parts[parts.length - 1]
    if (rightmost) return rightmost.slice(0, 64)
  }

  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp.slice(0, 64)

  return 'unknown'
}

/**
 * Reject cross-site state-changing/proxy POST calls using Fetch Metadata
 * (`Sec-Fetch-Site`) and `Origin` verification.
 */
export function isCrossSiteRequest(request: Pick<Request, 'url' | 'headers'>): boolean {
  const fetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase()
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return true
  }

  const origin = request.headers.get('origin')?.trim()
  if (!origin) {
    return false
  }

  try {
    const originHost = new URL(origin).origin
    const requestUrl = new URL(request.url)

    if (originHost === requestUrl.origin) {
      return false
    }

    // Cloud Run forwards public host/proto via X-Forwarded-* while internal
    // request.url may reflect localhost/container port.
    const forwardedHost =
      request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      request.headers.get('host')?.trim()
    const forwardedProto =
      request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
      requestUrl.protocol.replace(/:$/, '')

    if (forwardedHost) {
      const publicOrigin = new URL(`${forwardedProto}://${forwardedHost}`).origin
      if (originHost === publicOrigin) {
        return false
      }
    }

    return true
  } catch {
    return true
  }
}

export function resetServerRateLimitsForTests(): void {
  slidingWindows.clear()
  refreshCooldowns.clear()
}
