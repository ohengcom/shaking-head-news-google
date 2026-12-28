import { z } from 'zod'

export const RotationModeSchema = z.enum(['swing', 'tilt'])
export type RotationMode = z.infer<typeof RotationModeSchema>

export const FontSizeSchema = z.enum(['small', 'medium', 'large', 'xlarge'])
export type FontSize = z.infer<typeof FontSizeSchema>

export const LayoutModeSchema = z.enum(['comfortable', 'compact'])
export type LayoutMode = z.infer<typeof LayoutModeSchema>

export const ThemeModeSchema = z.enum(['light', 'dark', 'system'])
export type ThemeMode = z.infer<typeof ThemeModeSchema>

export const LanguageSchema = z.enum(['zh', 'en'])
export type Language = z.infer<typeof LanguageSchema>

export const AppSettingsSchema = z.object({
  rotationEnabled: z.boolean(),
  rotationMode: RotationModeSchema,
  rotationInterval: z.number().min(15).max(300),
  maxAngle: z.number().min(0.5).max(5),
  fontSize: FontSizeSchema,
  layoutMode: LayoutModeSchema,
  theme: ThemeModeSchema,
  language: LanguageSchema,
  overrideReducedMotion: z.boolean(),
  version: z.number().int().positive(),
  updatedAt: z.number().nonnegative(),
})

export type AppSettings = z.infer<typeof AppSettingsSchema>

export const RssSourceSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  url: z.string().url().max(2048),
  enabled: z.boolean(),
})

export type RssSource = z.infer<typeof RssSourceSchema>

export const DailyStatsSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  readingSeconds: z.number().nonnegative(),
  rotationCount: z.number().int().nonnegative(),
  updatedAt: z.number().nonnegative(),
})

export type DailyStats = z.infer<typeof DailyStatsSchema>

export const DEFAULT_SETTINGS: AppSettings = {
  rotationEnabled: true,
  rotationMode: 'swing',
  rotationInterval: 30,
  maxAngle: 2,
  fontSize: 'medium',
  layoutMode: 'comfortable',
  theme: 'system',
  language: 'zh',
  overrideReducedMotion: false,
  version: 1,
  updatedAt: 0,
}

export const DEFAULT_RSS_SOURCES: RssSource[] = [
  {
    id: 'default-ithome',
    name: 'IT之家',
    url: 'https://www.ithome.com/rss/',
    enabled: true,
  },
  {
    id: 'default-sspai',
    name: '少数派',
    url: 'https://sspai.com/feed',
    enabled: true,
  },
  {
    id: 'default-bbc',
    name: 'BBC News',
    url: 'https://feeds.bbci.co.uk/news/rss.xml',
    enabled: false,
  },
  {
    id: 'default-sina',
    name: '新浪新闻',
    url: 'https://rss.sina.com.cn/news/china/focus15.xml',
    enabled: false,
  },
]

export const MAX_RSS_SOURCES = 200
