import { NextRequest, NextResponse } from 'next/server'
import { getBriefData } from '@/lib/server/aggregator'
import {
  checkMemoryRateLimit,
  getClientIpKey,
  tryConsumeRefreshCooldown,
} from '@/lib/server/rate-limit'
import type { BriefLanguage } from '@/types/news'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const REFRESH_COOLDOWN_MS = 30_000

export async function GET(request: NextRequest) {
  const rawLang = request.nextUrl.searchParams.get('lang')?.trim().toLowerCase()
  const lang: BriefLanguage = rawLang === 'en' ? 'en' : 'zh'
  const requestedRefresh = request.nextUrl.searchParams.get('refresh') === '1'

  let allowRefresh = false
  let refreshThrottled = false

  if (requestedRefresh) {
    const ipKey = getClientIpKey(request)
    const rate = checkMemoryRateLimit(`brief-refresh:${ipKey}`, {
      limit: 6,
      windowSeconds: 60,
    })
    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            lang === 'en'
              ? 'Too many refresh requests. Please wait a moment.'
              : '刷新过于频繁，请稍后再试',
        },
        {
          status: 429,
          headers: {
            'Cache-Control': 'no-store',
            'Retry-After': String(rate.retryAfterSeconds),
          },
        }
      )
    }

    const cooldown = tryConsumeRefreshCooldown(`brief-refresh:${lang}`, REFRESH_COOLDOWN_MS)
    if (cooldown.allowed) {
      allowRefresh = true
    } else {
      refreshThrottled = true
    }
  }

  try {
    const payload = await getBriefData(lang, { refresh: allowRefresh })
    const isEmptyOrStaticFallback = payload.items.length === 0 || payload.provider === 'fallback'

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        'Cache-Control':
          requestedRefresh || isEmptyOrStaticFallback
            ? 'no-store'
            : payload.fallbackUsed
              ? 'public, max-age=60, s-maxage=120, stale-while-revalidate=300'
              : 'public, max-age=120, s-maxage=300, stale-while-revalidate=600',
        ...(refreshThrottled ? { 'X-Refresh-Cooldown': '1' } : {}),
      },
    })
  } catch (error) {
    const fallbackMessage =
      lang === 'en' ? 'Daily brief temporarily unavailable' : '今日简报暂时不可用'
    const message =
      process.env.NODE_ENV !== 'production' && error instanceof Error && error.message
        ? error.message
        : fallbackMessage
    return NextResponse.json(
      { ok: false, error: message },
      {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      }
    )
  }
}
