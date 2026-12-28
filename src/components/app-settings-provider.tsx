'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useTheme } from 'next-themes'
import {
  DEFAULT_RSS_SOURCES,
  DEFAULT_SETTINGS,
  MAX_RSS_SOURCES,
  type AppSettings,
  type DailyStats,
  type RssSource,
} from '@/types/settings'
import {
  DEFAULT_LOCAL_PREFS,
  getOrCreateTodayStats,
  loadLastSyncTime,
  loadLastSyncUid,
  loadLocalOnlyPrefs,
  loadLocalRssEnvelope,
  loadLocalSettings,
  loadLocalStatsMap,
  saveLastSyncTime,
  saveLastSyncUid,
  saveLocalOnlyPrefs,
  saveLocalRssEnvelope,
  saveLocalSettings,
  saveLocalStatsMap,
  type RssSourcesEnvelope,
} from '@/lib/storage'
import {
  commitCloudChanges,
  pullCloudSnapshot,
  shouldAdoptRemote,
  shouldPushLocal,
  type PendingCloudChanges,
} from '@/lib/cloud-sync'
import { clamp, formatLocalDateKey, getRecentDateKeys } from '@/lib/utils'
import { useAuth } from '@/components/auth-provider'
import { I18nProvider } from '@/lib/i18n'
import { hasExplicitLanguageChoice } from '@/lib/lab-storage'
import { dedupeRssSources } from '@/lib/opml'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const CLOUD_DEBOUNCE_MS = 2_000
const READING_TICK_SECONDS = 15
const READING_SYNC_THRESHOLD_SECONDS = 60

type SyncKind = 'settings' | 'rss' | 'stats'

function subscribeReducedMotion(callback: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mq = window.matchMedia(REDUCED_MOTION_QUERY)
  mq.addEventListener('change', callback)
  return () => mq.removeEventListener('change', callback)
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(REDUCED_MOTION_QUERY).matches
}

interface AppSettingsContextValue {
  hydrated: boolean
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  rssSources: RssSource[]
  setRssSources: (next: RssSource[]) => void
  resetRssSources: () => void
  statsMap: Record<string, DailyStats>
  todayStats: DailyStats
  // Local-only wellness preferences (kept out of Firestore schema whitelist)
  dailyGoal: number
  setDailyGoal: (goal: number) => void
  reminderEnabled: boolean
  setReminderEnabled: (enabled: boolean) => void
  // Rotation controls
  angle: number
  isPaused: boolean
  prefersReducedMotion: boolean
  effectiveRotationActive: boolean
  togglePause: () => void
  resetAngle: () => void
  // Cloud sync
  isSyncing: boolean
  syncError: string | null
  lastSyncedAt: number | null
  syncNow: () => Promise<void>
}

const AppSettingsContext = createContext<AppSettingsContextValue | null>(null)

export function AppSettingsProvider({ children }: { children: ReactNode }) {
  const { user, services } = useAuth()
  const { setTheme } = useTheme()

  const [storageReady, setStorageReady] = useState(false)
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [rssEnvelope, setRssEnvelope] = useState<RssSourcesEnvelope>({
    sources: DEFAULT_RSS_SOURCES,
    version: 1,
    updatedAt: 0,
  })
  const [statsMap, setStatsMap] = useState<Record<string, DailyStats>>({})
  const [dailyGoal, setDailyGoalState] = useState<number>(DEFAULT_LOCAL_PREFS.dailyGoal)
  const [reminderEnabled, setReminderEnabledState] = useState<boolean>(
    DEFAULT_LOCAL_PREFS.reminderEnabled
  )
  const [angle, setAngle] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)

  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  )

  const swingDirectionRef = useRef<1 | -1>(1)
  const tiltStepRef = useRef<number>(0)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingKindsRef = useRef<Set<SyncKind>>(new Set())
  const unsyncedReadingSecondsRef = useRef<number>(0)
  const settingsRef = useRef(settings)
  const rssRef = useRef(rssEnvelope)
  const statsRef = useRef(statsMap)

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  useEffect(() => {
    rssRef.current = rssEnvelope
  }, [rssEnvelope])

  useEffect(() => {
    statsRef.current = statsMap
  }, [statsMap])

  // Hydrate persisted state asynchronously from localStorage after mount.
  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      const loadedSettings = loadLocalSettings()
      if (
        loadedSettings.updatedAt === 0 &&
        !hasExplicitLanguageChoice() &&
        typeof navigator !== 'undefined' &&
        navigator.language
      ) {
        loadedSettings.language = navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
      }
      const loadedRss = loadLocalRssEnvelope()
      const loadedStats = loadLocalStatsMap()
      const loadedPrefs = loadLocalOnlyPrefs()
      settingsRef.current = loadedSettings
      rssRef.current = loadedRss
      statsRef.current = loadedStats
      setSettings(loadedSettings)
      setRssEnvelope(loadedRss)
      setStatsMap(loadedStats)
      setDailyGoalState(loadedPrefs.dailyGoal)
      setReminderEnabledState(loadedPrefs.reminderEnabled)
      setLastSyncedAt(loadLastSyncTime())
      setStorageReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Apply fontSize, layoutMode, language, and theme attributes to <html>.
  useEffect(() => {
    if (!storageReady || typeof document === 'undefined') return
    document.documentElement.dataset.fontSize = settings.fontSize
    document.documentElement.dataset.layoutMode = settings.layoutMode
    document.documentElement.lang = settings.language === 'zh' ? 'zh-CN' : 'en'
    setTheme(settings.theme)
  }, [
    storageReady,
    settings.fontSize,
    settings.layoutMode,
    settings.language,
    settings.theme,
    setTheme,
  ])

  const flushPendingCloudWrites = useCallback(async () => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
    if (!user || !services) return
    if (pendingKindsRef.current.size === 0) return

    const kindsToFlush = Array.from(pendingKindsRef.current)
    pendingKindsRef.current.clear()

    const changes: PendingCloudChanges = {}
    if (kindsToFlush.includes('settings')) {
      changes.settings = settingsRef.current
    }
    if (kindsToFlush.includes('rss')) {
      changes.rss = rssRef.current
    }
    if (kindsToFlush.includes('stats')) {
      const todayKey = formatLocalDateKey()
      changes.dailyStats = getOrCreateTodayStats(statsRef.current, todayKey)
    }

    try {
      await commitCloudChanges(services.db, user.uid, changes)
      if (kindsToFlush.includes('stats')) {
        unsyncedReadingSecondsRef.current = 0
      }
      const now = Date.now()
      saveLastSyncTime(now)
      saveLastSyncUid(user.uid)
      setLastSyncedAt(now)
      setSyncError(null)
    } catch (error: unknown) {
      // Retain unsent dirty markers so the next flush retries them safely.
      for (const kind of kindsToFlush) {
        pendingKindsRef.current.add(kind)
      }
      setSyncError(
        error instanceof Error ? error.message : '云端同步暂不可用，数据已保存在本地'
      )
    }
  }, [user, services])

  const scheduleCloudWrite = useCallback(
    (kind: SyncKind) => {
      if (!user || !services) return
      pendingKindsRef.current.add(kind)
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current)
      }
      syncTimerRef.current = setTimeout(() => {
        void flushPendingCloudWrites()
      }, CLOUD_DEBOUNCE_MS)
    },
    [user, services, flushPendingCloudWrites]
  )

  // Flush any buffered cloud writes before the tab hides or unloads (bfcache-friendly).
  useEffect(() => {
    if (!user || !services) return

    const flushIfNeeded = () => {
      if (unsyncedReadingSecondsRef.current >= READING_TICK_SECONDS) {
        pendingKindsRef.current.add('stats')
      }
      if (pendingKindsRef.current.size > 0) {
        void flushPendingCloudWrites()
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfNeeded()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', flushIfNeeded)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', flushIfNeeded)
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current)
        syncTimerRef.current = null
      }
    }
  }, [user, services, flushPendingCloudWrites])

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      const prev = settingsRef.current
      const next: AppSettings = {
        ...prev,
        ...patch,
        rotationInterval: clamp(patch.rotationInterval ?? prev.rotationInterval, 15, 300),
        maxAngle: clamp(patch.maxAngle ?? prev.maxAngle, 0.5, 5),
        version: prev.version + 1,
        updatedAt: Date.now(),
      }
      settingsRef.current = next
      saveLocalSettings(next)
      setSettings(next)
      if (patch.rotationEnabled === false) {
        setAngle(0)
        setIsPaused(false)
      }
      scheduleCloudWrite('settings')
    },
    [scheduleCloudWrite]
  )

  const setRssSources = useCallback(
    (nextList: RssSource[]) => {
      const cleaned = dedupeRssSources(nextList).slice(0, MAX_RSS_SOURCES)
      const prev = rssRef.current
      const next: RssSourcesEnvelope = {
        sources: cleaned,
        version: prev.version + 1,
        updatedAt: Date.now(),
      }
      rssRef.current = next
      saveLocalRssEnvelope(next)
      setRssEnvelope(next)
      scheduleCloudWrite('rss')
    },
    [scheduleCloudWrite]
  )

  const resetRssSources = useCallback(() => {
    setRssSources(DEFAULT_RSS_SOURCES.map((item) => ({ ...item })))
  }, [setRssSources])

  const setDailyGoal = useCallback((goal: number) => {
    const safeGoal = Math.min(200, Math.max(5, Math.round(goal)))
    setDailyGoalState(safeGoal)
    const current = loadLocalOnlyPrefs()
    saveLocalOnlyPrefs({ ...current, dailyGoal: safeGoal })
  }, [])

  const setReminderEnabled = useCallback((enabled: boolean) => {
    setReminderEnabledState(enabled)
    const current = loadLocalOnlyPrefs()
    saveLocalOnlyPrefs({ ...current, reminderEnabled: enabled })
  }, [])

  const incrementTodayStats = useCallback(
    (deltaSeconds: number, deltaRotations: number) => {
      const todayKey = formatLocalDateKey()
      const prev = statsRef.current
      const current = getOrCreateTodayStats(prev, todayKey)
      const updated: DailyStats = {
        date: todayKey,
        readingSeconds: current.readingSeconds + deltaSeconds,
        rotationCount: current.rotationCount + deltaRotations,
        updatedAt: Date.now(),
      }
      const next = { ...prev, [todayKey]: updated }
      statsRef.current = next
      saveLocalStatsMap(next)
      setStatsMap(next)

      if (deltaSeconds > 0) {
        unsyncedReadingSecondsRef.current += deltaSeconds
      }

      if (
        deltaRotations > 0 ||
        unsyncedReadingSecondsRef.current >= READING_SYNC_THRESHOLD_SECONDS
      ) {
        scheduleCloudWrite('stats')
      }
    },
    [scheduleCloudWrite]
  )

  const syncNow = useCallback(async () => {
    if (!user || !services) return
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
    pendingKindsRef.current.clear()

    setIsSyncing(true)
    setSyncError(null)
    const todayKey = formatLocalDateKey()
    const recentKeys = getRecentDateKeys(7)
    const previousUid = loadLastSyncUid()
    const switchedAccount = Boolean(previousUid && previousUid !== user.uid)

    try {
      const snapshot = await pullCloudSnapshot(services.db, user.uid, todayKey, recentKeys)
      const batchChanges: PendingCloudChanges = {}

      // 1. Settings reconciliation (never overwrite Account B with Account A's local data;
      // skip redundant cloud write when local and remote timestamps already match).
      if (
        snapshot.settings &&
        (switchedAccount ||
          shouldAdoptRemote(settingsRef.current.updatedAt, snapshot.settings.updatedAt))
      ) {
        settingsRef.current = snapshot.settings
        saveLocalSettings(snapshot.settings)
        setSettings(snapshot.settings)
      } else if (switchedAccount) {
        const cleanDefaults = { ...DEFAULT_SETTINGS }
        settingsRef.current = cleanDefaults
        saveLocalSettings(cleanDefaults)
        setSettings(cleanDefaults)
      } else if (
        shouldPushLocal(settingsRef.current.updatedAt, snapshot.settings?.updatedAt ?? null)
      ) {
        const payload =
          settingsRef.current.updatedAt > 0
            ? settingsRef.current
            : { ...settingsRef.current, updatedAt: Date.now() }
        settingsRef.current = payload
        saveLocalSettings(payload)
        setSettings(payload)
        batchChanges.settings = payload
      }

      // 2. RSS sources reconciliation
      if (
        snapshot.rss &&
        (switchedAccount || shouldAdoptRemote(rssRef.current.updatedAt, snapshot.rss.updatedAt))
      ) {
        rssRef.current = snapshot.rss
        saveLocalRssEnvelope(snapshot.rss)
        setRssEnvelope(snapshot.rss)
      } else if (switchedAccount) {
        const cleanRss: RssSourcesEnvelope = {
          sources: DEFAULT_RSS_SOURCES.map((s) => ({ ...s })),
          version: 1,
          updatedAt: 0,
        }
        rssRef.current = cleanRss
        saveLocalRssEnvelope(cleanRss)
        setRssEnvelope(cleanRss)
      } else if (shouldPushLocal(rssRef.current.updatedAt, snapshot.rss?.updatedAt ?? null)) {
        const payload =
          rssRef.current.updatedAt > 0
            ? rssRef.current
            : { ...rssRef.current, updatedAt: Date.now() }
        rssRef.current = payload
        saveLocalRssEnvelope(payload)
        setRssEnvelope(payload)
        batchChanges.rss = payload
      }

      // 3. Last 7 days daily stats reconciliation (cross-device 7d chart sync)
      const nextStatsMap: Record<string, DailyStats> = switchedAccount ? {} : { ...statsRef.current }
      for (const [dateKey, remoteDay] of Object.entries(snapshot.statsByDate)) {
        const localDay = nextStatsMap[dateKey]
        if (!localDay || switchedAccount) {
          nextStatsMap[dateKey] = remoteDay
        } else {
          nextStatsMap[dateKey] = {
            date: dateKey,
            readingSeconds: Math.max(localDay.readingSeconds, remoteDay.readingSeconds),
            rotationCount: Math.max(localDay.rotationCount, remoteDay.rotationCount),
            updatedAt: Math.max(localDay.updatedAt, remoteDay.updatedAt),
          }
        }
      }

      statsRef.current = nextStatsMap
      saveLocalStatsMap(nextStatsMap)
      setStatsMap(nextStatsMap)

      const mergedToday = getOrCreateTodayStats(nextStatsMap, todayKey)
      const remoteToday = snapshot.todayStats
      const todayHasActivity = mergedToday.readingSeconds > 0 || mergedToday.rotationCount > 0
      const todayAheadOfRemote =
        !remoteToday ||
        mergedToday.readingSeconds > remoteToday.readingSeconds ||
        mergedToday.rotationCount > remoteToday.rotationCount

      if (todayHasActivity && todayAheadOfRemote) {
        batchChanges.dailyStats = {
          ...mergedToday,
          updatedAt: Math.max(mergedToday.updatedAt, Date.now()),
        }
      }

      await commitCloudChanges(services.db, user.uid, batchChanges)
      unsyncedReadingSecondsRef.current = 0

      const now = Date.now()
      saveLastSyncTime(now)
      saveLastSyncUid(user.uid)
      setLastSyncedAt(now)
    } catch (error: unknown) {
      setSyncError(error instanceof Error ? error.message : '云同步失败，本地数据已完整保留')
    } finally {
      setIsSyncing(false)
    }
  }, [user, services])

  // Auto pull once when a user signs in.
  const syncedUidRef = useRef<string | null>(null)
  useEffect(() => {
    if (!storageReady || !user || !services) {
      syncedUidRef.current = null
      return
    }
    if (syncedUidRef.current === user.uid) return
    syncedUidRef.current = user.uid
    void syncNow()
  }, [storageReady, user, services, syncNow])

  // Reading timer (only while tab is visible).
  useEffect(() => {
    if (!storageReady) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        incrementTodayStats(READING_TICK_SECONDS, 0)
      }
    }, READING_TICK_SECONDS * 1000)
    return () => clearInterval(timer)
  }, [storageReady, incrementTodayStats])

  // v2 Desktop Neck Lab owns stage movement on `/`; disable legacy v1 whole-page 2° tilt timer.
  const isReadingPage = false
  const effectiveRotationActive =
    storageReady &&
    isReadingPage &&
    settings.rotationEnabled &&
    !isPaused &&
    (!prefersReducedMotion || settings.overrideReducedMotion)

  // Gentle reading-container rotation engine (runs only on the reading page).
  useEffect(() => {
    if (!effectiveRotationActive) {
      return
    }

    const intervalMs = clamp(settings.rotationInterval, 15, 300) * 1000
    const maxDeg = clamp(settings.maxAngle, 0.5, 5)

    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return

      let nextAngle = 0
      if (settings.rotationMode === 'swing') {
        swingDirectionRef.current = swingDirectionRef.current === 1 ? -1 : 1
        nextAngle = Number((swingDirectionRef.current * maxDeg).toFixed(2))
      } else {
        const pattern = [maxDeg, 0, -maxDeg, 0]
        nextAngle = Number((pattern[tiltStepRef.current % pattern.length] ?? 0).toFixed(2))
        tiltStepRef.current += 1
      }

      setAngle(nextAngle)
      incrementTodayStats(0, 1)
    }, intervalMs)

    return () => clearInterval(timer)
  }, [
    effectiveRotationActive,
    settings.rotationInterval,
    settings.maxAngle,
    settings.rotationMode,
    incrementTodayStats,
  ])

  const togglePause = useCallback(() => {
    if (!settingsRef.current.rotationEnabled) {
      updateSettings({ rotationEnabled: true })
      setIsPaused(false)
      return
    }
    setIsPaused((prev) => !prev)
  }, [updateSettings])

  const resetAngle = useCallback(() => {
    setAngle(0)
  }, [])

  const todayStats = useMemo(() => getOrCreateTodayStats(statsMap), [statsMap])

  const exposedAngle = effectiveRotationActive
    ? angle
    : isReadingPage &&
        settings.rotationEnabled &&
        isPaused &&
        (!prefersReducedMotion || settings.overrideReducedMotion)
      ? angle
      : 0

  const value = useMemo<AppSettingsContextValue>(
    () => ({
      hydrated: storageReady,
      settings,
      updateSettings,
      rssSources: rssEnvelope.sources,
      setRssSources,
      resetRssSources,
      statsMap,
      todayStats,
      dailyGoal,
      setDailyGoal,
      reminderEnabled,
      setReminderEnabled,
      angle: exposedAngle,
      isPaused,
      prefersReducedMotion,
      effectiveRotationActive,
      togglePause,
      resetAngle,
      isSyncing,
      syncError,
      lastSyncedAt,
      syncNow,
    }),
    [
      storageReady,
      settings,
      updateSettings,
      rssEnvelope.sources,
      setRssSources,
      resetRssSources,
      statsMap,
      todayStats,
      dailyGoal,
      setDailyGoal,
      reminderEnabled,
      setReminderEnabled,
      exposedAngle,
      isPaused,
      prefersReducedMotion,
      effectiveRotationActive,
      togglePause,
      resetAngle,
      isSyncing,
      syncError,
      lastSyncedAt,
      syncNow,
    ]
  )

  return (
    <AppSettingsContext.Provider value={value}>
      <I18nProvider language={settings.language}>{children}</I18nProvider>
    </AppSettingsContext.Provider>
  )
}

export function useAppSettings(): AppSettingsContextValue {
  const ctx = useContext(AppSettingsContext)
  if (!ctx) {
    throw new Error('useAppSettings must be used inside AppSettingsProvider')
  }
  return ctx
}
