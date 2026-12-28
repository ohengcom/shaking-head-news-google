import { XMLParser } from 'fast-xml-parser'
import type { RssFeedItem } from '@/types/news'

export interface ParsedFeed {
  feedTitle: string
  items: RssFeedItem[]
}

const BLOCK_HTML_TAG_REGEX =
  /<\/?(?:address|article|aside|blockquote|body|br|caption|dd|details|div|dl|dt|figcaption|figure|footer|form|h[1-6]|head|header|hr|html|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul)(?:\s[^>]*)?\/?>/gi

const INLINE_HTML_TAG_REGEX =
  /<\/?(?:a|abbr|audio|b|bdi|bdo|button|cite|code|col|colgroup|data|del|dfn|em|font|i|iframe|img|input|ins|kbd|label|link|map|mark|meta|noscript|picture|q|rp|rt|ruby|s|samp|select|small|source|span|strong|sub|sup|svg|time|title|u|var|video|wbr)(?:\s[^>]*)?\/?>/gi

export function decodeHtmlEntities(input: string): string {
  const withoutCdata = input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')

  const unescaped = withoutCdata
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16)
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10)
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')

  return unescaped
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(BLOCK_HTML_TAG_REGEX, ' ')
    .replace(INLINE_HTML_TAG_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractText(value: unknown): string {
  if (typeof value === 'string') return decodeHtmlEntities(value)
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (Array.isArray(value)) return extractText(value[0])
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record['#text'] === 'string') return decodeHtmlEntities(record['#text'])
    if (typeof record['__cdata'] === 'string') return decodeHtmlEntities(record['__cdata'])
  }
  return ''
}

function sanitizeFeedLink(raw: string, baseUrl: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  try {
    const resolved = new URL(trimmed, baseUrl)
    if (resolved.protocol === 'https:' || resolved.protocol === 'http:') {
      return resolved.toString()
    }
    return ''
  } catch {
    return ''
  }
}

function extractAtomLink(linkNode: unknown, baseUrl: string): string {
  if (typeof linkNode === 'string') {
    return sanitizeFeedLink(linkNode, baseUrl)
  }
  const candidates = Array.isArray(linkNode) ? linkNode : linkNode ? [linkNode] : []
  const preferred =
    candidates.find(
      (item) =>
        item &&
        typeof item === 'object' &&
        (item as Record<string, unknown>)['@_rel'] === 'alternate' &&
        typeof (item as Record<string, unknown>)['@_href'] === 'string'
    ) ??
    candidates.find(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>)['@_href'] === 'string'
    )

  if (preferred && typeof preferred === 'object') {
    const href = (preferred as Record<string, unknown>)['@_href']
    if (typeof href === 'string') {
      return sanitizeFeedLink(href, baseUrl)
    }
  }
  return ''
}

function toArray<T>(value: T | T[] | undefined): T[] {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}

function normalizeDateString(raw: string): string {
  if (!raw) return ''
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return raw.slice(0, 32)
  return parsed.toISOString().slice(0, 10)
}

function truncateText(text: string, maxLength = 260): string {
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength).trimEnd()}...`
}

export function parseFeedXml(
  xml: string,
  fallbackUrl = 'https://example.com',
  maxItems = 30
): ParsedFeed {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: true,
    cdataPropName: '__cdata',
    processEntities: false,
  })

  const doc = parser.parse(xml) as Record<string, unknown>

  // RSS 2.0
  const rss = doc.rss as Record<string, unknown> | undefined
  const channel = rss?.channel as Record<string, unknown> | undefined
  if (channel) {
    const feedTitle = extractText(channel.title) || new URL(fallbackUrl).hostname
    const rawItems = toArray(channel.item)
    const items: RssFeedItem[] = []
    for (const rawItem of rawItems) {
      if (!rawItem || typeof rawItem !== 'object') continue
      const record = rawItem as Record<string, unknown>
      const title = extractText(record.title)
      const link = sanitizeFeedLink(
        extractText(record.link) || extractText(record.guid),
        fallbackUrl
      )
      if (!title || !link) continue
      const description = truncateText(
        extractText(record.description) || extractText(record['content:encoded'])
      )
      const pubDate = normalizeDateString(
        extractText(record.pubDate) || extractText(record['dc:date'])
      )
      items.push({ title, link, description, pubDate })
      if (items.length >= maxItems) break
    }
    return { feedTitle, items }
  }

  // Atom 1.0
  const feed = doc.feed as Record<string, unknown> | undefined
  if (feed) {
    const feedTitle = extractText(feed.title) || new URL(fallbackUrl).hostname
    const rawEntries = toArray(feed.entry)
    const items: RssFeedItem[] = []
    for (const rawEntry of rawEntries) {
      if (!rawEntry || typeof rawEntry !== 'object') continue
      const record = rawEntry as Record<string, unknown>
      const title = extractText(record.title)
      const link = extractAtomLink(record.link, fallbackUrl)
      if (!title || !link) continue
      const description = truncateText(
        extractText(record.summary) || extractText(record.content)
      )
      const pubDate = normalizeDateString(
        extractText(record.published) || extractText(record.updated)
      )
      items.push({ title, link, description, pubDate })
      if (items.length >= maxItems) break
    }
    return { feedTitle, items }
  }

  // RSS 1.0 / RDF
  const rdf = doc['rdf:RDF'] as Record<string, unknown> | undefined
  if (rdf) {
    const rdfChannel = rdf.channel as Record<string, unknown> | undefined
    const feedTitle = extractText(rdfChannel?.title) || new URL(fallbackUrl).hostname
    const rawItems = toArray(rdf.item)
    const items: RssFeedItem[] = []
    for (const rawItem of rawItems) {
      if (!rawItem || typeof rawItem !== 'object') continue
      const record = rawItem as Record<string, unknown>
      const title = extractText(record.title)
      const link = sanitizeFeedLink(extractText(record.link), fallbackUrl)
      if (!title || !link) continue
      const description = truncateText(extractText(record.description))
      const pubDate = normalizeDateString(extractText(record['dc:date']))
      items.push({ title, link, description, pubDate })
      if (items.length >= maxItems) break
    }
    return { feedTitle, items }
  }

  throw new Error('未能识别有效的 RSS 或 Atom 订阅格式')
}
