import { doc, getDoc, setDoc, writeBatch, type Firestore } from 'firebase/firestore'
import {
  AppSettingsSchema,
  DailyStatsSchema,
  MAX_RSS_SOURCES,
  RssSourceSchema,
  type AppSettings,
  type DailyStats,
  type RssSource,
} from '@/types/settings'
import type { RssSourcesEnvelope } from '@/lib/storage'

export interface CloudSnapshot {
  settings: AppSettings | null
  rss: RssSourcesEnvelope | null
  todayStats: DailyStats | null
  statsByDate: Record<string, DailyStats>
}

export interface PendingCloudChanges {
  settings?: AppSettings
  rss?: RssSourcesEnvelope
  dailyStats?: DailyStats
}

function settingsDocRef(db: Firestore, uid: string) {
  return doc(db, 'users', uid, 'settings', 'profile')
}

function rssDocRef(db: Firestore, uid: string) {
  return doc(db, 'users', uid, 'rss_sources', 'list')
}

function dailyStatsDocRef(db: Firestore, uid: string, dateKey: string) {
  return doc(db, 'users', uid, 'daily_stats', dateKey)
}

export function shouldAdoptRemote(localUpdatedAt: number, remoteUpdatedAt: number): boolean {
  if (remoteUpdatedAt <= 0) return false
  if (localUpdatedAt <= 0) return true
  return remoteUpdatedAt > localUpdatedAt
}

export function shouldPushLocal(
  localUpdatedAt: number,
  remoteUpdatedAt: number | null
): boolean {
  if (remoteUpdatedAt === null) return true
  return localUpdatedAt > remoteUpdatedAt
}

export async function pullCloudSnapshot(
  db: Firestore,
  uid: string,
  todayDateKey: string,
  recentDateKeys: string[] = [todayDateKey]
): Promise<CloudSnapshot> {
  const uniqueDates = Array.from(new Set([...recentDateKeys, todayDateKey])).filter((d) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d)
  )

  // On-demand getDoc reads only (no persistent onSnapshot listeners, no list queries)
  // to stay strictly compatible with firestore.rules and protect Starter Tier shared quota.
  const [settingsSnap, rssSnap, ...statsSnaps] = await Promise.all([
    getDoc(settingsDocRef(db, uid)),
    getDoc(rssDocRef(db, uid)),
    ...uniqueDates.map((dateKey) => getDoc(dailyStatsDocRef(db, uid, dateKey))),
  ])

  let settings: AppSettings | null = null
  if (settingsSnap.exists()) {
    const checked = AppSettingsSchema.safeParse(settingsSnap.data())
    if (checked.success) settings = checked.data
  }

  let rss: RssSourcesEnvelope | null = null
  if (rssSnap.exists()) {
    const raw = rssSnap.data() as { sources?: unknown; version?: unknown; updatedAt?: unknown }
    const sources: RssSource[] = []
    if (Array.isArray(raw.sources)) {
      for (const entry of raw.sources.slice(0, MAX_RSS_SOURCES)) {
        const checked = RssSourceSchema.safeParse(entry)
        if (checked.success) sources.push(checked.data)
      }
    }
    rss = {
      sources,
      version: typeof raw.version === 'number' && raw.version > 0 ? raw.version : 1,
      updatedAt: typeof raw.updatedAt === 'number' && raw.updatedAt >= 0 ? raw.updatedAt : 0,
    }
  }

  const statsByDate: Record<string, DailyStats> = {}
  for (let i = 0; i < uniqueDates.length; i += 1) {
    const snap = statsSnaps[i]
    if (!snap || !snap.exists()) continue
    const checked = DailyStatsSchema.safeParse(snap.data())
    if (checked.success) {
      statsByDate[checked.data.date] = checked.data
    }
  }

  const todayStats = statsByDate[todayDateKey] ?? null

  return { settings, rss, todayStats, statsByDate }
}

/**
 * Commit multiple pending document updates in a single Firestore writeBatch so
 * debounced changes to settings, RSS sources, and daily stats never overwrite
 * or cancel one another.
 */
export async function commitCloudChanges(
  db: Firestore,
  uid: string,
  changes: PendingCloudChanges
): Promise<void> {
  const hasAny = Boolean(changes.settings || changes.rss || changes.dailyStats)
  if (!hasAny) return

  const batch = writeBatch(db)

  if (changes.settings) {
    batch.set(settingsDocRef(db, uid), changes.settings, { merge: true })
  }

  if (changes.rss) {
    batch.set(
      rssDocRef(db, uid),
      {
        sources: changes.rss.sources.slice(0, MAX_RSS_SOURCES),
        version: changes.rss.version,
        updatedAt: changes.rss.updatedAt,
      },
      { merge: true }
    )
  }

  if (changes.dailyStats) {
    batch.set(dailyStatsDocRef(db, uid, changes.dailyStats.date), changes.dailyStats, {
      merge: true,
    })
  }

  await batch.commit()
}

export async function pushSettingsToCloud(
  db: Firestore,
  uid: string,
  settings: AppSettings
): Promise<void> {
  await setDoc(settingsDocRef(db, uid), settings, { merge: true })
}

export async function pushRssSourcesToCloud(
  db: Firestore,
  uid: string,
  envelope: RssSourcesEnvelope
): Promise<void> {
  await setDoc(
    rssDocRef(db, uid),
    {
      sources: envelope.sources.slice(0, MAX_RSS_SOURCES),
      version: envelope.version,
      updatedAt: envelope.updatedAt,
    },
    { merge: true }
  )
}

export async function pushDailyStatsToCloud(
  db: Firestore,
  uid: string,
  stats: DailyStats
): Promise<void> {
  await setDoc(dailyStatsDocRef(db, uid, stats.date), stats, { merge: true })
}
