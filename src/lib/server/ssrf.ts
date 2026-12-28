import * as dns from 'node:dns'
import * as net from 'node:net'

export const MAX_RSS_BYTES = 1024 * 1024 // 1 MiB
export const MAX_RSS_REDIRECTS = 2
export const RSS_FETCH_TIMEOUT_MS = 8_000

const USER_AGENT =
  'Mozilla/5.0 (compatible; ShakingHeadNewsGoogle/1.0; +https://cloud.google.com/run)'

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
])

export class SsrfError extends Error {
  readonly status: number

  constructor(message: string, status = 400) {
    super(message)
    this.name = 'SsrfError'
    this.status = status
  }
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const octets: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const value = Number(part)
    if (value < 0 || value > 255) return null
    octets.push(value)
  }
  return [octets[0], octets[1], octets[2], octets[3]]
}

export function isBlockedIpv4(ip: string, options?: { allowFakeIpDns?: boolean }): boolean {
  const octets = parseIpv4Octets(ip)
  if (!octets) return true
  const [a, b, c] = octets

  if (a === 0) return true // 0.0.0.0/8
  if (a === 10) return true // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (!options?.allowFakeIpDns && a === 198 && (b === 18 || b === 19)) return true // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved

  return false
}

function expandIpv6Words(rawIp: string): number[] | null {
  const withoutZone = rawIp.split('%')[0] ?? ''
  if (!withoutZone) return null

  let working = withoutZone.toLowerCase()
  const lastColon = working.lastIndexOf(':')
  if (lastColon !== -1 && working.includes('.')) {
    const ipv4Tail = working.slice(lastColon + 1)
    const octets = parseIpv4Octets(ipv4Tail)
    if (!octets) return null
    const high = ((octets[0] << 8) | octets[1]).toString(16)
    const low = ((octets[2] << 8) | octets[3]).toString(16)
    working = `${working.slice(0, lastColon + 1)}${high}:${low}`
  }

  const doubleColonParts = working.split('::')
  if (doubleColonParts.length > 2) return null

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return []
    const tokens = segment.split(':')
    const values: number[] = []
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(token)) return null
      values.push(Number.parseInt(token, 16))
    }
    return values
  }

  if (doubleColonParts.length === 2) {
    const left = parseGroups(doubleColonParts[0])
    const right = parseGroups(doubleColonParts[1])
    if (!left || !right) return null
    const missing = 8 - (left.length + right.length)
    if (missing < 1) return null
    return [...left, ...new Array<number>(missing).fill(0), ...right]
  }

  const full = parseGroups(working)
  return full && full.length === 8 ? full : null
}

function wordsToIpv4(high: number, low: number): string {
  return `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`
}

export function isBlockedIpv6(ip: string): boolean {
  const words = expandIpv6Words(ip)
  if (!words) return true // Fail closed on unparseable IPv6.

  const allZeroPrefix6 = words.slice(0, 6).every((w) => w === 0)
  const allZeroPrefix5 = words.slice(0, 5).every((w) => w === 0)

  // :: (unspecified) and ::1 (loopback)
  if (allZeroPrefix6 && words[6] === 0 && (words[7] === 0 || words[7] === 1)) {
    return true
  }

  // IPv4-mapped IPv6 (::ffff:0:0/96)
  if (allZeroPrefix5 && words[5] === 0xffff) {
    return isBlockedIpv4(wordsToIpv4(words[6], words[7]))
  }

  // Deprecated IPv4-compatible IPv6 (::a.b.c.d)
  if (allZeroPrefix6) {
    return isBlockedIpv4(wordsToIpv4(words[6], words[7]))
  }

  // NAT64 well-known prefix (64:ff9b::/96)
  if (
    words[0] === 0x0064 &&
    words[1] === 0xff9b &&
    words[2] === 0 &&
    words[3] === 0 &&
    words[4] === 0 &&
    words[5] === 0
  ) {
    return isBlockedIpv4(wordsToIpv4(words[6], words[7]))
  }

  const w0 = words[0]
  if ((w0 & 0xfe00) === 0xfc00) return true // fc00::/7 (unique local fc00::, fd00::)
  if ((w0 & 0xffc0) === 0xfe80) return true // fe80::/10 (link-local)
  if ((w0 & 0xffc0) === 0xfec0) return true // fec0::/10 (deprecated site-local)
  if ((w0 & 0xff00) === 0xff00) return true // ff00::/8 (multicast)
  if (w0 === 0x2001 && words[1] === 0x0db8) return true // 2001:db8::/32 (documentation)
  if (w0 === 0x2002) {
    // 6to4 embeds IPv4 in words[1], words[2]
    return isBlockedIpv4(wordsToIpv4(words[1], words[2]))
  }

  return false
}

export function isBlockedIp(rawIp: string, options?: { allowFakeIpDns?: boolean }): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, '')
  const family = net.isIP(cleaned)
  if (family === 4) return isBlockedIpv4(cleaned, options)
  if (family === 6) return isBlockedIpv6(cleaned)
  return true
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, '')
  if (!normalized) return true
  if (BLOCKED_HOSTNAMES.has(normalized)) return true
  if (normalized.endsWith('.localhost') || normalized.endsWith('.local')) return true
  return false
}

export async function validateSafeHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new SsrfError('无效的订阅地址', 400)
  }

  if (parsed.protocol !== 'https:') {
    throw new SsrfError('仅允许 HTTPS 协议的订阅地址', 400)
  }

  if (parsed.port && parsed.port !== '443') {
    throw new SsrfError('仅允许标准 HTTPS 端口（443）', 400)
  }

  if (parsed.username || parsed.password) {
    throw new SsrfError('不允许包含账号凭据的订阅地址', 400)
  }

  const unbracketedHost = parsed.hostname.replace(/^\[|\]$/g, '')
  if (isBlockedHostname(unbracketedHost)) {
    throw new SsrfError('禁止访问本地或保留域名', 403)
  }

  if (net.isIP(unbracketedHost) !== 0) {
    if (isBlockedIp(unbracketedHost)) {
      throw new SsrfError('禁止访问私网或保留 IP 地址', 403)
    }
    return parsed
  }

  let addresses: Array<{ address: string; family: number }>
  try {
    addresses = await dns.promises.lookup(unbracketedHost, { all: true, verbatim: true })
  } catch {
    throw new SsrfError('订阅域名解析失败', 400)
  }

  if (!addresses || addresses.length === 0) {
    throw new SsrfError('订阅域名未返回有效 IP', 400)
  }

  // Local developer machines using TUN Fake-IP proxies resolve public domains
  // into 198.18.0.0/15; enforce strict blocking on Cloud Run (`K_SERVICE`) and
  // CI (`CI`) and always block literal 198.18.x.x URLs above.
  const allowFakeIpDns = !process.env.K_SERVICE && !process.env.CI

  for (const record of addresses) {
    if (isBlockedIp(record.address, { allowFakeIpDns })) {
      throw new SsrfError('目标域名解析到受限的私网或保留地址', 403)
    }
  }

  return parsed
}

function isAllowedFeedContentType(contentType: string | null): boolean {
  if (!contentType) return true
  const normalized = contentType.toLowerCase()
  return (
    normalized.includes('xml') ||
    normalized.includes('rss') ||
    normalized.includes('atom') ||
    normalized.includes('text/plain')
  )
}

function detectXmlCharset(bytes: Uint8Array, contentType: string | null): string {
  const ctMatch = contentType?.match(/charset\s*=\s*["']?([a-zA-Z0-9._-]+)["']?/i)
  if (ctMatch?.[1]) {
    return ctMatch[1].trim().toLowerCase()
  }

  const headLen = Math.min(bytes.byteLength, 256)
  let asciiHead = ''
  for (let i = 0; i < headLen; i += 1) {
    asciiHead += String.fromCharCode(bytes[i] ?? 0)
  }
  const xmlMatch = asciiHead.match(/<\?xml[^>]*encoding\s*=\s*["']([a-zA-Z0-9._-]+)["']/i)
  if (xmlMatch?.[1]) {
    return xmlMatch[1].trim().toLowerCase()
  }

  return 'utf-8'
}

function decodeFeedBytes(bytes: Uint8Array, contentType: string | null): string {
  const charset = detectXmlCharset(bytes, contentType)
  const normalized =
    charset === 'gb2312' || charset === 'gbk' || charset === 'gb_2312-80' ? 'gb18030' : charset

  try {
    return new TextDecoder(normalized, { fatal: false }).decode(bytes)
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  }
}

async function readBodyWithLimit(response: Response, maxBytes: number): Promise<string> {
  const contentType = response.headers.get('content-type')
  const declaredLength = Number(response.headers.get('content-length') || '')
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel().catch(() => {})
    throw new SsrfError('订阅响应体超过 1 MiB 限制', 413)
  }

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer())
    if (buf.byteLength > maxBytes) {
      throw new SsrfError('订阅响应体超过 1 MiB 限制', 413)
    }
    return decodeFeedBytes(buf, contentType)
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new SsrfError('订阅响应体超过 1 MiB 限制', 413)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }

  return decodeFeedBytes(merged, contentType)
}

export async function safeFetchRssXml(rawUrl: string): Promise<{
  finalUrl: string
  xml: string
}> {
  let currentUrl = await validateSafeHttpsUrl(rawUrl)

  for (let attempt = 0; attempt <= MAX_RSS_REDIRECTS; attempt += 1) {
    const response = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, text/plain;q=0.5',
      },
      signal: AbortSignal.timeout(RSS_FETCH_TIMEOUT_MS),
    })

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      await response.body?.cancel().catch(() => {})
      if (!location) {
        throw new SsrfError('重定向响应缺少目标地址', 502)
      }
      if (attempt >= MAX_RSS_REDIRECTS) {
        throw new SsrfError('重定向次数超过限制（最多 2 次）', 400)
      }
      const nextRaw = new URL(location, currentUrl).toString()
      currentUrl = await validateSafeHttpsUrl(nextRaw)
      continue
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw new SsrfError(`订阅源返回 HTTP ${response.status}`, 502)
    }

    const contentType = response.headers.get('content-type')
    if (!isAllowedFeedContentType(contentType)) {
      await response.body?.cancel().catch(() => {})
      throw new SsrfError('目标地址返回的内容不是有效的 XML/RSS 格式', 415)
    }

    const xml = await readBodyWithLimit(response, MAX_RSS_BYTES)
    return {
      finalUrl: currentUrl.toString(),
      xml,
    }
  }

  throw new SsrfError('重定向次数超过限制', 400)
}
