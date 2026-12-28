'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertCircle,
  Calendar,
  Cpu,
  ExternalLink,
  Flame,
  Layers,
  Newspaper,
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
      <Skeleton className="h-20 w-full rounded-xl" />
      <Skeleton className="h-14 w-full rounded-xl" />
      <Skeleton className="h-14 w-full rounded-xl" />
      <Skeleton className="h-14 w-full rounded-xl" />
      <Skeleton className="h-14 w-full rounded-xl" />
    </div>
  )
}

function PartialErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw className="h-3.5 w-3.5" />
        {t('retry')}
      </Button>
    </div>
  )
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
        // Clear cached extra boards so refreshed home boards are never masked by stale entries.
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
    async (payload: { url: string; refresh?: boolean } | { sources: Array<{ name: string; url: string }>; refresh?: boolean }) => {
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
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 shadow-sm">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              <Calendar className="h-3 w-3" />
              <span>{todayDisplay}</span>
              {homeData?.daily60s?.dayOfWeek && <span>· {homeData.daily60s.dayOfWeek}</span>}
              {homeData?.daily60s?.lunarDate && <span>· {homeData.daily60s.lunarDate}</span>}
            </Badge>
            {!loading && (
              <Badge variant={hasPartialErrors || homeError ? 'warning' : 'default'}>
                {hasPartialErrors || homeError ? t('sourcePartial') : t('sourceOk')}
              </Badge>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {t('brandName')}
            <span className="ml-2 text-base font-normal text-[hsl(var(--muted-foreground))]">
              {t('brandSub')}
            </span>
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">{t('nonMedicalNotice')}</p>
        </div>

        <div className="flex items-center gap-3">
          {homeData?.generatedAt && (
            <span className="hidden text-xs text-[hsl(var(--muted-foreground))] sm:inline">
              {t('updatedAt')}{' '}
              {new Date(homeData.generatedAt).toLocaleTimeString(
                language === 'zh' ? 'zh-CN' : 'en-US',
                { hour: '2-digit', minute: '2-digit' }
              )}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadHome(true)}
            disabled={refreshing}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            {refreshing ? t('refreshing') : t('refresh')}
          </Button>
        </div>
      </section>

      {homeError && <PartialErrorBanner message={homeError} onRetry={() => void loadHome(true)} />}

      <Tabs defaultValue="daily" className="w-full">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="daily">
            <Newspaper className="h-4 w-4" />
            {t('tabDaily60s')}
          </TabsTrigger>
          <TabsTrigger value="hot">
            <Flame className="h-4 w-4" />
            {t('tabHot')}
          </TabsTrigger>
          <TabsTrigger value="ai">
            <Cpu className="h-4 w-4" />
            {t('tabAi')}
          </TabsTrigger>
          <TabsTrigger value="rss">
            <Rss className="h-4 w-4" />
            {t('tabRss')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="daily">
          {loading ? (
            <FeedSkeleton />
          ) : !homeData?.daily60s ? (
            <PartialErrorBanner
              message={t('daily60sEmpty')}
              onRetry={() => void loadHome(true)}
            />
          ) : (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-[hsl(var(--primary))]" />
                    {t('daily60sTitle')}
                  </CardTitle>
                  <Badge variant="secondary">
                    {homeData.daily60s.date}
                    {homeData.daily60s.dayOfWeek ? ` · ${homeData.daily60s.dayOfWeek}` : ''}
                    {homeData.daily60s.lunarDate ? ` · ${homeData.daily60s.lunarDate}` : ''}
                  </Badge>
                </div>
                {homeData.daily60s.tip && (
                  <CardDescription className="rounded-lg bg-[hsl(var(--primary)/0.07)] px-3 py-2 text-[hsl(var(--foreground))]">
                    <span className="mr-2 font-semibold text-[hsl(var(--primary))]">
                      {t('daily60sTip')}
                    </span>
                    {homeData.daily60s.tip}
                  </CardDescription>
                )}
              </CardHeader>
              <CardContent>
                <ol className="shn-density-list">
                  {homeData.daily60s.news.map((line, index) => (
                    <li
                      key={`${index}-${line.slice(0, 16)}`}
                      className="shn-card-pad flex items-start gap-3 rounded-xl border border-[hsl(var(--border)/0.7)] bg-[hsl(var(--background)/0.6)] leading-relaxed transition-colors hover:border-[hsl(var(--primary)/0.4)]"
                    >
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--primary)/0.12)] font-mono text-xs font-semibold text-[hsl(var(--primary))]">
                        {index + 1}
                      </span>
                      <span className="text-[0.95rem]">{line}</span>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="hot" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {HOT_BOARD_KEYS.map((key) => {
              const meta = HOT_BOARD_META[key]
              const active = activeBoard === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleBoardChange(key)}
                  className={cn(
                    'cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                    active
                      ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                      : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
                  )}
                >
                  {language === 'zh' ? meta.labelZh : meta.labelEn}
                </button>
              )
            })}
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => void loadBoard(activeBoard, true)}
              disabled={Boolean(boardLoading[activeBoard])}
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', boardLoading[activeBoard] && 'animate-spin')}
              />
              {t('refresh')}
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
            <Card>
              <CardContent className="pt-5">
                <ol className="shn-density-list">
                  {currentBoardItems.map((item, idx) => {
                    const href = sanitizeExternalUrl(item.url)
                    return (
                      <li
                        key={`${activeBoard}-${item.id || idx}-${item.title}`}
                        className="shn-card-pad flex items-start gap-3 rounded-xl border border-[hsl(var(--border)/0.7)] bg-[hsl(var(--background)/0.6)] transition-colors hover:border-[hsl(var(--primary)/0.45)]"
                      >
                        <span
                          className={cn(
                            'mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold',
                            idx < 3
                              ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                              : 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'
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
                              className="inline-flex items-start gap-1.5 font-medium hover:text-[hsl(var(--primary))] hover:underline"
                            >
                              <span>{item.title}</span>
                              <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 opacity-60" />
                            </a>
                          ) : (
                            <span className="font-medium">{item.title}</span>
                          )}
                          {item.description && (
                            <p className="line-clamp-2 text-sm text-[hsl(var(--muted-foreground))]">
                              {item.description}
                            </p>
                          )}
                        </div>
                        {item.hot && (
                          <Badge variant="secondary" className="shrink-0 font-mono">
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

        <TabsContent value="ai">
          {loading ? (
            <FeedSkeleton />
          ) : !homeData?.aiNews || homeData.aiNews.news.length === 0 ? (
            <PartialErrorBanner message={t('aiEmpty')} onRetry={() => void loadHome(true)} />
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[hsl(var(--muted-foreground))]">
                <span>
                  {homeData.aiNews.provider === 'ithome'
                    ? t('aiProviderFallback')
                    : t('aiProviderPrimary')}
                </span>
                <span>{homeData.aiNews.date}</span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {homeData.aiNews.news.map((item, idx) => {
                  const href = sanitizeExternalUrl(item.url)
                  return (
                    <Card
                      key={`${idx}-${item.title}`}
                      className="transition-colors hover:border-[hsl(var(--primary)/0.45)]"
                    >
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary">{item.source}</Badge>
                          <span className="text-xs text-[hsl(var(--muted-foreground))]">
                            {item.date}
                          </span>
                        </div>
                        <CardTitle className="mt-1 text-base">
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-start gap-1 hover:text-[hsl(var(--primary))] hover:underline"
                            >
                              <span>{item.title}</span>
                              <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 opacity-60" />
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

        <TabsContent value="rss" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{t('tabRss')}</CardTitle>
                <CardDescription>
                  <Link href="/settings" className="text-[hsl(var(--primary))] hover:underline">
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
                        className="flex items-center justify-between gap-2 rounded-lg border border-[hsl(var(--border))] p-2.5 text-sm"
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
                          'flex w-full cursor-pointer flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors',
                          selectedRssId === ALL_FEEDS_ID
                            ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.09)]'
                            : 'border-[hsl(var(--border))] hover:bg-[hsl(var(--accent))]'
                        )}
                      >
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                          <Layers className="h-3.5 w-3.5 text-[hsl(var(--primary))]" />
                          {t('rssAllFeeds')}
                        </span>
                        <span className="w-full truncate text-[11px] text-[hsl(var(--muted-foreground))]">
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
                            'flex w-full cursor-pointer flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors',
                            active
                              ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.09)]'
                              : 'border-[hsl(var(--border))] hover:bg-[hsl(var(--accent))]'
                          )}
                        >
                          <span className="text-sm font-medium">{source.name}</span>
                          <span className="w-full truncate text-[11px] text-[hsl(var(--muted-foreground))]">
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
                <Card>
                  <CardContent className="py-12 text-center text-sm text-[hsl(var(--muted-foreground))]">
                    {t('rssSelectPrompt')}
                  </CardContent>
                </Card>
              ) : (
                <Card>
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
                        <Badge variant="secondary">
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
                          <RefreshCw className="h-3.5 w-3.5" />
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
                            className="shn-card-pad rounded-xl border border-[hsl(var(--border)/0.7)] bg-[hsl(var(--background)/0.6)]"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                {item.sourceName && (
                                  <Badge variant="secondary" className="text-[11px]">
                                    {item.sourceName}
                                  </Badge>
                                )}
                                <div>
                                  {href ? (
                                    <a
                                      href={href}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-start gap-1.5 font-medium hover:text-[hsl(var(--primary))] hover:underline"
                                    >
                                      <span>{item.title}</span>
                                      <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 opacity-60" />
                                    </a>
                                  ) : (
                                    <span className="font-medium">{item.title}</span>
                                  )}
                                </div>
                              </div>
                              {item.pubDate && (
                                <span className="shrink-0 text-xs text-[hsl(var(--muted-foreground))]">
                                  {item.pubDate}
                                </span>
                              )}
                            </div>
                            {item.description && (
                              <p className="mt-1.5 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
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
