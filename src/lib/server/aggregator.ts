/**
 * Pure Node.js news aggregator for the Google Cloud Run edition.
 *
 * Upstream parsing contracts adapted from the MIT-licensed `vikiboss/60s`
 * project (https://github.com/vikiboss/60s). Supports an optional self-hosted
 * 60s Worker (server-side only via `SIXTY_S_WORKER_BASE_URL`) with automatic
 * fallback to public upstream sources. No cookies or tokens are hardcoded.
 */

import type {
  AiNewsItem,
  AiNewsPayload,
  BriefApiResponse,
  BriefItem,
  BriefLanguage,
  BriefProvider,
  Daily60sPayload,
  HomeApiResponse,
  HomeSourceError,
  HotBoardItem,
  HotBoardKey,
  RssFeedResponse,
} from '@/types/news'
import { decodeHtmlEntities, parseFeedXml } from '@/lib/server/rss'
import { safeFetchRssXml } from '@/lib/server/ssrf'

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36'

const DEFAULT_SIXTY_S_WORKER_BASE_URL = 'https://60s.oheng.com/v3'
const WORKER_TIMEOUT_MS = 5_000
const UPSTREAM_TIMEOUT_MS = 6_000
const MAX_CACHE_ENTRIES = 96
const STALE_GRACE_MS = 60 * 60 * 1000
const BOARD_TTL_MS = 5 * 60 * 1000
const AI_NEWS_TTL_MS = 10 * 60 * 1000
const DAILY_60S_TTL_MS = 20 * 60 * 1000
const ENGLISH_BRIEF_TTL_MS = 15 * 60 * 1000
const RSS_FEED_TTL_MS = 5 * 60 * 1000

const ENGLISH_BRIEF_PRIMARY = {
  url: 'https://feeds.bbci.co.uk/news/rss.xml',
  sourceName: 'BBC Top Stories',
  provider: 'bbc-rss' as const,
}

const ENGLISH_BRIEF_FALLBACK = {
  url: 'https://feeds.npr.org/1001/rss.xml',
  sourceName: 'NPR Top News',
  provider: 'npr-rss' as const,
}

const WORKER_BOARD_PATHS: Record<HotBoardKey, string> = {
  weibo: '/weibo',
  bili: '/bili',
  zhihu: '/zhihu',
  baidu: '/baidu/hot',
  toutiao: '/toutiao',
  douyin: '/douyin',
  quark: '/quark',
  history: '/history',
  'it-news': '/it-news',
}

function isSixtySWorkerEnabled(): boolean {
  const raw = process.env.SIXTY_S_WORKER_ENABLED?.trim().toLowerCase()
  return raw !== 'false'
}

function getSixtySWorkerBaseUrl(): string {
  const raw =
    process.env.SIXTY_S_WORKER_BASE_URL?.trim() ||
    process.env.HOT_LIST_API_BASE_URL?.trim() ||
    DEFAULT_SIXTY_S_WORKER_BASE_URL
  return raw.replace(/\/+$/, '')
}

function getSixtySWorkerApiKey(): string | undefined {
  const raw =
    process.env.SIXTY_S_WORKER_API_KEY?.trim() || process.env.HOT_LIST_API_KEY?.trim()
  return raw || undefined
}

function getWorkerCacheScope(): string {
  return isSixtySWorkerEnabled() ? `worker:${getSixtySWorkerBaseUrl()}` : 'direct'
}

interface CacheEntry {
  expiresAt: number
  staleUntil: number
  value: unknown
}

const memoryCache = new Map<string, CacheEntry>()
const inFlight = new Map<string, Promise<unknown>>()

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null
}

function asString(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function formatHotScore(score: number): string {
  if (!Number.isFinite(score) || score <= 0) return ''
  return score >= 10_000 ? `${Math.round(score / 100) / 100}w` : String(Math.round(score))
}

function normalizeHttpsUrl(raw: unknown): string {
  const value = asString(raw).trim()
  if (!value) return ''
  if (value.startsWith('//')) return `https:${value}`
  if (value.startsWith('http://')) return `https://${value.slice('http://'.length)}`
  return value.startsWith('https://') ? value : ''
}

export function getShanghaiDateParts(offsetDays = 0): {
  year: string
  month: string
  day: string
  iso: string
  weekday: string
} {
  const target = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000)
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  })
  const parts = formatter.formatToParts(target)
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || ''
  const year = pick('year')
  const month = pick('month')
  const day = pick('day')
  const weekdayMap: Record<string, string> = {
    Sun: '星期日',
    Mon: '星期一',
    Tue: '星期二',
    Wed: '星期三',
    Thu: '星期四',
    Fri: '星期五',
    Sat: '星期六',
  }
  return {
    year,
    month,
    day,
    iso: `${year}-${month}-${day}`,
    weekday: weekdayMap[pick('weekday')] || '',
  }
}

function pruneExpiredCacheEntries(now: number): void {
  for (const [key, entry] of memoryCache.entries()) {
    if (now >= entry.staleUntil) {
      memoryCache.delete(key)
    }
  }
}

function readCache<T>(key: string): T | null {
  const now = Date.now()
  const entry = memoryCache.get(key)
  if (!entry) return null
  if (now >= entry.staleUntil) {
    memoryCache.delete(key)
    return null
  }
  if (now >= entry.expiresAt) {
    return null
  }
  // Refresh LRU order.
  memoryCache.delete(key)
  memoryCache.set(key, entry)
  return entry.value as T
}

function readStaleCache<T>(key: string): T | null {
  const now = Date.now()
  const entry = memoryCache.get(key)
  if (!entry) return null
  if (now >= entry.staleUntil) {
    memoryCache.delete(key)
    return null
  }
  return entry.value as T
}

function writeCache(key: string, value: unknown, ttlMs: number): void {
  const now = Date.now()
  pruneExpiredCacheEntries(now)
  if (memoryCache.has(key)) {
    memoryCache.delete(key)
  }
  while (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value
    if (oldestKey === undefined) break
    memoryCache.delete(oldestKey)
  }
  memoryCache.set(key, {
    expiresAt: now + ttlMs,
    staleUntil: now + ttlMs + STALE_GRACE_MS,
    value,
  })
}

export function clearAggregatorCache(): void {
  memoryCache.clear()
  inFlight.clear()
}

export function getAggregatorCacheSize(): number {
  return memoryCache.size
}

function isNonEmpty(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  if (isRecord(value)) {
    if (Array.isArray(value.news)) return value.news.length > 0
    if (Array.isArray(value.items)) return value.items.length > 0
    return Object.keys(value).length > 0
  }
  return false
}

async function resolveCached<T>(
  cacheKey: string,
  ttlMs: number,
  forceRefresh: boolean,
  loader: () => Promise<T>
): Promise<T> {
  if (!forceRefresh) {
    const cached = readCache<T>(cacheKey)
    if (cached !== null) return cached
  }

  const existing = inFlight.get(cacheKey)
  if (existing) {
    return existing as Promise<T>
  }

  const promise = (async () => {
    try {
      const value = await loader()
      if (isNonEmpty(value)) {
        writeCache(cacheKey, value, ttlMs)
      }
      return value
    } catch (error) {
      const stale = readStaleCache<T>(cacheKey)
      if (stale !== null) {
        return stale
      }
      throw error
    }
  })()

  inFlight.set(cacheKey, promise)
  try {
    return await promise
  } finally {
    inFlight.delete(cacheKey)
  }
}

async function fetchUpstream(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = UPSTREAM_TIMEOUT_MS
): Promise<Response> {
  const response = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json, text/html, text/xml, text/plain, */*',
      ...headers,
    },
    signal: AbortSignal.timeout(timeoutMs),
  })

  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new Error(`Upstream ${new URL(url).hostname} returned HTTP ${response.status}`)
  }

  return response
}

async function fetchUpstreamJson(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = UPSTREAM_TIMEOUT_MS
): Promise<unknown> {
  const response = await fetchUpstream(url, headers, timeoutMs)
  return response.json()
}

async function fetchUpstreamText(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = UPSTREAM_TIMEOUT_MS
): Promise<string> {
  const response = await fetchUpstream(url, headers, timeoutMs)
  return response.text()
}

async function fetchWorkerJson(endpointPath: string): Promise<unknown> {
  const baseUrl = getSixtySWorkerBaseUrl()
  const normalizedPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`
  const apiKey = getSixtySWorkerApiKey()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (apiKey) {
    headers['X-60s-Api-Key'] = apiKey
  }
  return fetchUpstreamJson(`${baseUrl}${normalizedPath}`, headers, WORKER_TIMEOUT_MS)
}

async function fetchDaily60sFromWorker(): Promise<Daily60sPayload | null> {
  const body = await fetchWorkerJson('/60s')
  if (!isRecord(body) || !Array.isArray(body.news) || body.news.length === 0) {
    return null
  }
  const news = body.news.map((item) => decodeHtmlEntities(asString(item))).filter(Boolean)
  if (news.length === 0) {
    return null
  }

  const fallbackDate = getShanghaiDateParts(0)
  return {
    date: asString(body.date).trim() || fallbackDate.iso,
    news,
    cover: normalizeHttpsUrl(body.cover),
    tip: decodeHtmlEntities(asString(body.tip)),
    image: normalizeHttpsUrl(body.image),
    url: normalizeHttpsUrl(body.url || body.link),
    dayOfWeek: asString(body.dayOfWeek || body.day_of_week).trim() || fallbackDate.weekday,
    lunarDate: asString(body.lunarDate || body.lunar_date).trim(),
    updated: asString(body.updated).trim(),
    source: '60s-worker',
  }
}

async function fetchDaily60sFromStaticMirrors(): Promise<Daily60sPayload> {
  const candidates = [0, -1, -2].map((offset) => getShanghaiDateParts(offset))

  for (const candidate of candidates) {
    const mirrors: Array<{ label: string; url: string }> = [
      {
        label: 'jsdelivr',
        url: `https://cdn.jsdelivr.net/gh/vikiboss/60s-static-host@main/static/60s/${candidate.iso}.json`,
      },
      {
        label: 'github-raw',
        url: `https://raw.githubusercontent.com/vikiboss/60s-static-host/main/static/60s/${candidate.iso}.json`,
      },
    ]

    for (const mirror of mirrors) {
      try {
        const body = await fetchUpstreamJson(mirror.url, {}, UPSTREAM_TIMEOUT_MS)
        if (!isRecord(body) || !Array.isArray(body.news) || body.news.length === 0) {
          continue
        }
        const news = body.news.map((item) => decodeHtmlEntities(asString(item))).filter(Boolean)
        if (news.length === 0) continue

        return {
          date: asString(body.date) || candidate.iso,
          news,
          cover: normalizeHttpsUrl(body.cover),
          tip: decodeHtmlEntities(asString(body.tip)),
          image: normalizeHttpsUrl(body.image),
          url: normalizeHttpsUrl(body.link || body.url),
          dayOfWeek: asString(body.day_of_week) || candidate.weekday,
          lunarDate: asString(body.lunar_date),
          updated: asString(body.updated),
          source: mirror.label,
        }
      } catch {
        // Continue to next mirror or previous day offset.
      }
    }
  }

  throw new Error('无法获取近期 60s 每日简报')
}

export async function fetchDaily60sRaw(): Promise<Daily60sPayload> {
  if (isSixtySWorkerEnabled()) {
    try {
      const fromWorker = await fetchDaily60sFromWorker()
      if (fromWorker) return fromWorker
    } catch {
      // Silently fall back to static mirrors.
    }
  }

  return fetchDaily60sFromStaticMirrors()
}

export function normalizeAiBotDate(dateText: string, fallbackIso: string): string {
  const match = dateText.match(/(\d+)月(\d+)[日·]?/)
  if (!match) return fallbackIso

  const parsedMonth = Number.parseInt(match[1], 10)
  const parsedDay = Number.parseInt(match[2], 10)
  if (!Number.isFinite(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) return fallbackIso
  if (!Number.isFinite(parsedDay) || parsedDay < 1 || parsedDay > 31) return fallbackIso

  const fallbackMatch = fallbackIso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const refParts = fallbackMatch
    ? {
        year: Number.parseInt(fallbackMatch[1], 10),
        month: Number.parseInt(fallbackMatch[2], 10),
      }
    : (() => {
        const now = getShanghaiDateParts(0)
        return {
          year: Number.parseInt(now.year, 10),
          month: Number.parseInt(now.month, 10),
        }
      })()

  // Handle New Year boundary: e.g. on 2027-01-01, "12月31日" belongs to 2026-12-31.
  let year = refParts.year
  if (parsedMonth - refParts.month >= 6) {
    year -= 1
  } else if (refParts.month - parsedMonth >= 6) {
    year += 1
  }

  return `${year}-${String(parsedMonth).padStart(2, '0')}-${String(parsedDay).padStart(2, '0')}`
}

export function parseAiBotHtml(html: string): AiNewsItem[] {
  const items: AiNewsItem[] = []
  const fallbackIso = getShanghaiDateParts(0).iso
  const dateSections = html.split(/<div[^>]*class="[^"]*news-date[^"]*"[^>]*>/i)

  for (let i = 1; i < dateSections.length; i += 1) {
    const section = dateSections[i]
    const dateEndIdx = section.indexOf('</div>')
    const rawDateText = dateEndIdx >= 0 ? decodeHtmlEntities(section.slice(0, dateEndIdx)) : ''
    const normalizedDate = normalizeAiBotDate(rawDateText, fallbackIso)
    const itemChunks = section.split(/<div[^>]*class="[^"]*news-item[^"]*"[^>]*>/i)

    for (let j = 1; j < itemChunks.length; j += 1) {
      const chunk = itemChunks[j]
      const linkMatch = chunk.match(/<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
      if (!linkMatch) continue

      const rawHref = linkMatch[1].trim()
      const title = decodeHtmlEntities(linkMatch[2])
      if (!title) continue

      const descMatch = chunk.match(/<p[^>]*class="[^"]*text-muted[^"]*"[^>]*>([\s\S]*?)<\/p>/i)
      const sourceMatch = chunk.match(
        /<span[^>]*class="[^"]*news-time[^"]*"[^>]*>([\s\S]*?)<\/span>/i
      )
      const source = sourceMatch
        ? decodeHtmlEntities(sourceMatch[1]).replace(/^来源[:：]\s*/, '')
        : 'AI-Bot'

      const rawDescHtml = descMatch
        ? descMatch[1].replace(/<span[^>]*class="[^"]*news-time[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '')
        : ''
      const description = decodeHtmlEntities(rawDescHtml)
      const url = normalizeHttpsUrl(
        rawHref.startsWith('http') ? rawHref : `https://ai-bot.cn${rawHref}`
      )
      if (!url) continue

      items.push({
        title,
        description,
        url,
        source: source || 'AI-Bot',
        date: normalizedDate,
      })
    }
  }

  return items
}

function normalizeWorkerItNewsDate(
  published: unknown,
  publishedAt: unknown,
  fallbackIso: string
): string {
  const rawPublished = asString(published).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(rawPublished)) {
    return rawPublished.slice(0, 10)
  }
  if (typeof publishedAt === 'number' && Number.isFinite(publishedAt) && publishedAt > 0) {
    const d = new Date(publishedAt)
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10)
    }
  }
  if (rawPublished) {
    const d = new Date(rawPublished)
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10)
    }
    return rawPublished.slice(0, 32)
  }
  return fallbackIso
}

async function fetchWorkerAiNews(limit = 25): Promise<AiNewsPayload | null> {
  // Pass ?all=true on v3 because the default single-day query returns [] on
  // weekends and public holidays (aligned with Vercel & Cloudflare editions).
  const body = await fetchWorkerJson('/ai-news?all=true')
  if (!isRecord(body)) return null

  const payload = isRecord(body.data) ? body.data : body
  const rawList = Array.isArray(payload.news)
    ? payload.news
    : Array.isArray(body.news)
      ? body.news
      : null
  if (!rawList || rawList.length === 0) return null

  const fallbackIso = getShanghaiDateParts(0).iso
  const defaultDate = asString(payload.date).trim() || fallbackIso
  const news = rawList
    .map((entry): AiNewsItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.title))
      const url = normalizeHttpsUrl(entry.url || entry.link)
      if (!title || !url) return null
      return {
        title,
        description: decodeHtmlEntities(asString(entry.description || entry.detail)),
        url,
        source: decodeHtmlEntities(asString(entry.source)) || 'AI News',
        date: asString(entry.date).trim() || defaultDate,
      }
    })
    .filter((item): item is AiNewsItem => item !== null)
    .slice(0, limit)

  if (news.length === 0) return null
  return {
    date: news[0].date || defaultDate,
    news,
    provider: '60s-worker',
  }
}

async function fetchWorkerItNewsFallback(limit = 25): Promise<AiNewsPayload | null> {
  const body = await fetchWorkerJson(`/it-news?limit=${limit}`)
  if (!Array.isArray(body) || body.length === 0) return null

  const fallbackIso = getShanghaiDateParts(0).iso
  const news = body
    .map((entry): AiNewsItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.title))
      const url = normalizeHttpsUrl(entry.url || entry.link)
      if (!title || !url) return null
      return {
        title,
        description: decodeHtmlEntities(asString(entry.description)),
        url,
        source: '60s Worker IT资讯',
        date: normalizeWorkerItNewsDate(entry.published, entry.publishedAt, fallbackIso),
      }
    })
    .filter((item): item is AiNewsItem => item !== null)
    .slice(0, limit)

  if (news.length === 0) return null
  return {
    date: news[0].date || fallbackIso,
    news,
    provider: 'ithome',
  }
}

async function fetchItHomeFallback(limit = 25): Promise<AiNewsPayload> {
  const xml = await fetchUpstreamText('https://www.ithome.com/rss/')
  const parsed = parseFeedXml(xml, 'https://www.ithome.com/rss/', limit)
  const fallbackIso = getShanghaiDateParts(0).iso
  const news: AiNewsItem[] = parsed.items.map((item) => ({
    title: item.title,
    description: item.description,
    url: normalizeHttpsUrl(item.link) || item.link,
    source: 'IT之家',
    date: item.pubDate || fallbackIso,
  }))
  return {
    date: news[0]?.date || fallbackIso,
    news,
    provider: 'ithome',
  }
}

export async function fetchAiNewsRaw(): Promise<AiNewsPayload> {
  if (isSixtySWorkerEnabled()) {
    try {
      const fromWorkerAi = await fetchWorkerAiNews(25)
      if (fromWorkerAi) return fromWorkerAi
    } catch {
      // Fall back to direct AI-Bot, Worker IT news, or IT之家 RSS.
    }
  }

  try {
    const html = await fetchUpstreamText('https://ai-bot.cn/daily-ai-news/')
    const parsed = parseAiBotHtml(html)
    if (parsed.length > 0) {
      const latestDate = parsed[0].date
      const latestItems = parsed.filter((item) => item.date === latestDate)
      return {
        date: latestDate,
        news: latestItems.length >= 5 ? latestItems : parsed.slice(0, 20),
        provider: 'ai-bot',
      }
    }
  } catch {
    // Fall back to Worker IT news or IT之家 RSS.
  }

  if (isSixtySWorkerEnabled()) {
    try {
      const fromWorker = await fetchWorkerItNewsFallback(25)
      if (fromWorker) return fromWorker
    } catch {
      // Fall back to IT之家 RSS.
    }
  }

  return fetchItHomeFallback(25)
}

async function fetchWeibo(): Promise<HotBoardItem[]> {
  // Public unauthenticated endpoint only (no cookie).
  const body = await fetchUpstreamJson('https://weibo.com/ajax/side/hotSearch', {
    Referer: 'https://weibo.com/',
  })
  const data = isRecord(body) && isRecord(body.data) ? body.data : null
  const realtime = data && Array.isArray(data.realtime) ? data.realtime : []
  return realtime
    .filter((entry) => isRecord(entry) && !entry.is_ad)
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.note || entry.word))
      if (!title) return null
      const hotValue = Number(entry.num ?? entry.raw_hot ?? 0) || 0
      return {
        title,
        hotValue,
        hot: formatHotScore(hotValue),
        url: `https://s.weibo.com/weibo?q=${encodeURIComponent(`#${title}#`)}`,
      }
    })
    .filter((item): item is HotBoardItem => item !== null)
}

function mapBiliItems(list: unknown[]): HotBoardItem[] {
  return list
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.keyword || entry.show_name))
      if (!title) return null
      return {
        id: asString(entry.hot_id),
        title,
        url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(title)}`,
      }
    })
    .filter((item): item is HotBoardItem => item !== null)
}

async function fetchBili(): Promise<HotBoardItem[]> {
  try {
    const body = await fetchUpstreamJson('https://s.search.bilibili.com/main/hotword?limit=30')
    if (isRecord(body) && Array.isArray(body.list) && body.list.length > 0) {
      return mapBiliItems(body.list)
    }
  } catch {
    // Fallback to web square endpoint.
  }

  try {
    const body = await fetchUpstreamJson(
      'https://api.bilibili.com/x/web-interface/wbi/search/square?limit=30'
    )
    const data = isRecord(body) && isRecord(body.data) ? body.data : null
    const trending = data && isRecord(data.trending) ? data.trending : null
    if (trending && Array.isArray(trending.list) && trending.list.length > 0) {
      return mapBiliItems(trending.list)
    }
  } catch {
    // Fallback to app ranking endpoint.
  }

  const body = await fetchUpstreamJson(
    'https://app.bilibili.com/x/v2/search/trending/ranking?limit=30'
  )
  const data = isRecord(body) && isRecord(body.data) ? body.data : null
  const list = data && Array.isArray(data.list) ? data.list : []
  return mapBiliItems(list.filter((entry) => isRecord(entry) && Number(entry.is_commercial) === 0))
}

async function fetchZhihu(): Promise<HotBoardItem[]> {
  const body = await fetchUpstreamJson('https://api.zhihu.com/topstory/hot-lists/total?limit=30')
  const list = isRecord(body) && Array.isArray(body.data) ? body.data : []

  return list
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry) || !isRecord(entry.target)) return null
      const target = entry.target
      const title = decodeHtmlEntities(asString(target.title))
      if (!title) return null
      const targetUrl = asString(target.url)
      const children = Array.isArray(entry.children) ? entry.children : []
      const firstChild = isRecord(children[0]) ? children[0] : null
      return {
        id: targetUrl.match(/\/(\d+)(?:\?.*)?$/)?.[1] || '',
        title,
        description: decodeHtmlEntities(asString(target.excerpt)),
        hot: asString(entry.detail_text),
        cover: normalizeHttpsUrl(firstChild?.thumbnail),
        url: normalizeHttpsUrl(targetUrl.replace('api.', 'www.').replace('questions', 'question')),
      }
    })
    .filter((item): item is HotBoardItem => item !== null && Boolean(item.url))
}

async function fetchBaidu(): Promise<HotBoardItem[]> {
  const html = await fetchUpstreamText('https://top.baidu.com/board?tab=realtime')
  const raw = html.match(/<!--s-data:([\s\S]*?)-->/)?.[1]
  if (!raw) return []

  const parsed = JSON.parse(raw.replace(/\\-/g, '-')) as unknown
  const data = isRecord(parsed) && isRecord(parsed.data) ? parsed.data : null
  const cards = data && Array.isArray(data.cards) ? data.cards : []
  const firstCard = isRecord(cards[0]) ? cards[0] : null
  const content = firstCard && Array.isArray(firstCard.content) ? firstCard.content : []

  return content
    .filter((entry) => isRecord(entry) && !entry.isTop)
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.word))
      if (!title) return null
      const hotValue = Number(entry.hotScore ?? 0) || 0
      return {
        title,
        description: decodeHtmlEntities(asString(entry.desc)),
        hotValue,
        hot: formatHotScore(hotValue),
        cover: normalizeHttpsUrl(entry.img),
        url: `https://www.baidu.com/s?wd=${encodeURIComponent(title)}`,
      }
    })
    .filter((item): item is HotBoardItem => item !== null)
}

async function fetchDouyin(): Promise<HotBoardItem[]> {
  const body = await fetchUpstreamJson(
    'https://aweme-lq.snssdk.com/aweme/v1/hot/search/list/?aid=1128&version_code=880'
  )
  const data = isRecord(body) && isRecord(body.data) ? body.data : null
  const list = data && Array.isArray(data.word_list) ? data.word_list : []

  return list
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.word))
      if (!title) return null
      const hotValue = Number(entry.hot_value ?? 0) || 0
      const wordCover = isRecord(entry.word_cover) ? entry.word_cover : null
      const coverList = wordCover && Array.isArray(wordCover.url_list) ? wordCover.url_list : []
      return {
        id: asString(entry.sentence_id),
        title,
        hotValue,
        hot: formatHotScore(hotValue),
        cover: normalizeHttpsUrl(coverList[0]),
        url: `https://www.douyin.com/search/${encodeURIComponent(title)}`,
      }
    })
    .filter((item): item is HotBoardItem => item !== null)
}

async function fetchToutiao(): Promise<HotBoardItem[]> {
  const body = await fetchUpstreamJson(
    'https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc'
  )
  const list = isRecord(body) && Array.isArray(body.data) ? body.data : []

  return list
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.Title))
      if (!title) return null
      const hotValue = Number(entry.HotValue ?? 0) || 0
      const image = isRecord(entry.Image) ? entry.Image : null
      const url = normalizeHttpsUrl(asString(entry.Url).split('?')[0].replace(/\/$/, ''))
      if (!url) return null
      return {
        id: asString(entry.ClusterIdStr),
        title,
        hotValue,
        hot: formatHotScore(hotValue),
        cover: normalizeHttpsUrl(image?.url),
        url,
      }
    })
    .filter((item): item is HotBoardItem => item !== null)
}

async function fetchQuark(): Promise<HotBoardItem[]> {
  const body = await fetchUpstreamJson(
    'https://iflow.quark.cn/iflow/api/v1/article/aggregation?aggregation_id=16665090098771297825&count=30&bottom_pos=0'
  )
  const data = isRecord(body) && isRecord(body.data) ? body.data : null
  const articles = data && Array.isArray(data.articles) ? data.articles : []

  return articles
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.title))
      const id = asString(entry.id)
      if (!title || !id) return null
      const thumbs = Array.isArray(entry.thumbnails) ? entry.thumbnails : []
      const images = Array.isArray(entry.images) ? entry.images : []
      const coverObj = [...thumbs, ...images].find((img) => isRecord(img) && asString(img.url))
      return {
        id,
        title,
        description: decodeHtmlEntities(asString(entry.summary))
          .replace(/[，；,;。]?(查看)?((更多)|(详情))(>>)?/, '。')
          .replace(/>>/, '。'),
        cover: isRecord(coverObj) ? normalizeHttpsUrl(coverObj.url) : '',
        url: `https://123.quark.cn/detail?item_id=${encodeURIComponent(id)}`,
      }
    })
    .filter((item): item is HotBoardItem => item !== null)
}

async function fetchHistory(): Promise<HotBoardItem[]> {
  const today = getShanghaiDateParts(0)
  const monthKey = today.month
  const dayKey = `${today.month}${today.day}`
  const body = await fetchUpstreamJson(
    `https://baike.baidu.com/cms/home/eventsOnHistory/${monthKey}.json`
  )
  const monthBucket = isRecord(body) && isRecord(body[monthKey]) ? body[monthKey] : null
  const list = monthBucket && Array.isArray(monthBucket[dayKey]) ? monthBucket[dayKey] : []

  return list
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.title))
      const url = normalizeHttpsUrl(entry.link)
      if (!title || !url) return null
      const year = asString(entry.year).trim()
      return {
        title,
        description: decodeHtmlEntities(asString(entry.desc)),
        hot: year ? `${year}年` : undefined,
        url,
      }
    })
    .filter((item): item is HotBoardItem => item !== null)
    .slice(0, 30)
}

async function fetchItNewsDirect(): Promise<HotBoardItem[]> {
  const fallback = await fetchItHomeFallback(30)
  return fallback.news.map((item) => ({
    title: item.title,
    url: item.url,
    description: item.description || undefined,
    hot: item.date || undefined,
  }))
}

const BOARD_FETCHERS: Record<HotBoardKey, () => Promise<HotBoardItem[]>> = {
  weibo: fetchWeibo,
  bili: fetchBili,
  zhihu: fetchZhihu,
  baidu: fetchBaidu,
  douyin: fetchDouyin,
  toutiao: fetchToutiao,
  quark: fetchQuark,
  history: fetchHistory,
  'it-news': fetchItNewsDirect,
}

function mapWorkerHotBoardItems(body: unknown): HotBoardItem[] {
  const rawList = Array.isArray(body)
    ? body
    : isRecord(body) && Array.isArray(body.items)
      ? body.items
      : isRecord(body) && isRecord(body.data) && Array.isArray(body.data.items)
        ? body.data.items
        : isRecord(body) && Array.isArray(body.data)
          ? body.data
          : []

  return rawList
    .map((entry): HotBoardItem | null => {
      if (!isRecord(entry)) return null
      const title = decodeHtmlEntities(asString(entry.title))
      const url = normalizeHttpsUrl(entry.url || entry.link)
      if (!title || !url) return null

      const rawHotValue = entry.hotValue ?? entry.hot_value
      const parsedHotValue =
        typeof rawHotValue === 'number'
          ? rawHotValue
          : typeof rawHotValue === 'string' && rawHotValue.trim() !== ''
            ? Number(rawHotValue)
            : Number.NaN
      const hasHotValue = Number.isFinite(parsedHotValue) && parsedHotValue > 0
      const yearText = asString(entry.year).trim()
      const publishedText = normalizeWorkerItNewsDate(entry.published, entry.publishedAt, '')
      const hotText =
        asString(entry.hot).trim() ||
        asString(entry.hot_value_desc).trim() ||
        (hasHotValue
          ? formatHotScore(parsedHotValue)
          : yearText
            ? `${yearText}年`
            : publishedText)
      const description = decodeHtmlEntities(asString(entry.description))
      const cover = normalizeHttpsUrl(entry.cover)
      const id = asString(entry.id).trim()

      const item: HotBoardItem = { title, url }
      if (id) item.id = id
      if (hasHotValue) item.hotValue = parsedHotValue
      if (hotText) item.hot = hotText
      if (description) item.description = description
      if (cover) item.cover = cover
      return item
    })
    .filter((item): item is HotBoardItem => item !== null)
}

async function fetchHotBoardWithFallback(key: HotBoardKey): Promise<HotBoardItem[]> {
  const workerPath = WORKER_BOARD_PATHS[key]
  if (workerPath && isSixtySWorkerEnabled()) {
    try {
      const endpoint = key === 'history' ? workerPath : `${workerPath}?limit=30`
      const body = await fetchWorkerJson(endpoint)
      const items = mapWorkerHotBoardItems(body)
      if (items.length > 0) {
        return items
      }
    } catch {
      // Silently fall back to direct upstream parser.
    }
  }

  return BOARD_FETCHERS[key]()
}

export async function getDaily60s(refresh = false): Promise<Daily60sPayload> {
  return resolveCached(
    `daily60s:${getWorkerCacheScope()}`,
    DAILY_60S_TTL_MS,
    refresh,
    fetchDaily60sRaw
  )
}

function stripLeadingIndex(text: string): string {
  return text.replace(/^\s*\d+\s*[.、:：)）]\s*/, '').trim()
}

function trimBriefDescription(text: string, maxLen = 140): string {
  const clean = text.trim()
  if (!clean) return ''
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen).trimEnd()}…`
}

async function fetchEnglishBriefRaw(): Promise<BriefApiResponse> {
  const candidates = [
    { ...ENGLISH_BRIEF_PRIMARY, fallbackUsed: false },
    { ...ENGLISH_BRIEF_FALLBACK, fallbackUsed: true },
  ]

  let lastError: unknown = null

  for (const candidate of candidates) {
    try {
      const { finalUrl, xml } = await safeFetchRssXml(candidate.url)
      const parsed = parseFeedXml(xml, finalUrl, 12)
      const items: BriefItem[] = parsed.items
        .map((item, idx): BriefItem | null => {
          const title = item.title.trim()
          if (!title) return null
          const desc = trimBriefDescription(item.description || '')
          return {
            id: `${candidate.provider}-${idx + 1}`,
            title,
            description: desc && desc !== title ? desc : undefined,
            url: item.link || undefined,
            source: candidate.sourceName,
            publishedAt: item.pubDate || undefined,
          }
        })
        .filter((item): item is BriefItem => item !== null)
        .slice(0, 12)

      if (items.length > 0) {
        const todayIso = new Date().toISOString().slice(0, 10)
        return {
          ok: true,
          lang: 'en',
          date: items[0]?.publishedAt || todayIso,
          sourceName: candidate.sourceName,
          provider: candidate.provider,
          fallbackUsed: candidate.fallbackUsed,
          generatedAt: new Date().toISOString(),
          items,
        }
      }
    } catch (error) {
      lastError = error
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to fetch English brief from BBC or NPR RSS')
}

export async function getEnglishBrief(refresh = false): Promise<BriefApiResponse> {
  return resolveCached('brief:en:v2', ENGLISH_BRIEF_TTL_MS, refresh, fetchEnglishBriefRaw)
}

export async function getBriefData(
  lang: BriefLanguage,
  options: { refresh?: boolean } = {}
): Promise<BriefApiResponse> {
  const refresh = Boolean(options.refresh)

  if (lang === 'en') {
    return getEnglishBrief(refresh)
  }

  const daily = await getDaily60s(refresh)
  const provider: BriefProvider =
    daily.source === '60s-worker'
      ? '60s-worker'
      : daily.source === 'jsdelivr'
        ? 'jsdelivr'
        : daily.source === 'github-raw'
          ? 'github-raw'
          : 'fallback'

  const items: BriefItem[] = daily.news.slice(0, 15).map((line, idx) => ({
    id: `zh-60s-${daily.date}-${idx + 1}`,
    title: stripLeadingIndex(line) || line.trim(),
    url: daily.url || undefined,
    source: '每日 60s 简报',
    publishedAt: daily.date,
  }))

  return {
    ok: true,
    lang: 'zh',
    date: daily.date,
    dayOfWeek: daily.dayOfWeek,
    lunarDate: daily.lunarDate || undefined,
    tip: daily.tip || undefined,
    sourceName: '每日 60s 简报',
    provider,
    fallbackUsed: provider !== '60s-worker',
    generatedAt: new Date().toISOString(),
    items,
  }
}

export async function getAiNews(refresh = false): Promise<AiNewsPayload> {
  return resolveCached(
    `ai-news:${getWorkerCacheScope()}`,
    AI_NEWS_TTL_MS,
    refresh,
    fetchAiNewsRaw
  )
}

export async function getHotBoard(key: HotBoardKey, refresh = false): Promise<HotBoardItem[]> {
  const cacheKey = WORKER_BOARD_PATHS[key]
    ? `board:${key}:${getWorkerCacheScope()}`
    : `board:${key}`
  return resolveCached(cacheKey, BOARD_TTL_MS, refresh, () => fetchHotBoardWithFallback(key))
}

export async function getCachedRssFeed(
  rawUrl: string,
  options: { refresh?: boolean; maxItems?: number } = {}
): Promise<RssFeedResponse> {
  const normalizedKey = `rss:${rawUrl.trim().replace(/\/+$/, '').toLowerCase()}`
  const maxItems = options.maxItems ?? 30
  const cacheItemsCap = Math.max(maxItems, 30)
  if (!options.refresh) {
    const cached = readCache<RssFeedResponse>(normalizedKey)
    if (cached) {
      return { ...cached, items: cached.items.slice(0, maxItems), cached: true }
    }
  }

  const full = await resolveCached(normalizedKey, RSS_FEED_TTL_MS, Boolean(options.refresh), async () => {
    const { finalUrl, xml } = await safeFetchRssXml(rawUrl)
    const feed = parseFeedXml(xml, finalUrl, cacheItemsCap)
    return {
      ok: true as const,
      feedTitle: feed.feedTitle,
      feedUrl: finalUrl,
      items: feed.items,
      cached: false,
    }
  })

  return { ...full, items: full.items.slice(0, maxItems) }
}

export async function fetchAggregatedRssFeeds(
  sources: Array<{ name?: string; url: string }>,
  options: { refresh?: boolean; maxSources?: number; concurrency?: number; maxItemsPerFeed?: number } = {}
): Promise<RssFeedResponse> {
  const maxSources = Math.min(options.maxSources ?? 10, 10)
  const concurrency = Math.min(options.concurrency ?? 4, 4)
  const maxItemsPerFeed = options.maxItemsPerFeed ?? 15

  const uniqueSources: Array<{ name?: string; url: string }> = []
  const seen = new Set<string>()
  for (const src of sources) {
    const key = src.url.trim().replace(/\/+$/, '').toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    uniqueSources.push(src)
    if (uniqueSources.length >= maxSources) break
  }

  const allItems: RssFeedResponse['items'] = []
  let cursor = 0

  async function worker() {
    while (cursor < uniqueSources.length) {
      const idx = cursor
      cursor += 1
      const current = uniqueSources[idx]
      if (!current) return
      try {
        const feed = await getCachedRssFeed(current.url, {
          refresh: options.refresh,
          maxItems: maxItemsPerFeed,
        })
        const label = current.name?.trim() || feed.feedTitle
        for (const item of feed.items.slice(0, maxItemsPerFeed)) {
          allItems.push({ ...item, sourceName: label })
        }
      } catch {
        // Isolate per-source failures so one dead feed never breaks the timeline.
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, uniqueSources.length) }, () => worker()))

  allItems.sort((a, b) => (b.pubDate || '').localeCompare(a.pubDate || ''))

  return {
    ok: true,
    feedTitle: 'All Feeds',
    feedUrl: 'aggregated://rss',
    items: allItems.slice(0, 120),
    cached: false,
  }
}

function errorMessage(reason: unknown): string {
  if (reason instanceof Error && reason.message) return reason.message
  return '数据源暂时不可用'
}

export async function getHomeData(options: { refresh?: boolean } = {}): Promise<HomeApiResponse> {
  const refresh = Boolean(options.refresh)
  const [daily60sResult, aiNewsResult, weiboResult, biliResult, zhihuResult] =
    await Promise.allSettled([
      getDaily60s(refresh),
      getAiNews(refresh),
      getHotBoard('weibo', refresh),
      getHotBoard('bili', refresh),
      getHotBoard('zhihu', refresh),
    ])

  const errors: HomeSourceError[] = []

  const daily60s =
    daily60sResult.status === 'fulfilled'
      ? daily60sResult.value
      : (errors.push({ source: 'daily60s', message: errorMessage(daily60sResult.reason) }), null)

  const aiNews =
    aiNewsResult.status === 'fulfilled'
      ? aiNewsResult.value
      : (errors.push({ source: 'aiNews', message: errorMessage(aiNewsResult.reason) }), null)

  const weibo =
    weiboResult.status === 'fulfilled'
      ? weiboResult.value
      : (errors.push({ source: 'weibo', message: errorMessage(weiboResult.reason) }), [])

  const bili =
    biliResult.status === 'fulfilled'
      ? biliResult.value
      : (errors.push({ source: 'bili', message: errorMessage(biliResult.reason) }), [])

  const zhihu =
    zhihuResult.status === 'fulfilled'
      ? zhihuResult.value
      : (errors.push({ source: 'zhihu', message: errorMessage(zhihuResult.reason) }), [])

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    daily60s,
    aiNews,
    boards: {
      weibo,
      bili,
      zhihu,
    },
    errors,
  }
}
