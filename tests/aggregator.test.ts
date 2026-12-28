import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as dns from 'node:dns'
import {
  clearAggregatorCache,
  fetchAiNewsRaw,
  fetchDaily60sRaw,
  getCachedRssFeed,
  getHomeData,
  getHotBoard,
  getShanghaiDateParts,
  normalizeAiBotDate,
} from '@/lib/server/aggregator'

describe('aggregator', () => {
  const originalWorkerEnabled = process.env.SIXTY_S_WORKER_ENABLED
  const originalWorkerBaseUrl = process.env.SIXTY_S_WORKER_BASE_URL
  const originalWorkerApiKey = process.env.SIXTY_S_WORKER_API_KEY
  const originalHotListBaseUrl = process.env.HOT_LIST_API_BASE_URL
  const originalHotListApiKey = process.env.HOT_LIST_API_KEY

  const restoreWorkerEnv = () => {
    const pairs: Array<[string, string | undefined]> = [
      ['SIXTY_S_WORKER_ENABLED', originalWorkerEnabled],
      ['SIXTY_S_WORKER_BASE_URL', originalWorkerBaseUrl],
      ['SIXTY_S_WORKER_API_KEY', originalWorkerApiKey],
      ['HOT_LIST_API_BASE_URL', originalHotListBaseUrl],
      ['HOT_LIST_API_KEY', originalHotListApiKey],
    ]
    for (const [key, value] of pairs) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }

  afterEach(() => {
    restoreWorkerEnv()
    clearAggregatorCache()
    vi.restoreAllMocks()
  })

  describe('direct upstream parsers (Worker disabled)', () => {
    beforeEach(() => {
      process.env.SIXTY_S_WORKER_ENABLED = 'false'
    })

    it('falls back from day 0 (404) to previous day for 60s daily brief', async () => {
      const day0 = getShanghaiDateParts(0).iso
      const dayMinus1 = getShanghaiDateParts(-1).iso

      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url.includes(day0)) {
          return new Response('Not Found', { status: 404 })
        }
        if (url.includes(dayMinus1)) {
          return new Response(
            JSON.stringify({
              date: dayMinus1,
              news: ['1. 第一条简报测试内容', '2. 第二条简报测试内容'],
              lunar_date: '丙午年十一月十八',
              tip: '保持好心情',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Not Found', { status: 404 })
      })

      const result = await fetchDaily60sRaw()
      expect(result.date).toBe(dayMinus1)
      expect(result.news.length).toBe(2)
      expect(result.lunarDate).toBe('丙午年十一月十八')
      expect(result.tip).toBe('保持好心情')
      expect(fetchMock).toHaveBeenCalled()
    })

    it('tolerates partial upstream failure in getHomeData and records errors', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()

        // Simulate Weibo failure
        if (url.includes('weibo.com')) {
          throw new Error('Weibo upstream timeout')
        }

        // 60s success
        if (url.includes('60s-static-host')) {
          return new Response(
            JSON.stringify({
              date: '2026-12-27',
              news: ['新闻条目 A', '新闻条目 B'],
              tip: '测试微语',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }

        // AI news fallback to IT之家 RSS
        if (url.includes('ai-bot.cn')) {
          return new Response('Service Unavailable', { status: 503 })
        }
        if (url.includes('ithome.com/rss')) {
          return new Response(
            `<?xml version="1.0" encoding="UTF-8"?>
          <rss version="2.0"><channel><title>IT之家</title>
          <item><title>AI 测试新闻</title><link>https://www.ithome.com/1.htm</link><description>摘要</description><pubDate>Sun, 27 Dec 2026 08:00:00 GMT</pubDate></item>
          </channel></rss>`,
            { status: 200, headers: { 'content-type': 'application/xml' } }
          )
        }

        // Bilibili success
        if (url.includes('bilibili.com')) {
          return new Response(
            JSON.stringify({ list: [{ hot_id: 'b1', keyword: 'B站热门测试' }] }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }

        // Zhihu success
        if (url.includes('zhihu.com')) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  detail_text: '120万热度',
                  target: {
                    title: '知乎热门测试',
                    excerpt: '测试摘要',
                    url: 'https://api.zhihu.com/questions/12345',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }

        return new Response('Not Found', { status: 404 })
      })

      const home = await getHomeData({ refresh: true })
      expect(home.ok).toBe(true)
      expect(home.daily60s?.news.length).toBe(2)
      expect(home.aiNews?.provider).toBe('ithome')
      expect(home.aiNews?.news.length).toBe(1)
      expect(home.boards.bili.length).toBe(1)
      expect(home.boards.zhihu.length).toBe(1)
      expect(home.boards.weibo).toEqual([])
      expect(home.errors.some((e) => e.source === 'weibo')).toBe(true)
    })
  })

  describe('self-hosted 60s Worker integration', () => {
    beforeEach(() => {
      delete process.env.SIXTY_S_WORKER_ENABLED
      delete process.env.SIXTY_S_WORKER_BASE_URL
      delete process.env.SIXTY_S_WORKER_API_KEY
      delete process.env.HOT_LIST_API_BASE_URL
      delete process.env.HOT_LIST_API_KEY
    })

    it('uses Worker /v3/60s directly without calling static CDN fallback URLs', async () => {
      const calledUrls: string[] = []
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        calledUrls.push(url)
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/60s') {
          return new Response(
            JSON.stringify({
              date: '2026-12-27',
              news: ['Worker 新闻 1', 'Worker 新闻 2'],
              cover: 'https://example.com/cover.png',
              tip: 'Worker 微语',
              image: 'https://example.com/daily.png',
              url: 'https://example.com/daily',
              dayOfWeek: '星期日',
              lunarDate: '丙午年十一月十九',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Unexpected URL', { status: 500 })
      })

      const result = await fetchDaily60sRaw()
      expect(result.date).toBe('2026-12-27')
      expect(result.news).toEqual(['Worker 新闻 1', 'Worker 新闻 2'])
      expect(result.dayOfWeek).toBe('星期日')
      expect(result.lunarDate).toBe('丙午年十一月十九')
      expect(result.tip).toBe('Worker 微语')
      expect(result.source).toBe('60s-worker')
      expect(calledUrls).toEqual(['https://60s.oheng.com/v3/60s'])
      expect(calledUrls.some((u) => u.includes('60s-static-host'))).toBe(false)
    })

    it('falls back to static mirrors when Worker /v3/60s returns 500', async () => {
      const calledUrls: string[] = []
      const day0 = getShanghaiDateParts(0).iso

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        calledUrls.push(url)
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/60s') {
          return new Response('Internal Server Error', { status: 500 })
        }
        if (url.includes('60s-static-host') && url.includes(day0)) {
          return new Response(
            JSON.stringify({
              date: day0,
              news: ['静态镜像新闻 1'],
              day_of_week: '星期日',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Not Found', { status: 404 })
      })

      const result = await fetchDaily60sRaw()
      expect(result.date).toBe(day0)
      expect(result.news).toEqual(['静态镜像新闻 1'])
      expect(result.source).toBe('jsdelivr')
      expect(calledUrls[0]).toBe('https://60s.oheng.com/v3/60s')
      expect(calledUrls.some((u) => u.includes('60s-static-host'))).toBe(true)
    })

    it('maps Worker /v3/weibo items without hotValue safely', async () => {
      const calledUrls: string[] = []
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        calledUrls.push(url)
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/weibo') {
          return new Response(
            JSON.stringify([
              { title: '微博测试热搜 A', url: 'https://s.weibo.com/weibo?q=A' },
              { title: '微博测试热搜 B &amp; 补充', url: 'http://s.weibo.com/weibo?q=B' },
            ]),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Unexpected URL', { status: 500 })
      })

      const items = await getHotBoard('weibo', true)
      expect(items).toEqual([
        { title: '微博测试热搜 A', url: 'https://s.weibo.com/weibo?q=A' },
        { title: '微博测试热搜 B & 补充', url: 'https://s.weibo.com/weibo?q=B' },
      ])
      expect(items[0].hotValue).toBeUndefined()
      expect(items[0].hot).toBeUndefined()
      expect(calledUrls).toEqual(['https://60s.oheng.com/v3/weibo?limit=30'])
    })

    it('falls back to direct Weibo endpoint when Worker /v3/weibo returns 502', async () => {
      const calledUrls: string[] = []
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        calledUrls.push(url)
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/weibo') {
          return new Response('Bad Gateway', { status: 502 })
        }
        if (url.split('?')[0] === 'https://weibo.com/ajax/side/hotSearch') {
          return new Response(
            JSON.stringify({
              data: {
                realtime: [
                  { note: '直连微博词条', num: 25600, is_ad: 0 },
                  { note: '广告词条', num: 99999, is_ad: 1 },
                ],
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Unexpected URL', { status: 500 })
      })

      const items = await getHotBoard('weibo', true)
      expect(calledUrls).toEqual([
        'https://60s.oheng.com/v3/weibo?limit=30',
        'https://weibo.com/ajax/side/hotSearch',
      ])
      expect(items).toHaveLength(1)
      expect(items[0].title).toBe('直连微博词条')
      expect(items[0].hotValue).toBe(25600)
      expect(items[0].hot).toBe('2.56w')
    })

    it('skips Worker completely when disabled and strips trailing slash from custom base URL', async () => {
      process.env.SIXTY_S_WORKER_ENABLED = 'FALSE'
      const disabledCalls: string[] = []
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        disabledCalls.push(url)
        if (url.split('?')[0] === 'https://weibo.com/ajax/side/hotSearch') {
          return new Response(
            JSON.stringify({ data: { realtime: [{ word: '直连热搜', raw_hot: 1200 }] } }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Not Found', { status: 404 })
      })

      const directItems = await getHotBoard('weibo', true)
      expect(directItems).toHaveLength(1)
      expect(disabledCalls.some((u) => u.includes('60s.oheng.com'))).toBe(false)
      expect(disabledCalls).toEqual(['https://weibo.com/ajax/side/hotSearch'])

      clearAggregatorCache()
      process.env.SIXTY_S_WORKER_ENABLED = 'true'
      process.env.SIXTY_S_WORKER_BASE_URL = 'https://example-worker.test/v3/'
      const customCalls: string[] = []
      fetchMock.mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        customCalls.push(url)
        if (url.split('?')[0] === 'https://example-worker.test/v3/baidu/hot') {
          return new Response(
            JSON.stringify([
              {
                title: '百度热点',
                description: '自定义 Worker 测试',
                url: 'https://www.baidu.com/s?wd=test',
              },
            ]),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Not Found', { status: 404 })
      })

      const baiduItems = await getHotBoard('baidu', true)
      expect(baiduItems).toHaveLength(1)
      expect(baiduItems[0].description).toBe('自定义 Worker 测试')
      expect(customCalls.map((u) => u.split('?')[0])).toEqual(['https://example-worker.test/v3/baidu/hot'])
      expect(customCalls[0]).toContain('limit=30')
    })

    it('uses Worker /v3/ai-news?all=true as primary AI news source and Worker for bili/quark/it-news', async () => {
      const calledUrls: string[] = []
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        calledUrls.push(url)
        if (url === 'https://60s.oheng.com/v3/ai-news?all=true') {
          return new Response(
            JSON.stringify({
              date: '2026-12-28',
              news: [
                {
                  title: 'Worker AI 快讯',
                  description: '来自自托管 60s v3',
                  url: 'https://example.com/ai-1',
                  source: 'AI-Bot',
                  date: '2026-12-28',
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/bili') {
          return new Response(
            JSON.stringify([{ title: 'B站 Worker 热搜', url: 'https://search.bilibili.com/all?keyword=test' }]),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/quark') {
          return new Response(
            JSON.stringify([{ title: '夸克 Worker 热点', url: 'https://123.quark.cn/detail?item_id=1' }]),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/it-news') {
          return new Response(
            JSON.stringify([
              {
                title: 'IT之家 Worker 快讯',
                description: '科技摘要',
                url: 'https://www.ithome.com/0/888/123.htm',
                published: '2026-12-28 10:00:00',
              },
            ]),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Unexpected URL', { status: 500 })
      })

      const aiNews = await fetchAiNewsRaw()
      expect(aiNews.provider).toBe('60s-worker')
      expect(aiNews.news).toEqual([
        {
          title: 'Worker AI 快讯',
          description: '来自自托管 60s v3',
          url: 'https://example.com/ai-1',
          source: 'AI-Bot',
          date: '2026-12-28',
        },
      ])
      expect(calledUrls.some((u) => u.includes('ai-bot.cn'))).toBe(false)

      const [biliItems, quarkItems, itNewsItems] = await Promise.all([
        getHotBoard('bili', true),
        getHotBoard('quark', true),
        getHotBoard('it-news', true),
      ])
      expect(biliItems[0]?.title).toBe('B站 Worker 热搜')
      expect(quarkItems[0]?.title).toBe('夸克 Worker 热点')
      expect(itNewsItems[0]?.title).toBe('IT之家 Worker 快讯')
      expect(itNewsItems[0]?.hot).toBe('2026-12-28')
    })

    it('falls back from Worker /v3/ai-news -> AI-Bot -> Worker /v3/it-news -> IT之家 RSS', async () => {
      const calledUrls: string[] = []
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        calledUrls.push(url)
        if (url.startsWith('https://60s.oheng.com/v3/ai-news')) {
          return new Response('Forbidden', { status: 403 })
        }
        if (url.includes('ai-bot.cn')) {
          return new Response('Service Unavailable', { status: 503 })
        }
        if (url.startsWith('https://60s.oheng.com/v3/it-news')) {
          return new Response(
            JSON.stringify([
              {
                title: 'IT之家快讯',
                description: 'Worker IT 资讯摘要',
                url: 'https://www.ithome.com/0/888/123.htm',
                published: '2026-12-27 12:00:00',
                publishedAt: 1798369002000,
              },
            ]),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Unexpected URL', { status: 500 })
      })

      const aiNews = await fetchAiNewsRaw()
      expect(aiNews.provider).toBe('ithome')
      expect(aiNews.date).toBe('2026-12-27')
      expect(aiNews.news[0]?.source).toBe('60s Worker IT资讯')
      expect(calledUrls.some((u) => u.includes('ithome.com/rss'))).toBe(false)
    })

    it('falls back to IT之家 RSS when Worker ai-news, AI-Bot, and Worker it-news all fail', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url.startsWith('https://60s.oheng.com/v3/')) {
          return new Response('Forbidden', { status: 403 })
        }
        if (url.includes('ai-bot.cn')) {
          return new Response('Service Unavailable', { status: 503 })
        }
        if (url.includes('ithome.com/rss')) {
          return new Response(
            `<?xml version="1.0" encoding="UTF-8"?>
            <rss version="2.0"><channel><title>IT之家</title>
            <item><title>RSS 兜底新闻</title><link>https://www.ithome.com/2.htm</link><description>RSS 摘要</description><pubDate>Sun, 27 Dec 2026 08:00:00 GMT</pubDate></item>
            </channel></rss>`,
            { status: 200, headers: { 'content-type': 'application/xml' } }
          )
        }
        return new Response('Not Found', { status: 404 })
      })

      const aiNews = await fetchAiNewsRaw()
      expect(aiNews.provider).toBe('ithome')
      expect(aiNews.news[0]?.source).toBe('IT之家')
      expect(aiNews.news[0]?.title).toBe('RSS 兜底新闻')

      const itBoard = await getHotBoard('it-news', true)
      expect(itBoard[0]?.title).toBe('RSS 兜底新闻')
    })

    it('supports Vercel-compatible HOT_LIST_API_BASE_URL and HOT_LIST_API_KEY env aliases', async () => {
      process.env.HOT_LIST_API_BASE_URL = 'https://alias-worker.test/v3/'
      process.env.HOT_LIST_API_KEY = 'alias-secret-key'
      let capturedKey: string | null = null
      let capturedUrl = ''

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        capturedUrl = typeof input === 'string' ? input : input.toString()
        capturedKey = new Headers(init?.headers).get('x-60s-api-key')
        return new Response(
          JSON.stringify([{ title: 'Alias 词条', url: 'https://example.com/a', hot_value: 15000 }]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      })

      const items = await getHotBoard('weibo', true)
      expect(capturedUrl).toBe('https://alias-worker.test/v3/weibo?limit=30')
      expect(capturedKey).toBe('alias-secret-key')
      expect(items[0]?.hot).toBe('1.5w')
    })

    it('does not starve single-feed maxItems when RSS cache was warmed with a smaller limit', async () => {
      vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
        { address: '93.184.216.34', family: 4 },
      ] as never)

      const xmlItems = Array.from({ length: 25 }, (_, i) => {
        const n = i + 1
        return `<item><title>条目 ${n}</title><link>https://example.com/${n}</link><pubDate>Mon, 28 Dec 2026 02:00:00 GMT</pubDate></item>`
      }).join('')
      const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Test Feed</title>${xmlItems}</channel></rss>`

      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(xml, { status: 200, headers: { 'content-type': 'application/xml' } })
      )

      const aggSlice = await getCachedRssFeed('https://example.com/feed.xml', { maxItems: 15 })
      expect(aggSlice.items).toHaveLength(15)

      const singleView = await getCachedRssFeed('https://example.com/feed.xml', { maxItems: 30 })
      expect(singleView.cached).toBe(true)
      expect(singleView.items).toHaveLength(25)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('sends optional X-60s-Api-Key header when SIXTY_S_WORKER_API_KEY is configured', async () => {
      process.env.SIXTY_S_WORKER_API_KEY = 'secret-waf-token'
      let capturedKey: string | null = null

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString()
        const headers = new Headers(init?.headers)
        capturedKey = headers.get('x-60s-api-key')
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/history') {
          return new Response(
            JSON.stringify({
              items: [
                {
                  title: '历史上的今天测试事件',
                  year: '1999',
                  url: 'https://baike.baidu.com/item/test',
                  description: '历史简介',
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response('Not Found', { status: 404 })
      })

      const history = await getHotBoard('history', true)
      expect(capturedKey).toBe('secret-waf-token')
      expect(history).toEqual([
        {
          title: '历史上的今天测试事件',
          url: 'https://baike.baidu.com/item/test',
          hot: '1999年',
          description: '历史简介',
        },
      ])
    })

    it('resolves New Year boundary dates accurately in normalizeAiBotDate', () => {
      expect(normalizeAiBotDate('12月31日', '2027-01-01')).toBe('2026-12-31')
      expect(normalizeAiBotDate('1月1日', '2027-01-01')).toBe('2027-01-01')
      expect(normalizeAiBotDate('1月2日', '2026-12-31')).toBe('2027-01-02')
      expect(normalizeAiBotDate('12月28日', '2026-12-28')).toBe('2026-12-28')
    })

    it('serves stale cached board data on transient upstream outage', async () => {
      let attempt = 0
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url.split('?')[0] === 'https://60s.oheng.com/v3/weibo') {
          attempt += 1
          if (attempt === 1) {
            return new Response(
              JSON.stringify([{ title: '首轮缓存热搜', url: 'https://s.weibo.com/weibo?q=1' }]),
              { status: 200, headers: { 'content-type': 'application/json' } }
            )
          }
          return new Response('Upstream Error', { status: 502 })
        }
        return new Response('Upstream Error', { status: 502 })
      })

      const first = await getHotBoard('weibo', true)
      expect(first[0]?.title).toBe('首轮缓存热搜')

      const second = await getHotBoard('weibo', true)
      expect(second[0]?.title).toBe('首轮缓存热搜')
    })
  })
})
