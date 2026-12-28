import { NextRequest, NextResponse } from 'next/server'
import { getHomeData } from '@/lib/server/aggregator'
import {
  checkMemoryRateLimit,
  getClientIpKey,
  tryConsumeRefreshCooldown,
} from '@/lib/server/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const REFRESH_COOLDOWN_MS = 30_000

export async function GET(request: NextRequest) {
  const requestedRefresh = request.nextUrl.searchParams.get('refresh') === '1'
  let allowRefresh = false
  let refreshThrottled = false

  if (requestedRefresh) {
    const ipKey = getClientIpKey(request)
    const rate = checkMemoryRateLimit(`home-refresh:${ipKey}`, {
      limit: 6,
      windowSeconds: 60,
    })
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, error: '刷新过于频繁，请稍后再试' },
        {
          status: 429,
          headers: {
            'Cache-Control': 'no-store',
            'Retry-After': String(rate.retryAfterSeconds),
          },
        }
      )
    }

    const cooldown = tryConsumeRefreshCooldown('home-refresh:global', REFRESH_COOLDOWN_MS)
    if (cooldown.allowed) {
      allowRefresh = true
    } else {
      refreshThrottled = true
    }
  }

  const payload = await getHomeData({ refresh: allowRefresh })
  const isDegraded = payload.errors.length > 0 || !payload.daily60s

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      'Cache-Control':
        requestedRefresh || isDegraded
          ? 'no-store'
          : 'public, s-maxage=120, stale-while-revalidate=300',
      ...(refreshThrottled ? { 'X-Refresh-Cooldown': '1' } : {}),
    },
  })
}
