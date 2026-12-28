import { NextRequest, NextResponse } from 'next/server'
import { HOT_BOARD_KEYS, type HotBoardKey } from '@/types/news'
import { getHotBoard } from '@/lib/server/aggregator'
import {
  checkMemoryRateLimit,
  getClientIpKey,
  tryConsumeRefreshCooldown,
} from '@/lib/server/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const BOARD_KEY_SET = new Set<string>(HOT_BOARD_KEYS)
const REFRESH_COOLDOWN_MS = 30_000

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ key: string }> }
) {
  const { key } = await context.params
  if (!BOARD_KEY_SET.has(key)) {
    return NextResponse.json(
      { ok: false, error: `不支持的热榜类型: ${key}` },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const requestedRefresh = request.nextUrl.searchParams.get('refresh') === '1'
  const boardKey = key as HotBoardKey
  let allowRefresh = false
  let refreshThrottled = false

  if (requestedRefresh) {
    const ipKey = getClientIpKey(request)
    const rate = checkMemoryRateLimit(`board-refresh:${ipKey}`, {
      limit: 12,
      windowSeconds: 60,
    })
    if (!rate.allowed) {
      return NextResponse.json(
        { ok: false, key: boardKey, items: [], error: '刷新过于频繁，请稍后再试' },
        {
          status: 429,
          headers: {
            'Cache-Control': 'no-store',
            'Retry-After': String(rate.retryAfterSeconds),
          },
        }
      )
    }

    const cooldown = tryConsumeRefreshCooldown(`board-refresh:${boardKey}`, REFRESH_COOLDOWN_MS)
    if (cooldown.allowed) {
      allowRefresh = true
    } else {
      refreshThrottled = true
    }
  }

  try {
    const items = await getHotBoard(boardKey, allowRefresh)
    const isEmpty = items.length === 0
    return NextResponse.json(
      {
        ok: true,
        key: boardKey,
        generatedAt: new Date().toISOString(),
        items,
      },
      {
        status: 200,
        headers: {
          'Cache-Control':
            requestedRefresh || isEmpty
              ? 'no-store'
              : 'public, s-maxage=180, stale-while-revalidate=300',
          ...(refreshThrottled ? { 'X-Refresh-Cooldown': '1' } : {}),
        },
      }
    )
  } catch (error) {
    const message =
      process.env.NODE_ENV === 'production'
        ? '热榜暂时不可用，请稍后重试'
        : error instanceof Error
          ? error.message
          : '热榜拉取失败'
    return NextResponse.json(
      { ok: false, key: boardKey, items: [], error: message },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
