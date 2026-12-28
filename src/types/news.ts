export const HOT_BOARD_KEYS = [
  'weibo',
  'bili',
  'zhihu',
  'baidu',
  'toutiao',
  'douyin',
  'quark',
  'history',
  'it-news',
] as const

export type HotBoardKey = (typeof HOT_BOARD_KEYS)[number]

export interface HotBoardMeta {
  key: HotBoardKey
  labelZh: string
  labelEn: string
  accent: string
}

export const HOT_BOARD_META: Record<HotBoardKey, HotBoardMeta> = {
  weibo: { key: 'weibo', labelZh: '微博热搜', labelEn: 'Weibo', accent: '#f59e0b' },
  bili: { key: 'bili', labelZh: 'B站热搜', labelEn: 'Bilibili', accent: '#ec4899' },
  zhihu: { key: 'zhihu', labelZh: '知乎热榜', labelEn: 'Zhihu', accent: '#3b82f6' },
  baidu: { key: 'baidu', labelZh: '百度热搜', labelEn: 'Baidu', accent: '#2563eb' },
  douyin: { key: 'douyin', labelZh: '抖音热点', labelEn: 'Douyin', accent: '#111827' },
  toutiao: { key: 'toutiao', labelZh: '今日头条', labelEn: 'Toutiao', accent: '#ef4444' },
  quark: { key: 'quark', labelZh: '夸克热榜', labelEn: 'Quark', accent: '#0ea5e9' },
  history: { key: 'history', labelZh: '历史上的今天', labelEn: 'On This Day', accent: '#8b5cf6' },
  'it-news': { key: 'it-news', labelZh: 'IT之家', labelEn: 'IT Home', accent: '#dc2626' },
}

export interface Daily60sPayload {
  date: string
  news: string[]
  cover?: string
  tip?: string
  image?: string
  url?: string
  dayOfWeek: string
  lunarDate?: string
  updated?: string
  source?: string
}

export interface HotBoardItem {
  id?: string
  title: string
  url: string
  hot?: string
  hotValue?: number
  description?: string
  cover?: string
}

export interface AiNewsItem {
  title: string
  description: string
  url: string
  source: string
  date: string
}

export interface AiNewsPayload {
  date: string
  news: AiNewsItem[]
  provider?: '60s-worker' | 'ai-bot' | 'ithome'
}

export interface HomeSourceError {
  source: string
  message: string
}

export interface HomeApiResponse {
  ok: true
  generatedAt: string
  daily60s: Daily60sPayload | null
  aiNews: AiNewsPayload | null
  boards: {
    weibo: HotBoardItem[]
    bili: HotBoardItem[]
    zhihu: HotBoardItem[]
  }
  errors: HomeSourceError[]
}

export interface BoardApiResponse {
  ok: true
  key: HotBoardKey
  generatedAt: string
  items: HotBoardItem[]
}

export interface RssFeedItem {
  title: string
  link: string
  description: string
  pubDate: string
  sourceName?: string
}

export interface RssFeedResponse {
  ok: true
  feedTitle: string
  feedUrl: string
  items: RssFeedItem[]
  cached?: boolean
}

export type BriefLanguage = 'zh' | 'en'

export type BriefProvider =
  | '60s-worker'
  | 'jsdelivr'
  | 'github-raw'
  | 'bbc-rss'
  | 'npr-rss'
  | 'fallback'

export interface BriefItem {
  id: string
  title: string
  description?: string
  url?: string
  source: string
  publishedAt?: string
}

export interface BriefApiResponse {
  ok: true
  lang: BriefLanguage
  date: string
  dayOfWeek?: string
  lunarDate?: string
  tip?: string
  sourceName: string
  provider: BriefProvider
  fallbackUsed: boolean
  generatedAt: string
  items: BriefItem[]
}
