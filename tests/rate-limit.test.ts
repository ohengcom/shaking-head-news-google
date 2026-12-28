import { afterEach, describe, expect, it } from 'vitest'
import {
  checkMemoryRateLimit,
  getClientIpKey,
  isCrossSiteRequest,
  resetServerRateLimitsForTests,
  tryConsumeRefreshCooldown,
} from '@/lib/server/rate-limit'

describe('server in-memory rate limit & request hardening', () => {
  afterEach(() => {
    resetServerRateLimitsForTests()
  })

  it('enforces sliding window limits and recovers after window expiry', () => {
    const start = 1_700_000_000_000
    expect(checkMemoryRateLimit('ip:1.2.3.4', { limit: 2, windowSeconds: 60, now: start }).allowed).toBe(
      true
    )
    expect(
      checkMemoryRateLimit('ip:1.2.3.4', { limit: 2, windowSeconds: 60, now: start + 1_000 })
        .allowed
    ).toBe(true)

    const blocked = checkMemoryRateLimit('ip:1.2.3.4', {
      limit: 2,
      windowSeconds: 60,
      now: start + 2_000,
    })
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(58)

    const recovered = checkMemoryRateLimit('ip:1.2.3.4', {
      limit: 2,
      windowSeconds: 60,
      now: start + 61_000,
    })
    expect(recovered.allowed).toBe(true)
  })

  it('enforces refresh cooldown windows per scope key', () => {
    const t0 = 1_700_000_000_000
    expect(tryConsumeRefreshCooldown('home:global', 30_000, t0).allowed).toBe(true)
    const throttled = tryConsumeRefreshCooldown('home:global', 30_000, t0 + 5_000)
    expect(throttled.allowed).toBe(false)
    expect(throttled.retryAfterSeconds).toBe(25)
    expect(tryConsumeRefreshCooldown('home:global', 30_000, t0 + 30_000).allowed).toBe(true)
  })

  it('blocks cross-site POST requests while allowing same-origin Cloud Run proxied requests', () => {
    const crossSiteSecFetch = new Request('https://shn-news.cloud.run/api/rss/fetch', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'cross-site' },
    })
    expect(isCrossSiteRequest(crossSiteSecFetch)).toBe(true)

    const crossOrigin = new Request('https://shn-news.cloud.run/api/rss/fetch', {
      method: 'POST',
      headers: { origin: 'https://evil.example.com' },
    })
    expect(isCrossSiteRequest(crossOrigin)).toBe(true)

    const sameOrigin = new Request('https://shn-news.cloud.run/api/rss/fetch', {
      method: 'POST',
      headers: {
        origin: 'https://shn-news.cloud.run',
        'sec-fetch-site': 'same-origin',
      },
    })
    expect(isCrossSiteRequest(sameOrigin)).toBe(false)

    // Cloud Run container sees http://0.0.0.0:8080 internally with X-Forwarded-* headers.
    const cloudRunProxied = new Request('http://0.0.0.0:8080/api/rss/fetch', {
      method: 'POST',
      headers: {
        origin: 'https://shn-news.cloud.run',
        'x-forwarded-host': 'shn-news.cloud.run',
        'x-forwarded-proto': 'https',
        'sec-fetch-site': 'same-origin',
      },
    })
    expect(isCrossSiteRequest(cloudRunProxied)).toBe(false)
  })

  it('extracts rightmost forwarded client IP to resist X-Forwarded-For spoofing on Cloud Run', () => {
    const req = new Request('https://shn-news.cloud.run/api/home', {
      headers: { 'x-forwarded-for': '198.51.100.99, 203.0.113.10' },
    })
    expect(getClientIpKey(req)).toBe('203.0.113.10')
  })
})
