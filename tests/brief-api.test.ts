import { afterEach, describe, expect, it, vi } from 'vitest'
import * as dns from 'node:dns'
import { clearAggregatorCache, getBriefData } from '@/lib/server/aggregator'

describe('bilingual /api/brief aggregator (zh 60s + en BBC/NPR RSS)', () => {
  const originalWorkerEnabled = process.env.SIXTY_S_WORKER_ENABLED

  afterEach(() => {
    if (originalWorkerEnabled === undefined) {
      delete process.env.SIXTY_S_WORKER_ENABLED
    } else {
      process.env.SIXTY_S_WORKER_ENABLED = originalWorkerEnabled
    }
    clearAggregatorCache()
    vi.restoreAllMocks()
  })

  it('serves Chinese daily 60s brief and strips leading item numbers', async () => {
    delete process.env.SIXTY_S_WORKER_ENABLED

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.split('?')[0] === 'https://60s.oheng.com/v3/60s') {
        return new Response(
          JSON.stringify({
            date: '2026-12-28',
            dayOfWeek: '星期一',
            lunarDate: '丙午年十一月二十',
            tip: '给脖子放个 3 分钟小假',
            news: ['1、京沪高铁启用一站直达列车', '2. 规上工业企业利润稳定增长'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      return new Response('Unexpected URL', { status: 500 })
    })

    const brief = await getBriefData('zh', { refresh: true })
    expect(brief.ok).toBe(true)
    expect(brief.lang).toBe('zh')
    expect(brief.provider).toBe('60s-worker')
    expect(brief.fallbackUsed).toBe(false)
    expect(brief.items).toHaveLength(2)
    expect(brief.items[0]?.title).toBe('京沪高铁启用一站直达列车')
    expect(brief.items[1]?.title).toBe('规上工业企业利润稳定增长')
  })

  it('serves English BBC Top Stories RSS capped to 12 concise items', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '151.101.64.81', family: 4 },
    ] as never)

    const bbcItems = Array.from({ length: 16 }, (_, i) => {
      const n = i + 1
      return `<item><title>BBC Story ${n}</title><link>https://www.bbc.com/news/story-${n}</link><description>Short summary for story ${n}.</description><pubDate>Mon, 28 Dec 2026 08:00:00 GMT</pubDate></item>`
    }).join('')

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('feeds.bbci.co.uk')) {
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>BBC News</title>${bbcItems}</channel></rss>`,
          { status: 200, headers: { 'content-type': 'application/xml' } }
        )
      }
      return new Response('Unexpected', { status: 500 })
    })

    const brief = await getBriefData('en', { refresh: true })
    expect(brief.ok).toBe(true)
    expect(brief.lang).toBe('en')
    expect(brief.provider).toBe('bbc-rss')
    expect(brief.sourceName).toBe('BBC Top Stories')
    expect(brief.fallbackUsed).toBe(false)
    expect(brief.items).toHaveLength(12)
    expect(brief.items[0]?.title).toBe('BBC Story 1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back silently from BBC RSS to NPR Top News RSS when BBC is unavailable', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '151.101.64.81', family: 4 },
    ] as never)

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('feeds.bbci.co.uk')) {
        return new Response('Service Unavailable', { status: 503 })
      }
      if (url.includes('feeds.npr.org')) {
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>NPR News</title>
          <item><title>NPR Headline One</title><link>https://www.npr.org/2026/12/28/1</link><description>Concise NPR lead text.</description><pubDate>Mon, 28 Dec 2026 09:00:00 GMT</pubDate></item>
          </channel></rss>`,
          { status: 200, headers: { 'content-type': 'application/xml' } }
        )
      }
      return new Response('Not Found', { status: 404 })
    })

    const brief = await getBriefData('en', { refresh: true })
    expect(brief.ok).toBe(true)
    expect(brief.provider).toBe('npr-rss')
    expect(brief.sourceName).toBe('NPR Top News')
    expect(brief.fallbackUsed).toBe(true)
    expect(brief.items).toHaveLength(1)
    expect(brief.items[0]?.title).toBe('NPR Headline One')
  })
})
