/**
 * Local-only preferences & non-anxiety Feel Check storage for Desktop Neck Lab v2.
 * Kept strictly in browser localStorage (no health scores, no leaderboards).
 */

import type { ExerciseId } from '@/data/authority-exercises'
import {
  clampNumber,
  sanitizeBlock3Exercise,
  type DisplayPreset,
  type ReadingMode,
} from '@/lib/routine-engine'

export const LAB_STORAGE_KEYS = {
  prefs: 'shn_google_lab_prefs_v3',
  feelChecks: 'shn_google_lab_feel_checks_v2',
  langExplicit: 'shn_google_lang_explicit_v2',
} as const

export interface LabPrefs {
  readingMode: ReadingMode
  classicTiltDeg: number
  displayPreset: DisplayPreset | null
  soundEnabled: boolean
  voiceEnabled: boolean
  safetyNoticeDismissed: boolean
  block3Exercise: ExerciseId
  breakIntervalMinutes: 25 | 30
}

export const DEFAULT_LAB_PREFS: LabPrefs = {
  readingMode: 'classic_tilt',
  classicTiltDeg: 45,
  displayPreset: null,
  soundEnabled: true,
  voiceEnabled: true,
  safetyNoticeDismissed: false,
  block3Exercise: 'lateral_flexion',
  breakIntervalMinutes: 30,
}

export type FeelRating = 'relieved' | 'neutral' | 'tight'

export interface FeelCheckEntry {
  timestamp: number
  mode: ReadingMode
  tiltDeg: number
  rating: FeelRating
}

export interface FeelCheckSummary {
  total: number
  scientific: { total: number; relieved: number; neutral: number; tight: number }
  classicTilt: { total: number; relieved: number; neutral: number; tight: number }
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadLabPrefs(): LabPrefs {
  const storage = getStorage()
  if (!storage) return { ...DEFAULT_LAB_PREFS }
  try {
    const raw = storage.getItem(LAB_STORAGE_KEYS.prefs)
    if (!raw) return { ...DEFAULT_LAB_PREFS }
    const parsed = JSON.parse(raw) as Partial<LabPrefs>
    const readingMode: ReadingMode =
      parsed.readingMode === 'scientific' ? 'scientific' : 'classic_tilt'
    const displayPreset: DisplayPreset | null =
      parsed.displayPreset === 'laptop' ||
      parsed.displayPreset === 'desktop' ||
      parsed.displayPreset === 'ultrawide'
        ? parsed.displayPreset
        : null
    return {
      readingMode,
      classicTiltDeg: clampNumber(
        typeof parsed.classicTiltDeg === 'number'
          ? Math.round(parsed.classicTiltDeg)
          : DEFAULT_LAB_PREFS.classicTiltDeg,
        10,
        45
      ),
      displayPreset,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_LAB_PREFS.soundEnabled,
      voiceEnabled:
        typeof parsed.voiceEnabled === 'boolean'
          ? parsed.voiceEnabled
          : DEFAULT_LAB_PREFS.voiceEnabled,
      safetyNoticeDismissed: Boolean(parsed.safetyNoticeDismissed),
      block3Exercise: parsed.block3Exercise
        ? sanitizeBlock3Exercise(parsed.block3Exercise)
        : DEFAULT_LAB_PREFS.block3Exercise,
      breakIntervalMinutes: parsed.breakIntervalMinutes === 25 ? 25 : 30,
    }
  } catch {
    return { ...DEFAULT_LAB_PREFS }
  }
}

export function saveLabPrefs(prefs: LabPrefs): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(LAB_STORAGE_KEYS.prefs, JSON.stringify(prefs))
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function loadFeelChecks(): FeelCheckEntry[] {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(LAB_STORAGE_KEYS.feelChecks)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is FeelCheckEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.timestamp === 'number' &&
        (item.mode === 'scientific' || item.mode === 'classic_tilt') &&
        typeof item.tiltDeg === 'number' &&
        (item.rating === 'relieved' || item.rating === 'neutral' || item.rating === 'tight')
    )
  } catch {
    return []
  }
}

export function appendFeelCheck(
  entry: Omit<FeelCheckEntry, 'timestamp'> & { timestamp?: number }
): FeelCheckEntry[] {
  const current = loadFeelChecks()
  const stamped: FeelCheckEntry = {
    timestamp: entry.timestamp ?? Date.now(),
    mode: entry.mode,
    tiltDeg: entry.tiltDeg,
    rating: entry.rating,
  }
  const next = [...current, stamped].slice(-40)
  const storage = getStorage()
  if (storage) {
    try {
      storage.setItem(LAB_STORAGE_KEYS.feelChecks, JSON.stringify(next))
    } catch {
      // Ignore quota errors.
    }
  }
  return next
}

export function summarizeFeelChecks(entries: FeelCheckEntry[]): FeelCheckSummary {
  const summary: FeelCheckSummary = {
    total: entries.length,
    scientific: { total: 0, relieved: 0, neutral: 0, tight: 0 },
    classicTilt: { total: 0, relieved: 0, neutral: 0, tight: 0 },
  }

  for (const item of entries) {
    const bucket = item.mode === 'classic_tilt' ? summary.classicTilt : summary.scientific
    bucket.total += 1
    bucket[item.rating] += 1
  }

  return summary
}

export function hasExplicitLanguageChoice(): boolean {
  const storage = getStorage()
  if (!storage) return false
  try {
    return storage.getItem(LAB_STORAGE_KEYS.langExplicit) === '1'
  } catch {
    return false
  }
}

export function markExplicitLanguageChoice(): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(LAB_STORAGE_KEYS.langExplicit, '1')
  } catch {
    // Ignore.
  }
}
