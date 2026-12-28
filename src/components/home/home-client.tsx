'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  Flame,
  Layers,
  Newspaper,
  Quote,
  RefreshCw,
  Rss,
  Sparkles,
} from 'lucide-react'
import {
  HOT_BOARD_KEYS,
  HOT_BOARD_META,
  type BoardApiResponse,
  type HomeApiResponse,
  type HotBoardItem,
  type HotBoardKey,
  type RssFeedResponse,
} from '@/types/news'
import { useAppSettings } from '@/components/app-settings-provider'
import { useI18n } from '@/lib/i18n'
import { cn, sanitizeExternalUrl } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const ALL_FEEDS_ID = '__all__'

function FeedSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <Skeleton className="h-20 w-full rounded-2xl" />
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-16 w-full rounded-2xl" />
    </div>
  )
}

function PartialErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3.5 text-sm text-amber-900 shadow-[var(--shadow-sm)] dark:text-amber-200"
    >
      <div className="flex items-center gap-2.5">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        {t('retry')}
      </Button>
    </div>
  )
}

function getRankBadgeClass(index: number): string {
  if (index === 0) {
    return 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-xs'
  }
  if (index === 1) {
    return 'bg-gradient-to-br from-slate-400 to-slate-500 text-white shadow-xs dark:from-slate-300 dark:to-slate-500 dark:text-slate-950'
  }
  if (index === 2) {
    return 'bg-gradient-to-br from-orange-400 to-amber-700 text-white shadow-xs'
  }
  return 'bg-[hsl(var(--surface-subtle))] text-[hsl(var(--muted-foreground))]'
}

export function HomeClient({
  initialHomeData = null,
}: {
  initialHomeData?: HomeApiResponse | null
}) {
  const { t, language } = useI18n()
  const { rssSources, setRssSources } = useAppSettings()

  const [homeData, setHomeData] = useState<HomeApiResponse | null>(initialHomeData)
  const [loading, setLoading] = useState(!initialHomeData)
  const [refreshing, setRefreshing] = useState(false)
  const [homeError, setHomeError] = useState<string | null>(null)

  const [activeBoard, setActiveBoard] = useState<HotBoardKey>('weibo')
  const [extraBoards, setExtraBoards] = useState<Partial<Record<HotBoardKey, HotBoardItem[]>>>({})
  const [boardLoading, setBoardLoading] = useState<Partial<Record<HotBoardKey, boolean>>>({})
  const [boardErrors, setBoardErrors] = useState<Partial<Record<HotBoardKey, string>>>({})

  const [selectedRssId, setSelectedRssId] = useState<string | null>(null)
  const [rssFeed, setRssFeed] = useState<RssFeedResponse | null>(null)
  const [rssLoading, setRssLoading] = useState(false)
  const [rssError, setRssError] = useState<string | null>(null)

  const rssAbortRef = useRef<AbortController | null>(null)
  const rssSeqRef = useRef(0)

  const loadHome = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
    }
    setHomeError(null)
    try {
      const res = await fetch(forceRefresh ? '/api/home?refresh=1' : '/api/home', {
        cache: 'no-store',
      })
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(errBody?.error || `HTTP ${res.status}`)
      }
      const data = (await res.json()) as HomeApiResponse
      setHomeData(data)
      if (forceRefresh) {
        setExtraBoards({})
        setBoardErrors({})
      }
    } catch (error: unknown) {
      setHomeError(error instanceof Error ? error.message : '加载首页数据失败')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    if (!initialHomeData) {
      void loadHome(false)
    }
  }, [initialHomeData, loadHome])

  useEffect(() => {
    return () => {
      rssAbortRef.current?.abort()
    }
  }, [])

  const loadBoard = useCallback(
    async (key: HotBoardKey, forceRefresh = false) => {
      if (
        !forceRefresh &&
        (key === 'weibo' || key === 'bili' || key === 'zhihu') &&
        (homeData?.boards[key]?.length ?? 0) > 0
      ) {
        return
      }
      if (!forceRefresh && (extraBoards[key]?.length ?? 0) > 0) {
        return
      }

      setBoardLoading((prev) => ({ ...prev, [key]: true }))
      setBoardErrors((prev) => ({ ...prev, [key]: undefined }))
      try {
        const res = await fetch(`/api/board/${key}${forceRefresh ? '?refresh=1' : ''}`, {
          cache: 'no-store',
        })
        if (!res.ok) {
          const errBody = (await res.json().catch(() => null)) as { error?: string } | null
          throw new Error(errBody?.error || `HTTP ${res.status}`)
        }
        const data = (await res.json()) as BoardApiResponse
        setExtraBoards((prev) => ({ ...prev, [key]: data.items }))
      } catch (error: unknown) {
        setBoardErrors((prev) => ({
          ...prev,
          [key]: error instanceof Error ? error.message : t('hotEmpty'),
        }))
      } finally {
        setBoardLoading((prev) => ({ ...prev, [key]: false }))
      }
    },
    [extraBoards, homeData, t]
  )

  const handleBoardChange = (key: HotBoardKey) => {
    setActiveBoard(key)
    void loadBoard(key, false)
  }

  const currentBoardItems: HotBoardItem[] =
    extraBoards[activeBoard] ??
    (activeBoard === 'weibo' || activeBoard === 'bili' || activeBoard === 'zhihu'
      ? (homeData?.boards[activeBoard] ?? [])
      : [])

  const runRssRequest = useCallback(
    async (
      payload:
        | { url: string; refresh?: boolean }
        | { sources: Array<{ name: string; url: string }>; refresh?: boolean }
    ) => {
      rssAbortRef.current?.abort()
      const controller = new AbortController()
      rssAbortRef.current = controller
      const seq = rssSeqRef.current + 1
      rssSeqRef.current = seq

      setRssLoading(true)
      setRssError(null)
      setRssFeed(null)
      try {
        const res = await fetch('/api/rss/fetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        })
        const data = (await res.json()) as RssFeedResponse | { ok: false; error?: string }
        if (rssSeqRef.current !== seq) return
        if (!res.ok || !data.ok) {
          throw new Error('error' in data && data.error ? data.error : `HTTP ${res.status}`)
        }
        setRssFeed(data)
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (rssSeqRef.current !== seq) return
        setRssError(error instanceof Error ? error.message : t('rssLoadError'))
      } finally {
        if (rssSeqRef.current === seq) {
          setRssLoading(false)
        }
      }
    },
    [t]
  )

  const enabledSources = rssSources.filter((s) => s.enabled)

  const handleSelectRss = (id: string, url: string) => {
    setSelectedRssId(id)
    void runRssRequest({ url })
  }

  const handleSelectAllRss = (refresh = false) => {
    if (enabledSources.length === 0) return
    setSelectedRssId(ALL_FEEDS_ID)
    void runRssRequest({
      sources: enabledSources.slice(0, 10).map((s) => ({ name: s.name, url: s.url })),
      refresh,
    })
  }

  const enableStarterSource = (id: string) => {
    const next = rssSources.map((source) =>
      source.id === id ? { ...source, enabled: true } : source
    )
    setRssSources(next)
    const found = next.find((s) => s.id === id)
    if (found) {
      handleSelectRss(found.id, found.url)
    }
  }

  const todayDisplay =
    homeData?.daily60s?.date ||
    new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())

  const hasPartialErrors = (homeData?.errors.length ?? 0) > 0

  return (
    <div className="space-y-6">
      {/* Editorial Soft-UI Hero Masthead */}
      <section className="relative overflow-hidden rounded-3xl border border-[hsl(var(--border)/0.9)] bg-[hsl(var(--card))] p-5 shadow-[var(--shadow-md)] sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-[radial-gradient(circle,hsl(var(--primary)/0.14),transparent_70%)]"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="gap-1.5 px-3 py-1 font-medium tabular-nums">
                <Calendar className="h-3.5 w-3.5 text-[hsl(var(--primary))]" aria-hidden="true" />
                <span>{todayDisplay}</span>
                {homeData?.daily60s?.dayOfWeek && <span>· {homeData.daily60s.dayOfWeek}</span>}
                {homeData?.daily60s?.lunarDate && <span>· {homeData.daily60s.lunarDate}</span>}
              </Badge>
              {!loading && (
                <Badge
                  variant={hasPartialErrors || homeError ? 'warning' : 'default'}
                  className="px-2.5 py-1"
                >
                  {hasPartialErrors || homeError ? (
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{hasPartialErrors || homeError ? t('sourcePartial') : t('sourceOk')}</span>
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('brandName')}</h1>
              <span className="text-sm font-medium text-[hsl(var(--muted-foreground))] sm:text-base">
                {t('brandSub')}
              </span>
            </div>

            <p className="max-w-2xl text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
              {t('nonMedicalNotice')}
            </p>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-center">
            {homeData?.generatedAt && (
              <span className="hidden items-center gap-1.5 rounded-full bg-[hsl(var(--surface-subtle))] px-3 py-1.5 text-xs font-medium tabular-nums text-[hsl(var(--muted-foreground))] sm:inline-flex">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {t('updatedAt')}{' '}
                  {new Date(homeData.generatedAt).toLocaleTimeString(
                    language === 'zh' ? 'zh-CN' : 'en-US',
                    { hour: '2-digit', minute: '2-digit' }
                  )}
                </span>
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadHome(true)}
              disabled={refreshing}
              className="rounded-xl"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', refreshing && 'motion-safe:animate-spin')}
                aria-hidden="true"
              />
              {refreshing ? t('refreshing') : t('refresh')}
            </Button>
          </div>
        </div>
      </section>

      {homeError && <PartialErrorBanner message={homeError} onRetry={() => void loadHome(true)} />}

      <Tabs defaultValue="daily" className="w-full">
        <div className="shn-scroll-fade-x pb-1">
          <TabsList className="w-max min-w-full justify-start sm:w-auto sm:min-w-0">
            <TabsTrigger value="daily">
              <Newspaper className="h-4 w-4" aria-hidden="true" />
              {t('tabDaily60s')}
            </TabsTrigger>
            <TabsTrigger value="hot">
              <Flame className="h-4 w-4" aria-hidden="true" />
              {t('tabHot')}
            </TabsTrigger>
            <TabsTrigger value="ai">
              <Cpu className="h-4 w-4" aria-hidden="true" />
              {t('tabAi')}
            </TabsTrigger>
            <TabsTrigger value="rss">
              <Rss className="h-4 w-4" aria-hidden="true" />
              {t('tabRss')}
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Daily 60s Brief */}
        <TabsContent value="daily">
          {loading ? (
            <FeedSkeleton />
          ) : !homeData?.daily60s ? (
            <PartialErrorBanner
              message={t('daily60sEmpty')}
              onRetry={() => void loadHome(true)}
            />
          ) : (
            <Card className="shadow-[var(--shadow-md)]">
              <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2.5 text-xl">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    </span>
                    {t('daily60sTitle')}
                  </CardTitle>
                  <Badge variant="secondary" className="px-3 py-1 tabular-nums">
                    {homeData.daily60s.date}
                    {homeData.daily60s.dayOfWeek ? ` · ${homeData.daily60s.dayOfWeek}` : ''}
                    {homeData.daily60s.lunarDate ? ` · ${homeData.daily60s.lunarDate}` : ''}
                  </Badge>
                </div>

                {homeData.daily60s.tip && (
                  <div className="flex items-start gap-2.5 rounded-2xl border-l-4 border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.07)] px-4 py-3 text-sm leading-relaxed text-[hsl(var(--foreground))]">
                    <Quote
                      className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--primary))]"
                      aria-hidden="true"
                    />
                    <p>
                      <span className="mr-2 font-semibold text-[hsl(var(--primary))]">
                        {t('daily60sTip')}
                      </span>
                      {homeData.daily60s.tip}
                    </p>
                  </div>
                )}
              </CardHeader>

              <CardContent>
                <ol className="shn-density-list">
                  {homeData.daily60s.news.map((line, index) => (
                    <li
                      key={`${index}-${line.slice(0, 16)}`}
                      className={cn(
                        'shn-card-pad shn-card-lift flex items-start gap-3.5 rounded-2xl border border-[hsl(var(--border)/0.75)] bg-[hsl(var(--background)/0.55)] leading-[1.75] hover:border-[hsl(var(--primary)/0.45)] hover:bg-[hsl(var(--card))] hover:shadow-[var(--shadow-md)]',
                        index >= 8 && 'shn-deferred-item'
                      )}
                    >
                      <span className="mt-0.5 inline-flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-lg bg-[hsl(var(--primary)/0.12)] font-mono text-xs font-bold tabular-nums text-[hsl(var(--primary))]">
                        {index + 1}
                      </span>
                      <span className="text-[0.96rem] text-[hsl(var(--foreground)/0.95)]">
                        {line}
                      </span>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Trending Hot Boards (9 platforms aligned with Vercel & Cloudflare editions) */}
        <TabsContent value="hot" className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="shn-scroll-fade-x flex flex-1 items-center gap-2 py-1">
              {HOT_BOARD_KEYS.map((key) => {
                const meta = HOT_BOARD_META[key]
                const active = activeBoard === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleBoardChange(key)}
                    aria-pressed={active}
                    className={cn(
                      'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-[color,background-color,border-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] focus-visible:outline-none',
                      active
                        ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] shadow-[var(--shadow-md)]'
                        : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))] shadow-[var(--shadow-sm)] hover:border-[hsl(var(--primary)/0.45)] hover:text-[hsl(var(--foreground))]'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: active ? 'currentColor' : meta.accent }}
                    />
                    <span>{language === 'zh' ? meta.labelZh : meta.labelEn}</span>
                  </button>
                )
              })}
            </div>

            <Button
              variant="outline"
              size="sm"
              className="shrink-0 rounded-xl"
              onClick={() => void loadBoard(activeBoard, true)}
              disabled={Boolean(boardLoading[activeBoard])}
            >
              <RefreshCw
                className={cn(
                  'h-3.5 w-3.5',
                  boardLoading[activeBoard] && 'motion-safe:animate-spin'
                )}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{t('refresh')}</span>
            </Button>
          </div>

          {loading || boardLoading[activeBoard] ? (
            <FeedSkeleton />
          ) : boardErrors[activeBoard] || currentBoardItems.length === 0 ? (
            <PartialErrorBanner
              message={boardErrors[activeBoard] || t('hotEmpty')}
              onRetry={() => void loadBoard(activeBoard, true)}
            />
          ) : (
            <Card className="shadow-[var(--shadow-md)]">
              <CardContent className="pt-5 sm:pt-6">
                <ol className="shn-density-list">
                  {currentBoardItems.map((item, idx) => {
                    const href = sanitizeExternalUrl(item.url)
                    return (
                      <li
                        key={`${activeBoard}-${item.id || idx}-${item.title}`}
                        className={cn(
                          'shn-card-pad shn-card-lift group flex items-start gap-3.5 rounded-2xl border border-[hsl(var(--border)/0.75)] bg-[hsl(var(--background)/0.55)] hover:border-[hsl(var(--primary)/0.45)] hover:bg-[hsl(var(--card))] hover:shadow-[var(--shadow-md)]',
                          idx >= 8 && 'shn-deferred-item'
                        )}
                      >
                        <span
                          className={cn(
                            'mt-0.5 inline-flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold tabular-nums',
                            getRankBadgeClass(idx)
                          )}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-start gap-1.5 font-medium leading-relaxed text-[hsl(var(--foreground))] transition-colors group-hover:text-[hsl(var(--primary))] hover:underline"
                            >
                              <span>{item.title}</span>
                              <ExternalLink
                                className="mt-1 h-3.5 w-3.5 shrink-0 opacity-40 transition-opacity group-hover:opacity-100"
                                aria-hidden="true"
                              />
                            </a>
                          ) : (
                            <span className="font-medium leading-relaxed">{item.title}</span>
                          )}
                          {item.description && (
                            <p className="line-clamp-2 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
                              {item.description}
                            </p>
                          )}
                        </div>
                        {item.hot && (
                          <Badge
                            variant="secondary"
                            className="shrink-0 font-mono text-[11px] tabular-nums"
                          >
                            {item.hot}
                          </Badge>
                        )}
                      </li>
                    )
                  })}
                </ol>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* AI / IT News */}
        <TabsContent value="ai">
          {loading ? (
            <FeedSkeleton />
          ) : !homeData?.aiNews || homeData.aiNews.news.length === 0 ? (
            <PartialErrorBanner message={t('aiEmpty')} onRetry={() => void loadHome(true)} />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[hsl(var(--border)/0.8)] bg-[hsl(var(--card)/0.75)] px-4 py-2.5 text-xs text-[hsl(var(--muted-foreground))] shadow-[var(--shadow-sm)]">
                <span className="inline-flex items-center gap-2 font-medium text-[hsl(var(--foreground)/0.85)]">
                  <Cpu className="h-3.5 w-3.5 text-[hsl(var(--primary))]" aria-hidden="true" />
                  {homeData.aiNews.provider === '60s-worker'
                    ? t('aiProviderWorker')
                    : homeData.aiNews.provider === 'ithome'
                      ? t('aiProviderFallback')
                      : t('aiProviderPrimary')}
                </span>
                <span className="font-mono tabular-nums">{homeData.aiNews.date}</span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {homeData.aiNews.news.map((item, idx) => {
                  const href = sanitizeExternalUrl(item.url)
                  return (
                    <Card
                      key={`${idx}-${item.title}`}
                      className={cn(
                        'shn-card-lift group flex flex-col justify-between hover:border-[hsl(var(--primary)/0.45)] hover:shadow-[var(--shadow-hover)]',
                        idx >= 6 && 'shn-deferred-item'
                      )}
                    >
                      <CardHeader className="pb-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="default">{item.source}</Badge>
                          <span className="font-mono text-xs tabular-nums text-[hsl(var(--muted-foreground))]">
                            {item.date}
                          </span>
                        </div>
                        <CardTitle className="mt-2 text-base leading-snug">
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-start gap-1.5 transition-colors group-hover:text-[hsl(var(--primary))] hover:underline"
                            >
                              <span>{item.title}</span>
                              <ExternalLink
                                className="mt-1 h-3.5 w-3.5 shrink-0 opacity-40 transition-opacity group-hover:opacity-100"
                                aria-hidden="true"
                              />
                            </a>
                          ) : (
                            item.title
                          )}
                        </CardTitle>
                      </CardHeader>
                      {item.description && (
                        <CardContent>
                          <p className="line-clamp-3 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
                            {item.description}
                          </p>
                        </CardContent>
                      )}
                    </Card>
                  )
                })}
              </div>
            </div>
          )}
        </TabsContent>

        {/* Personal RSS Feeds */}
        <TabsContent value="rss" className="space-y-4">
          <div className="grid gap-5 lg:grid-cols-[270px_1fr] lg:items-start">
            <Card className="shadow-[var(--shadow-md)] lg:sticky lg:top-24">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Rss className="h-4 w-4 text-[hsl(var(--primary))]" aria-hidden="true" />
                    {t('tabRss')}
                  </CardTitle>
                  <Badge variant="secondary" className="tabular-nums">
                    {enabledSources.length}
                  </Badge>
                </div>
                <CardDescription>
                  <Link
                    href="/settings"
                    className="font-medium text-[hsl(var(--primary))] hover:underline"
                  >
                    {t('rssAddHint')}
                  </Link>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {enabledSources.length === 0 ? (
                  <div className="space-y-2">
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      {t('rssNoEnabled')}
                    </p>
                    {rssSources.slice(0, 3).map((source) => (
                      <div
                        key={source.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[hsl(var(--border))] p-2.5 text-sm"
                      >
                        <span className="truncate font-medium">{source.name}</span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => enableStarterSource(source.id)}
                        >
                          {t('rssEnableDefault')}
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    {enabledSources.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleSelectAllRss(false)}
                        className={cn(
                          'flex w-full cursor-pointer flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-[color,background-color,border-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] focus-visible:outline-none',
                          selectedRssId === ALL_FEEDS_ID
                            ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.1)] shadow-[var(--shadow-sm)]'
                            : 'border-[hsl(var(--border))] bg-[hsl(var(--background)/0.5)] hover:border-[hsl(var(--primary)/0.4)] hover:bg-[hsl(var(--accent)/0.6)]'
                        )}
                      >
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[hsl(var(--foreground))]">
                          <Layers
                            className="h-3.5 w-3.5 text-[hsl(var(--primary))]"
                            aria-hidden="true"
                          />
                          {t('rssAllFeeds')}
                        </span>
                        <span className="mt-0.5 w-full truncate text-[11px] text-[hsl(var(--muted-foreground))]">
                          {t('rssAllFeedsDesc')}
                        </span>
                      </button>
                    )}

                    {enabledSources.map((source) => {
                      const active = selectedRssId === source.id
                      return (
                        <button
                          key={source.id}
                          type="button"
                          onClick={() => handleSelectRss(source.id, source.url)}
                          className={cn(
                            'flex w-full cursor-pointer flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-[color,background-color,border-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] focus-visible:outline-none',
                            active
                              ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.1)] shadow-[var(--shadow-sm)]'
                              : 'border-[hsl(var(--border))] bg-[hsl(var(--background)/0.5)] hover:border-[hsl(var(--primary)/0.4)] hover:bg-[hsl(var(--accent)/0.6)]'
                          )}
                        >
                          <span className="text-sm font-medium text-[hsl(var(--foreground))]">
                            {source.name}
                          </span>
                          <span className="mt-0.5 w-full truncate text-[11px] text-[hsl(var(--muted-foreground))]">
                            {source.url}
                          </span>
                        </button>
                      )
                    })}
                  </>
                )}
              </CardContent>
            </Card>

            <div>
              {rssLoading ? (
                <FeedSkeleton />
              ) : rssError ? (
                <PartialErrorBanner
                  message={`${t('rssLoadError')}: ${rssError}`}
                  onRetry={() => {
                    if (selectedRssId === ALL_FEEDS_ID) {
                      handleSelectAllRss(true)
                      return
                    }
                    const current = enabledSources.find((s) => s.id === selectedRssId)
                    if (current) void runRssRequest({ url: current.url, refresh: true })
                  }}
                />
              ) : !rssFeed ? (
                <Card className="shadow-[var(--shadow-sm)]">
                  <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[hsl(var(--primary)/0.1)] text-[hsl(var(--primary))]">
                      <Rss className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="max-w-sm text-sm text-[hsl(var(--muted-foreground))]">
                      {t('rssSelectPrompt')}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="shadow-[var(--shadow-md)]">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">
                        {selectedRssId === ALL_FEEDS_ID ? t('rssAllFeeds') : rssFeed.feedTitle}
                      </CardTitle>
                      <div className="flex items-center gap-2">
                        {rssFeed.cached && (
                          <Badge variant="outline" className="text-[11px]">
                            {t('rssCachedTag')}
                          </Badge>
                        )}
                        <Badge variant="secondary" className="tabular-nums">
                          {rssFeed.items.length} {t('rssItemsUnit')}
                        </Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (selectedRssId === ALL_FEEDS_ID) {
                              handleSelectAllRss(true)
                              return
                            }
                            const current = enabledSources.find((s) => s.id === selectedRssId)
                            if (current) void runRssRequest({ url: current.url, refresh: true })
                          }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('refresh')}
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <ol className="shn-density-list">
                      {rssFeed.items.map((item, idx) => {
                        const href = sanitizeExternalUrl(item.link)
                        return (
                          <li
                            key={`${idx}-${item.link}`}
                            className={cn(
                              'shn-card-pad shn-card-lift group rounded-2xl border border-[hsl(var(--border)/0.75)] bg-[hsl(var(--background)/0.55)] hover:border-[hsl(var(--primary)/0.45)] hover:bg-[hsl(var(--card))] hover:shadow-[var(--shadow-md)]',
                              idx >= 8 && 'shn-deferred-item'
                            )}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1.5">
                                {item.sourceName && (
                                  <Badge variant="default" className="text-[11px]">
                                    {item.sourceName}
                                  </Badge>
                                )}
                                <div>
                                  {href ? (
                                    <a
                                      href={href}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-start gap-1.5 font-medium leading-relaxed transition-colors group-hover:text-[hsl(var(--primary))] hover:underline"
                                    >
                                      <span>{item.title}</span>
                                      <ExternalLink
                                        className="mt-1 h-3.5 w-3.5 shrink-0 opacity-40 transition-opacity group-hover:opacity-100"
                                        aria-hidden="true"
                                      />
                                    </a>
                                  ) : (
                                    <span className="font-medium leading-relaxed">
                                      {item.title}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {item.pubDate && (
                                <span className="shrink-0 font-mono text-xs tabular-nums text-[hsl(var(--muted-foreground))]">
                                  {item.pubDate}
                                </span>
                              )}
                            </div>
                            {item.description && (
                              <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
                                {item.description}
                              </p>
                            )}
                          </li>
                        )
                      })}
                    </ol>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
