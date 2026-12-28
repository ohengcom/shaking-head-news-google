import {
  AppSettingsSchema,
  DEFAULT_RSS_SOURCES,
  DEFAULT_SETTINGS,
  DailyStatsSchema,
  RssSourceSchema,
  type AppSettings,
  type DailyStats,
  type RssSource,
} from '@/types/settings'
import { formatLocalDateKey } from '@/lib/utils'

export const STORAGE_KEYS = {
  settings: 'shn_google_settings_v1',
  rssSources: 'shn_google_rss_sources_v1',
  rssVersion: 'shn_google_rss_meta_v1',
  stats: 'shn_google_daily_stats_v1',
  lastSync: 'shn_google_last_sync_v1',
  lastSyncUid: 'shn_google_last_uid_v1',
  localPrefs: 'shn_google_local_prefs_v1',
} as const

export interface LocalOnlyPrefs {
  dailyGoal: number
  reminderEnabled: boolean
}

export const DEFAULT_LOCAL_PREFS: LocalOnlyPrefs = {
  dailyGoal: 20,
  reminderEnabled: false,
}

export interface RssSourcesEnvelope {
  sources: RssSource[]
  version: number
  updatedAt: number
}

function getLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadLocalSettings(): AppSettings {
  const storage = getLocalStorage()
  if (!storage) return { ...DEFAULT_SETTINGS }
  try {
    const raw = storage.getItem(STORAGE_KEYS.settings)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = AppSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) })
    return parsed.success ? parsed.data : { ...DEFAULT_SETTINGS }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveLocalSettings(settings: AppSettings): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings))
  } catch {
    // Ignore quota errors gracefully.
  }
}

export function loadLocalRssEnvelope(): RssSourcesEnvelope {
  const storage = getLocalStorage()
  if (!storage) {
    return { sources: [...DEFAULT_RSS_SOURCES], version: 1, updatedAt: 0 }
  }
  try {
    const rawSources = storage.getItem(STORAGE_KEYS.rssSources)
    const rawMeta = storage.getItem(STORAGE_KEYS.rssVersion)
    const meta = rawMeta ? (JSON.parse(rawMeta) as { version?: number; updatedAt?: number }) : {}
    if (!rawSources) {
      return { sources: [...DEFAULT_RSS_SOURCES], version: 1, updatedAt: 0 }
    }
    const parsedList = JSON.parse(rawSources)
    if (!Array.isArray(parsedList)) {
      return { sources: [...DEFAULT_RSS_SOURCES], version: 1, updatedAt: 0 }
    }
    const valid: RssSource[] = []
    for (const item of parsedList) {
      const checked = RssSourceSchema.safeParse(item)
      if (checked.success) valid.push(checked.data)
    }
    return {
      sources: valid,
      version: typeof meta.version === 'number' && meta.version > 0 ? meta.version : 1,
      updatedAt: typeof meta.updatedAt === 'number' && meta.updatedAt >= 0 ? meta.updatedAt : 0,
    }
  } catch {
    return { sources: [...DEFAULT_RSS_SOURCES], version: 1, updatedAt: 0 }
  }
}

export function saveLocalRssEnvelope(envelope: RssSourcesEnvelope): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEYS.rssSources, JSON.stringify(envelope.sources))
    storage.setItem(
      STORAGE_KEYS.rssVersion,
      JSON.stringify({ version: envelope.version, updatedAt: envelope.updatedAt })
    )
  } catch {
    // Ignore quota errors gracefully.
  }
}

export function loadLocalStatsMap(): Record<string, DailyStats> {
  const storage = getLocalStorage()
  if (!storage) return {}
  try {
    const raw = storage.getItem(STORAGE_KEYS.stats)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const result: Record<string, DailyStats> = {}
    for (const [key, value] of Object.entries(parsed)) {
      const checked = DailyStatsSchema.safeParse(value)
      if (checked.success) {
        result[key] = checked.data
      }
    }
    return result
  } catch {
    return {}
  }
}

export function saveLocalStatsMap(statsMap: Record<string, DailyStats>): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    // Keep last 30 days locally to stay tidy.
    const keys = Object.keys(statsMap).sort().slice(-30)
    const trimmed: Record<string, DailyStats> = {}
    for (const key of keys) {
      trimmed[key] = statsMap[key]
    }
    storage.setItem(STORAGE_KEYS.stats, JSON.stringify(trimmed))
  } catch {
    // Ignore quota errors gracefully.
  }
}

export function getOrCreateTodayStats(
  statsMap: Record<string, DailyStats>,
  dateKey = formatLocalDateKey()
): DailyStats {
  return (
    statsMap[dateKey] ?? {
      date: dateKey,
      readingSeconds: 0,
      rotationCount: 0,
      updatedAt: 0,
    }
  )
}

export function loadLastSyncTime(): number | null {
  const storage = getLocalStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(STORAGE_KEYS.lastSync)
    if (!raw) return null
    const num = Number(raw)
    return Number.isFinite(num) && num > 0 ? num : null
  } catch {
    return null
  }
}

export function saveLastSyncTime(timestamp: number): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEYS.lastSync, String(timestamp))
  } catch {
    // Ignore.
  }
}

export function loadLastSyncUid(): string | null {
  const storage = getLocalStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(STORAGE_KEYS.lastSyncUid)?.trim()
    return raw || null
  } catch {
    return null
  }
}

export function saveLastSyncUid(uid: string | null): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    if (uid) {
      storage.setItem(STORAGE_KEYS.lastSyncUid, uid)
    } else {
      storage.removeItem(STORAGE_KEYS.lastSyncUid)
    }
  } catch {
    // Ignore.
  }
}

export function loadLocalOnlyPrefs(): LocalOnlyPrefs {
  const storage = getLocalStorage()
  if (!storage) return { ...DEFAULT_LOCAL_PREFS }
  try {
    const raw = storage.getItem(STORAGE_KEYS.localPrefs)
    if (!raw) return { ...DEFAULT_LOCAL_PREFS }
    const parsed = JSON.parse(raw) as Partial<LocalOnlyPrefs>
    const goal =
      typeof parsed.dailyGoal === 'number' && Number.isFinite(parsed.dailyGoal)
        ? Math.min(200, Math.max(5, Math.round(parsed.dailyGoal)))
        : DEFAULT_LOCAL_PREFS.dailyGoal
    return {
      dailyGoal: goal,
      reminderEnabled: Boolean(parsed.reminderEnabled),
    }
  } catch {
    return { ...DEFAULT_LOCAL_PREFS }
  }
}

export function saveLocalOnlyPrefs(prefs: LocalOnlyPrefs): void {
  const storage = getLocalStorage()
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEYS.localPrefs, JSON.stringify(prefs))
  } catch {
    // Ignore.
  }
}
