import * as dns from 'node:dns'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isBlockedIp, safeFetchRssXml, SsrfError, validateSafeHttpsUrl } from '@/lib/server/ssrf'
import { parseFeedXml } from '@/lib/server/rss'

describe('SSRF protection', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const blockedIps = [
    '127.0.0.1',
    '10.0.0.5',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.1.1',
    '172.16.0.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fc00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
  ]

  it.each(blockedIps)('blocks reserved/private IP %s directly and via DNS lookup', async (ip) => {
    expect(isBlockedIp(ip)).toBe(true)

    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: ip, family: ip.includes(':') ? 6 : 4 },
    ] as never)

    await expect(validateSafeHttpsUrl('https://evil.example.com/feed.xml')).rejects.toThrow(SsrfError)
  })

  it('rejects http protocol even when resolved to a public IP', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never)

    await expect(validateSafeHttpsUrl('http://example.com/rss.xml')).rejects.toThrow(SsrfError)
  })

  it('rejects non-standard HTTPS ports to prevent port scanning', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never)

    await expect(validateSafeHttpsUrl('https://example.com:8443/rss.xml')).rejects.toThrow(SsrfError)
  })

  it('allows https URL when DNS resolves exclusively to public IP', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never)

    const parsed = await validateSafeHttpsUrl('https://example.com/rss.xml')
    expect(parsed.hostname).toBe('example.com')
  })

  it('always blocks literal 198.18.x.x URLs and blocks 198.18.x.x DNS on Cloud Run/CI', async () => {
    expect(isBlockedIp('198.18.0.1')).toBe(true)
    await expect(validateSafeHttpsUrl('https://198.18.0.1/feed.xml')).rejects.toThrow(SsrfError)

    const prevKService = process.env.K_SERVICE
    try {
      process.env.K_SERVICE = 'shn-google'
      vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
        { address: '198.18.60.239', family: 4 },
      ] as never)
      await expect(validateSafeHttpsUrl('https://feeds.bbci.co.uk/news/rss.xml')).rejects.toThrow(
        SsrfError
      )
    } finally {
      if (prevKService === undefined) delete process.env.K_SERVICE
      else process.env.K_SERVICE = prevKService
    }
  })

  it('blocks redirect hops targeting private/metadata IPs', async () => {
    vi.spyOn(dns.promises, 'lookup').mockImplementation((async (hostname: string) => {
      if (hostname === 'public.example.com') {
        return [{ address: '93.184.216.34', family: 4 }]
      }
      if (hostname === 'internal.example.com') {
        return [{ address: '169.254.169.254', family: 4 }]
      }
      return [{ address: '127.0.0.1', family: 4 }]
    }) as unknown as typeof dns.promises.lookup)

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: 'https://internal.example.com/latest/meta-data/' },
      })
    )

    await expect(safeFetchRssXml('https://public.example.com/feed.xml')).rejects.toThrow(SsrfError)
  })

  it('rejects oversized feed bodies (> 1 MiB)', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never)

    const bigPayload = 'a'.repeat(1024 * 1024 + 100)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(bigPayload, {
        status: 200,
        headers: { 'content-type': 'application/xml' },
      })
    )

    await expect(safeFetchRssXml('https://public.example.com/big.xml')).rejects.toThrow(SsrfError)
  })

  it('decodes GBK/GB18030 XML feeds declared in XML prolog', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never)

    const enc = new TextEncoder()
    const prefix = enc.encode('<?xml version="1.0" encoding="gbk"?><rss version="2.0"><channel><title>')
    const gbkTitle = new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]) // 中文
    const mid = enc.encode('</title><item><title>')
    const gbkItem = new Uint8Array([0xb2, 0xe2, 0xca, 0xd4]) // 测试
    const suffix = enc.encode('</title><link>https://example.com/gbk</link></item></channel></rss>')

    const payload = new Uint8Array(
      prefix.length + gbkTitle.length + mid.length + gbkItem.length + suffix.length
    )
    let offset = 0
    for (const part of [prefix, gbkTitle, mid, gbkItem, suffix]) {
      payload.set(part, offset)
      offset += part.length
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(payload, {
        status: 200,
        headers: { 'content-type': 'application/xml' },
      })
    )

    const { xml } = await safeFetchRssXml('https://public.example.com/gbk.xml')
    const parsed = parseFeedXml(xml, 'https://public.example.com/gbk.xml')
    expect(parsed.feedTitle).toBe('中文')
    expect(parsed.items[0]?.title).toBe('测试')
  })
})

describe('RSS / Atom XML parsing', () => {
  it('parses RSS 2.0 XML accurately and strips HTML from descriptions', () => {
    const rss2 = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <title>示例科技 RSS</title>
        <item>
          <title><![CDATA[Google Cloud Run 新特性]]></title>
          <link>https://example.com/post-1</link>
          <description><![CDATA[<p>支持 <strong>Node.js 24</strong> 预构建直传。</p>]]></description>
          <pubDate>Sun, 27 Dec 2026 02:00:00 GMT</pubDate>
        </item>
      </channel>
    </rss>`

    const parsed = parseFeedXml(rss2, 'https://example.com/rss')
    expect(parsed.feedTitle).toBe('示例科技 RSS')
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0].title).toBe('Google Cloud Run 新特性')
    expect(parsed.items[0].link).toBe('https://example.com/post-1')
    expect(parsed.items[0].description).toBe('支持 Node.js 24 预构建直传。')
    expect(parsed.items[0].pubDate).toBe('2026-12-27')
  })

  it('parses Atom 1.0 XML accurately including alternate link selection', () => {
    const atom = `<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Example Atom Feed</title>
      <entry>
        <title>Hello Atom</title>
        <link rel="self" href="https://example.com/feed.xml" />
        <link rel="alternate" href="https://example.com/entries/hello" />
        <summary>&lt;div&gt;Clean summary text&lt;/div&gt;</summary>
        <updated>2026-12-27T05:30:00Z</updated>
      </entry>
    </feed>`

    const parsed = parseFeedXml(atom, 'https://example.com/feed.xml')
    expect(parsed.feedTitle).toBe('Example Atom Feed')
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0].title).toBe('Hello Atom')
    expect(parsed.items[0].link).toBe('https://example.com/entries/hello')
    expect(parsed.items[0].description).toBe('Clean summary text')
    expect(parsed.items[0].pubDate).toBe('2026-12-27')
  })

  it('preserves code angle brackets like Array<string> while stripping HTML tags', () => {
    const rss = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <title>Dev Feed</title>
        <item>
          <title>TypeScript Array&lt;string&gt; &amp; a &lt; b &gt; c</title>
          <link>https://example.com/ts</link>
          <description>&lt;p&gt;Use &lt;code&gt;Map&lt;K, V&gt;&lt;/code&gt; safely.&lt;/p&gt;</description>
          <pubDate>Mon, 28 Dec 2026 02:00:00 GMT</pubDate>
        </item>
      </channel>
    </rss>`

    const parsed = parseFeedXml(rss, 'https://example.com/rss')
    expect(parsed.items[0].title).toBe('TypeScript Array<string> & a < b > c')
    expect(parsed.items[0].description).toBe('Use Map<K, V> safely.')
  })
})
