import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { fetchAggregatedRssFeeds, getCachedRssFeed } from '@/lib/server/aggregator'
import {
  checkMemoryRateLimit,
  getClientIpKey,
  isCrossSiteRequest,
  tryConsumeRefreshCooldown,
} from '@/lib/server/rate-limit'
import { SsrfError } from '@/lib/server/ssrf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_REQUEST_BODY_BYTES = 16 * 1024
const REFRESH_COOLDOWN_MS = 30_000

const SingleFeedSchema = z.object({
  url: z.string().trim().min(1, '请提供 RSS 订阅地址').max(2048),
  refresh: z.boolean().optional(),
})

const AggregateFeedsSchema = z.object({
  sources: z
    .array(
      z.object({
        name: z.string().trim().max(200).optional(),
        url: z.string().trim().min(1).max(2048),
      })
    )
    .min(1, '请至少提供一个订阅源')
    .max(10, '单次最多聚合 10 个订阅源'),
  refresh: z.boolean().optional(),
})

const RequestBodySchema = z.union([SingleFeedSchema, AggregateFeedsSchema])

export async function POST(request: NextRequest) {
  if (isCrossSiteRequest(request)) {
    return NextResponse.json(
      { ok: false, error: '禁止跨站调用 RSS 代理接口' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const ipKey = getClientIpKey(request)
  const rate = checkMemoryRateLimit(`rss-fetch:${ipKey}`, {
    limit: 30,
    windowSeconds: 60,
  })
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: '请求过于频繁，请稍后再试' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(rate.retryAfterSeconds),
        },
      }
    )
  }

  const declaredLength = Number(request.headers.get('content-length') || 0)
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: '请求体过大' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  let body: unknown
  try {
    const raw = await request.text()
    if (Buffer.byteLength(raw, 'utf8') > MAX_REQUEST_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: '请求体过大' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json(
      { ok: false, error: '请求体必须为合法 JSON' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const parsedBody = RequestBodySchema.safeParse(body)
  if (!parsedBody.success) {
    return NextResponse.json(
      { ok: false, error: parsedBody.error.issues[0]?.message || '请求参数无效' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const requestedRefresh = Boolean(parsedBody.data.refresh)

  try {
    if ('sources' in parsedBody.data) {
      const allowRefresh =
        requestedRefresh &&
        tryConsumeRefreshCooldown(`rss-agg:${ipKey}`, REFRESH_COOLDOWN_MS).allowed
      const aggregated = await fetchAggregatedRssFeeds(parsedBody.data.sources, {
        refresh: allowRefresh,
      })
      return NextResponse.json(aggregated, {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      })
    }

    const normalizedUrl = parsedBody.data.url.trim().toLowerCase()
    const allowRefresh =
      requestedRefresh &&
      tryConsumeRefreshCooldown(`rss-url:${normalizedUrl}`, REFRESH_COOLDOWN_MS).allowed
    const feed = await getCachedRssFeed(parsedBody.data.url, {
      refresh: allowRefresh,
      maxItems: 30,
    })

    return NextResponse.json(feed, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    if (error instanceof SsrfError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const message =
      process.env.NODE_ENV === 'production'
        ? 'RSS 源暂时无法解析，请稍后重试'
        : error instanceof Error
          ? error.message
          : 'RSS 解析失败'
    return NextResponse.json(
      { ok: false, error: message },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
