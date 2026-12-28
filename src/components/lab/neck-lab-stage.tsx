'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useTheme } from 'next-themes'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Eye,
  Info,
  Laptop,
  Monitor,
  MonitorSmartphone,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Repeat2,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react'
import {
  DISCLAIMER,
  EXERCISE_BY_ID,
  REPLACEABLE_BLOCK3_EXERCISES,
  getSourcesByIds,
  type ExerciseId,
} from '@/data/authority-exercises'
import {
  ROUTINE_BLOCKS,
  TOTAL_ROUTINE_SECONDS,
  computeSafeCardGeometry,
  evaluateRoutineFrame,
  getBlockStartSec,
  recommendDisplayPreset,
  type DisplayPreset,
  type RoutinePhaseId,
} from '@/lib/routine-engine'
import {
  DEFAULT_LAB_PREFS,
  appendFeelCheck,
  loadFeelChecks,
  loadLabPrefs,
  saveLabPrefs,
  summarizeFeelChecks,
  type FeelCheckEntry,
  type FeelRating,
  type LabPrefs,
} from '@/lib/lab-storage'
import {
  isDocumentPipSupported,
  openPipCompanion,
  type PipCompanionHandle,
} from '@/lib/pip-companion'
import { soundCues } from '@/lib/sound-cues'
import { useAppSettings } from '@/components/app-settings-provider'
import { useI18n } from '@/lib/i18n'
import { PostureFigureSvg } from '@/components/lab/posture-figure-svg'
import { SourceCitationDialog } from '@/components/lab/source-citation-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import type { BriefApiResponse, BriefItem, BriefLanguage } from '@/types/news'

interface NeckLabStageProps {
  initialZhBrief: BriefApiResponse | null
  initialEnBrief: BriefApiResponse | null
}

type SessionStatus = 'idle' | 'running' | 'paused' | 'complete'

const FALLBACK_ITEMS: Record<BriefLanguage, BriefItem[]> = {
  zh: [
    {
      id: 'fallback-zh-1',
      title: '给脖子放个 3 分钟的小假：慢转头、停稳读、再远眺',
      description: '当前处于离线简报模式，你依然可以完整跟练全部循证动作。',
      source: 'Desktop Neck Lab',
    },
    {
      id: 'fallback-zh-2',
      title: '研究表明每 20–30 分钟一次 2–3 分钟主动微休息可缓解久坐僵硬',
      description: '保持双肩自然下沉，在完全无痛的范围内活动。',
      source: 'Desktop Neck Lab',
    },
    {
      id: 'fallback-zh-3',
      title: '下巴水平后缩与肩胛后缩是办公族最循证的深层肌激活组合',
      description: '呼气时轻轻保持 5 秒，切勿低头或憋气。',
      source: 'Desktop Neck Lab',
    },
    {
      id: 'fallback-zh-4',
      title: '最好的姿势不是一动不动，而是你的下一个姿势',
      description: '点击刷新可重新尝试加载今日 60s 实时简报。',
      source: 'Desktop Neck Lab',
    },
  ],
  en: [
    {
      id: 'fallback-en-1',
      title: 'Give your neck a calm 3-minute break: turn gently, settle, then look far',
      description: 'Offline fallback cards keep your guided break working smoothly anytime.',
      source: 'Desktop Neck Lab',
    },
    {
      id: 'fallback-en-2',
      title: 'Active 2–3 minute micro-breaks every 20–30 minutes ease desk stiffness',
      description: 'Keep both shoulders relaxed and move only within a pain-free range.',
      source: 'Desktop Neck Lab',
    },
    {
      id: 'fallback-en-3',
      title: 'Chin tucks plus scapular retraction activate deep cervical stabilizers',
      description: 'Glide horizontally on a slow 5-second exhale—never nod down.',
      source: 'Desktop Neck Lab',
    },
    {
      id: 'fallback-en-4',
      title: 'Your next posture is your best posture—gentle variety beats rigidity',
      description: 'Click Refresh below to retry fetching today’s live BBC headlines.',
      source: 'Desktop Neck Lab',
    },
  ],
}

const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'])

function isEditableOrInteractive(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (INTERACTIVE_TAGS.has(target.tagName)) return true
  return (
    target.closest(
      'input, textarea, select, button, a[href], [contenteditable="true"], [role="button"], [role="slider"], [role="switch"], [role="tab"], [role="dialog"], dialog'
    ) !== null
  )
}

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds))
  const m = Math.floor(clamped / 60)
  const s = clamped % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function NeckLabStage({ initialZhBrief, initialEnBrief }: NeckLabStageProps) {
  const { language } = useI18n()
  const { prefersReducedMotion } = useAppSettings()
  const { resolvedTheme } = useTheme()
  const isZh = language === 'zh'
  const isDark = resolvedTheme === 'dark'

  // Brief state per language
  const [briefs, setBriefs] = useState<Record<BriefLanguage, BriefApiResponse | null>>({
    zh: initialZhBrief,
    en: initialEnBrief,
  })
  const [briefLoading, setBriefLoading] = useState(false)
  const [briefNotice, setBriefNotice] = useState<string | null>(null)

  // Local lab preferences & Feel Check history
  const [prefs, setPrefs] = useState<LabPrefs>(DEFAULT_LAB_PREFS)
  const [autoPreset, setAutoPreset] = useState<DisplayPreset>('desktop')
  const [feelChecks, setFeelChecks] = useState<FeelCheckEntry[]>([])
  const [votedThisRound, setVotedThisRound] = useState<FeelRating | null>(null)

  // Routine playback state
  const [status, setStatus] = useState<SessionStatus>('idle')
  const [elapsedSec, setElapsedSec] = useState(0)
  const [citationExerciseId, setCitationExerciseId] = useState<ExerciseId>('neck_rotation')
  const [citationOpen, setCitationOpen] = useState(false)
  const [fullBriefOpen, setFullBriefOpen] = useState(false)

  // Optional Document PiP / micro-break timer companion
  const [pipSupported, setPipSupported] = useState(false)
  const [companionActive, setCompanionActive] = useState(false)
  const [companionSecondsLeft, setCompanionSecondsLeft] = useState(30 * 60)
  const pipHandleRef = useRef<PipCompanionHandle | null>(null)
  const originalTitleRef = useRef<string>('')

  // Stage & card measurement refs for exact zero-clipping bounding-box math
  const stageRef = useRef<HTMLDivElement | null>(null)
  const cardMeasureRef = useRef<HTMLDivElement | null>(null)
  const [stageSize, setStageSize] = useState({ width: 1120, height: 540 })
  const [cardHeight, setCardHeight] = useState(210)
  const lastAudioCueKeyRef = useRef<string>('')

  // Hydrate local lab preferences & detect screen width preset asynchronously after mount
  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      const loaded = loadLabPrefs()
      setPrefs(loaded)
      setFeelChecks(loadFeelChecks())
      setAutoPreset(recommendDisplayPreset(window.innerWidth))
      setPipSupported(isDocumentPipSupported())
      setCompanionSecondsLeft(loaded.breakIntervalMinutes * 60)
      originalTitleRef.current = document.title
    })

    const onResize = () => {
      setAutoPreset(recommendDisplayPreset(window.innerWidth))
    }
    window.addEventListener('resize', onResize, { passive: true })
    return () => {
      cancelled = true
      window.removeEventListener('resize', onResize)
    }
  }, [])

  // Measure fixed stage dimensions via ResizeObserver
  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: Math.round(rect.width), height: Math.round(rect.height) })
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Measure rendered news card height so rotated envelope always stays strictly inside stage
  const isStageCardVisible = status === 'idle' || elapsedSec < 153
  useEffect(() => {
    const el = cardMeasureRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const h = el.offsetHeight
      if (h > 80) {
        setCardHeight(Math.min(320, Math.max(150, Math.round(h))))
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [status, isStageCardVisible])

  const updatePrefs = useCallback((patch: Partial<LabPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch }
      saveLabPrefs(next)
      return next
    })
  }, [])

  // Fetch brief when switching to a language that wasn't preloaded
  const fetchBrief = useCallback(
    async (targetLang: BriefLanguage, refresh = false) => {
      setBriefLoading(true)
      setBriefNotice(null)
      try {
        const res = await fetch(
          `/api/brief?lang=${targetLang}${refresh ? '&refresh=1' : ''}`,
          { cache: 'no-store' }
        )
        if (res.status === 429) {
          setBriefNotice(
            targetLang === 'en'
              ? 'Refreshed too frequently — please wait a moment.'
              : '刷新过于频繁，请稍候片刻再试。'
          )
          return
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`)
        }
        const data = (await res.json()) as BriefApiResponse
        setBriefs((prev) => ({ ...prev, [targetLang]: data }))
      } catch {
        setBriefNotice(
          targetLang === 'en'
            ? 'Live headlines temporarily unreachable — using built-in break prompts.'
            : '实时简报暂时不可用，已切换至内置护颈短句，不影响跟练。'
        )
      } finally {
        setBriefLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    if (briefs[language]) return
    let cancelled = false
    const controller = new AbortController()

    async function loadMissingBrief() {
      try {
        const res = await fetch(`/api/brief?lang=${language}`, {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!res.ok || cancelled) return
        const data = (await res.json()) as BriefApiResponse
        if (!cancelled) {
          setBriefs((prev) => ({ ...prev, [language]: data }))
        }
      } catch {
        // Fallback deck already covers offline/transient error smoothly.
      }
    }

    void loadMissingBrief()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [language, briefs])

  const activeBrief = briefs[language]
  const activeItems = useMemo<BriefItem[]>(() => {
    if (activeBrief && activeBrief.items.length > 0) return activeBrief.items
    return FALLBACK_ITEMS[language]
  }, [activeBrief, language])

  const effectivePreset: DisplayPreset = prefs.displayPreset ?? autoPreset

  const routineConfig = useMemo(
    () => ({
      readingMode: prefs.readingMode,
      classicTiltDeg: prefs.classicTiltDeg,
      displayPreset: effectivePreset,
      block3Exercise: prefs.block3Exercise,
      reducedMotion: prefersReducedMotion,
    }),
    [
      prefs.readingMode,
      prefs.classicTiltDeg,
      effectivePreset,
      prefs.block3Exercise,
      prefersReducedMotion,
    ]
  )

  const frame = useMemo(
    () => evaluateRoutineFrame(elapsedSec, routineConfig),
    [elapsedSec, routineConfig]
  )

  // Animation clock while running
  useEffect(() => {
    if (status !== 'running') return
    let rafId = 0
    let lastTs = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.25, Math.max(0, (now - lastTs) / 1000))
      lastTs = now
      setElapsedSec((prev) => {
        const next = prev + dt
        if (next >= TOTAL_ROUTINE_SECONDS) {
          setStatus('complete')
          return TOTAL_ROUTINE_SECONDS
        }
        return next
      })
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [status])

  // Gentle synthesized Web Audio milestone chimes
  useEffect(() => {
    if (status === 'idle') {
      lastAudioCueKeyRef.current = ''
      return
    }
    if (!prefs.soundEnabled) return
    if (frame.audioCueKey === lastAudioCueKeyRef.current) return
    lastAudioCueKeyRef.current = frame.audioCueKey

    if (frame.audioCueKey === 'complete') {
      soundCues.playRoutineComplete()
    } else if (frame.audioCueKey === 'far_gaze-start') {
      soundCues.playFarGazeStart()
    } else if (frame.audioCueKey === 'far_gaze-mid') {
      soundCues.playFarGazeMidpoint()
    } else if (
      frame.audioCueKey === 'rotation-0-cue' ||
      frame.audioCueKey === 'chin_tuck-intro' ||
      frame.audioCueKey === 'scapular-intro' ||
      frame.audioCueKey.startsWith('block3-') &&
        (frame.audioCueKey.endsWith('-intro') || frame.audioCueKey.endsWith('-0-cue'))
    ) {
      soundCues.playStageCue()
    }
  }, [frame.audioCueKey, status, prefs.soundEnabled])

  const startRoutine = useCallback(
    (startAtSec = 0) => {
      if (prefs.soundEnabled) {
        soundCues.unlock()
        soundCues.playRoutineStart()
      }
      setVotedThisRound(null)
      lastAudioCueKeyRef.current = ''
      setElapsedSec(startAtSec)
      setStatus('running')
      // Reset next companion countdown if active
      if (companionActive) {
        setCompanionSecondsLeft(prefs.breakIntervalMinutes * 60)
      }
    },
    [prefs.soundEnabled, prefs.breakIntervalMinutes, companionActive]
  )

  const togglePlayPause = useCallback(() => {
    if (status === 'idle' || status === 'complete') {
      startRoutine(0)
      return
    }
    if (prefs.soundEnabled) {
      soundCues.unlock()
    }
    setStatus((prev) => (prev === 'running' ? 'paused' : 'running'))
  }, [status, startRoutine, prefs.soundEnabled])

  const resetToNeutral = useCallback(() => {
    setStatus('idle')
    setElapsedSec(0)
    lastAudioCueKeyRef.current = ''
  }, [])

  const jumpToPhase = useCallback(
    (phaseId: Exclude<RoutinePhaseId, 'complete'>) => {
      const targetSec = getBlockStartSec(phaseId)
      if (prefs.soundEnabled) {
        soundCues.unlock()
      }
      setVotedThisRound(null)
      lastAudioCueKeyRef.current = ''
      setElapsedSec(targetSec)
      setStatus('running')
    },
    [prefs.soundEnabled]
  )

  const skipCurrentBlock = useCallback(() => {
    const nextBlock = ROUTINE_BLOCKS.find((b) => b.startSec > elapsedSec + 0.1)
    if (nextBlock) {
      setElapsedSec(nextBlock.startSec)
      if (status === 'idle') setStatus('running')
    } else {
      setElapsedSec(TOTAL_ROUTINE_SECONDS)
      setStatus('complete')
    }
  }, [elapsedSec, status])

  const handleReplaceBlock3 = useCallback(() => {
    const currentIdx = REPLACEABLE_BLOCK3_EXERCISES.indexOf(prefs.block3Exercise)
    const nextExercise =
      REPLACEABLE_BLOCK3_EXERCISES[(currentIdx + 1) % REPLACEABLE_BLOCK3_EXERCISES.length] ??
      'lateral_flexion'
    updatePrefs({ block3Exercise: nextExercise })
    if (frame.phase === 'block3') {
      setElapsedSec(getBlockStartSec('block3'))
    }
  }, [prefs.block3Exercise, updatePrefs, frame.phase])

  // Keyboard accessibility: Esc immediately levels to neutral, Space starts/pauses
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (citationOpen) return
      if (event.key === 'Escape' && status !== 'idle') {
        event.preventDefault()
        resetToNeutral()
        return
      }
      if (event.code === 'Space' && !event.repeat && !event.defaultPrevented) {
        if (event.ctrlKey || event.metaKey || event.altKey) return
        if (isEditableOrInteractive(event.target)) return
        event.preventDefault()
        togglePlayPause()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [citationOpen, status, resetToNeutral, togglePlayPause])

  // Micro-break companion countdown (Document PiP + graceful Tab Title fallback)
  useEffect(() => {
    if (!companionActive) {
      if (originalTitleRef.current) {
        document.title = originalTitleRef.current
      }
      return
    }

    const timer = setInterval(() => {
      setCompanionSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)

    return () => clearInterval(timer)
  }, [companionActive])

  useEffect(() => {
    if (!companionActive) return
    const isDue = companionSecondsLeft === 0
    const isDueSoon = companionSecondsLeft > 0 && companionSecondsLeft <= 30

    if (pipHandleRef.current?.isOpen()) {
      pipHandleRef.current.update({
        remainingSeconds: companionSecondsLeft,
        language,
        isDark,
        isDueSoon,
        isDue,
      })
    } else {
      // Graceful fallback: update tab title gently
      const mins = Math.ceil(companionSecondsLeft / 60)
      const base = isZh ? '摇头新闻' : 'Shaking Head News'
      document.title = isDue
        ? isZh
          ? `[🌿 休息一下] ${base}`
          : `[🌿 Break] ${base}`
        : `[${mins}m] ${base}`
    }
  }, [companionActive, companionSecondsLeft, language, isDark, isZh])

  useEffect(() => {
    return () => {
      pipHandleRef.current?.close()
      pipHandleRef.current = null
    }
  }, [])

  const toggleCompanion = useCallback(async () => {
    if (companionActive) {
      pipHandleRef.current?.close()
      pipHandleRef.current = null
      setCompanionActive(false)
      if (originalTitleRef.current) {
        document.title = originalTitleRef.current
      }
      return
    }

    const freshSeconds = prefs.breakIntervalMinutes * 60
    setCompanionSecondsLeft(freshSeconds)

    if (pipSupported) {
      const handle = await openPipCompanion(
        {
          remainingSeconds: freshSeconds,
          language,
          isDark,
          isDueSoon: false,
          isDue: false,
        },
        {
          onStartBreak: () => {
            startRoutine(0)
          },
          onSnooze5Min: () => {
            setCompanionSecondsLeft((prev) => prev + 5 * 60)
          },
          onClose: () => {
            pipHandleRef.current = null
            setCompanionActive(false)
          },
        }
      )
      if (handle) {
        pipHandleRef.current = handle
        setCompanionActive(true)
        return
      }
    }

    // Fallback mode (Tab Title countdown)
    setCompanionActive(true)
  }, [companionActive, prefs.breakIntervalMinutes, pipSupported, language, isDark, startRoutine])

  // Record 3-second local-only Feel Check micro-vote
  const handleFeelVote = useCallback(
    (rating: FeelRating) => {
      const updated = appendFeelCheck({
        mode: prefs.readingMode,
        tiltDeg: prefs.readingMode === 'classic_tilt' ? prefs.classicTiltDeg : 0,
        rating,
      })
      setFeelChecks(updated)
      setVotedThisRound(rating)
    },
    [prefs.readingMode, prefs.classicTiltDeg]
  )

  const feelSummary = useMemo(() => summarizeFeelChecks(feelChecks), [feelChecks])

  // Active exercise metadata & citation badge label
  const activeExerciseId: ExerciseId =
    status === 'idle' ? 'neck_rotation' : frame.exerciseId
  const activeExercise = EXERCISE_BY_ID[activeExerciseId]
  const primarySource = getSourcesByIds(activeExercise.sourceIds)[0]

  // Active news card content
  const currentNews =
    activeItems[
      status === 'idle' ? 0 : frame.newsIndex % Math.max(1, activeItems.length)
    ] ?? FALLBACK_ITEMS[language][0]

  // Zero-clipping card geometry for current stage size, anchor & tilt angle
  const effectiveAnchor = status === 'idle' ? 'center' : frame.anchor
  const effectiveTilt = status === 'idle' ? 0 : frame.cardTiltDeg

  const geom = useMemo(
    () =>
      computeSafeCardGeometry({
        stageWidth: stageSize.width,
        stageHeight: stageSize.height,
        displayPreset: effectivePreset,
        anchor: effectiveAnchor,
        tiltDeg: effectiveTilt,
        estimatedCardHeight: cardHeight,
      }),
    [stageSize.width, stageSize.height, effectivePreset, effectiveAnchor, effectiveTilt, cardHeight]
  )

  const leftSlotGeom = useMemo(
    () =>
      computeSafeCardGeometry({
        stageWidth: stageSize.width,
        stageHeight: stageSize.height,
        displayPreset: effectivePreset,
        anchor: 'left',
        tiltDeg: 0,
        estimatedCardHeight: 200,
      }),
    [stageSize.width, stageSize.height, effectivePreset]
  )

  const rightSlotGeom = useMemo(
    () =>
      computeSafeCardGeometry({
        stageWidth: stageSize.width,
        stageHeight: stageSize.height,
        displayPreset: effectivePreset,
        anchor: 'right',
        tiltDeg: 0,
        estimatedCardHeight: 200,
      }),
    [stageSize.width, stageSize.height, effectivePreset]
  )

  const remainingTotalSec = Math.max(0, TOTAL_ROUTINE_SECONDS - elapsedSec)
  const isRunning = status === 'running'
  const showFarGazeScreen = status !== 'idle' && frame.phase === 'far_gaze'
  const showCompleteScreen = status === 'complete' || frame.phase === 'complete'
  const showBreathingHalo =
    status !== 'idle' &&
    !showFarGazeScreen &&
    !showCompleteScreen &&
    (frame.exerciseId === 'chin_tuck' ||
      frame.exerciseId === 'scapular_retraction' ||
      frame.exerciseId === 'shoulder_shrug_drop')

  const stageMaxWidthClass =
    effectivePreset === 'ultrawide'
      ? 'max-w-[min(1240px,86vw)]'
      : 'max-w-[1240px]'

  const openCitationFor = (exId: ExerciseId) => {
    setCitationExerciseId(exId)
    setCitationOpen(true)
  }

  return (
    <div className="mx-auto w-full space-y-4">
      {/* Compact Calm Hero Bar */}
      <section className="rounded-3xl border border-[hsl(var(--border)/0.88)] bg-[hsl(var(--card)/0.92)] px-5 py-4 shadow-[var(--shadow-sm)] sm:px-6">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="gap-1.5 text-[11px]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {isZh ? 'Desktop Neck Lab · 循证 3 分钟微休息' : 'Desktop Neck Lab · 3-Min Evidence-Based Break'}
              </Badge>
              <span className="text-xs font-medium text-[hsl(var(--muted-foreground))]">
                {activeBrief?.sourceName || (isZh ? '每日 60s 简报' : 'BBC Top Stories')}
                {activeBrief?.date ? ` · ${activeBrief.date}` : ''}
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              {isZh ? '给脖子放个 3 分钟的小假' : 'Give your neck a 3-minute break.'}
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-[hsl(var(--muted-foreground))] sm:text-sm">
              {isZh
                ? '固定显示器参照舞台：视觉锚点引导慢转头与深层颈肌激活，停稳后阅读今日清晰简报，最后 20 秒真正离屏远眺。'
                : 'Built for fixed desktop monitors: visual cues guide slow turns and deep neck activation, crisp headlines appear only once settled, finishing with 20s eyes-off-screen far gaze.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="lg"
              onClick={togglePlayPause}
              data-testid="btn-start-routine"
              className="gap-2 rounded-2xl px-5 shadow-[var(--shadow-md)]"
            >
              {isRunning ? (
                <>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  <span>{isZh ? '暂停放松' : 'Pause Break'}</span>
                </>
              ) : status === 'paused' ? (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>{isZh ? '继续本轮' : 'Resume'}</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>{isZh ? '开始 3 分钟放松' : 'Start 3-Min Break'}</span>
                </>
              )}
            </Button>

            <Button
              variant={companionActive ? 'secondary' : 'outline'}
              size="default"
              onClick={() => void toggleCompanion()}
              title={
                pipSupported
                  ? isZh
                    ? '弹出置顶小窗，每 30 分钟温柔提醒一次'
                    : 'Open floating Picture-in-Picture reminder pill'
                  : isZh
                    ? '在标签页标题中显示柔和倒计时提醒'
                    : 'Show gentle break countdown in browser tab title'
              }
              className="gap-1.5 rounded-2xl"
            >
              <PictureInPicture2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {companionActive
                  ? `${isZh ? '微休提醒' : 'Timer'} ${formatClock(companionSecondsLeft)}`
                  : isZh
                    ? '桌面微休小窗'
                    : 'Break Timer'}
              </span>
            </Button>

            <Link
              href="/guide"
              className="inline-flex h-9 items-center gap-1.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--surface-subtle)/0.7)] px-3.5 text-xs font-semibold text-[hsl(var(--foreground))] transition-colors hover:border-[hsl(var(--primary)/0.4)] hover:text-[hsl(var(--primary))]"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isZh ? '科学指南' : 'Science Guide'}</span>
            </Link>
          </div>
        </div>

        {/* Non-blocking, compact first-time safety notice (< 10% viewport height) */}
        {!prefs.safetyNoticeDismissed && (
          <div
            role="note"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--primary)/0.06)] px-3.5 py-2 text-xs text-[hsl(var(--foreground))]"
          >
            <div className="flex items-center gap-2 leading-relaxed">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden="true" />
              <span>
                {isZh
                  ? '坐直沉肩，全程缓慢无痛；如有头晕、手麻或疼痛请立即按 Esc 停止。非医疗建议。'
                  : 'Sit tall, drop shoulders, and stay strictly pain-free. Press Esc anytime if dizzy or uncomfortable. Not medical advice.'}{' '}
                <Link
                  href="/guide#red-flags"
                  className="font-semibold text-[hsl(var(--primary))] underline-offset-2 hover:underline"
                >
                  {isZh ? '查看红旗警示' : 'Red flags'}
                </Link>
              </span>
            </div>
            <button
              type="button"
              onClick={() => updatePrefs({ safetyNoticeDismissed: true })}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--card))] hover:text-[hsl(var(--foreground))]"
            >
              <span>{isZh ? '知道了' : 'Got it'}</span>
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      {/* Unified Lab Controls Bar: Mode Switch + Display Calibration + Sound */}
      <section
        aria-label={isZh ? '微休息舞台参数控制' : 'Routine stage controls'}
        className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[hsl(var(--border)/0.85)] bg-[hsl(var(--card)/0.86)] px-3.5 py-2.5 shadow-[var(--shadow-sm)]"
      >
        {/* Reading Mode A/B Switch */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={isZh ? '阅读与对比模式' : 'Reading mode comparison'}
            className="inline-flex rounded-xl bg-[hsl(var(--surface-subtle))] p-1"
          >
            <button
              type="button"
              data-testid="mode-scientific"
              onClick={() => updatePrefs({ readingMode: 'scientific' })}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                prefs.readingMode === 'scientific'
                  ? 'bg-[hsl(var(--card))] text-[hsl(var(--primary))] shadow-[var(--shadow-sm)]'
                  : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
              )}
            >
              {isZh ? '科学默认 · 0° 水平读' : 'Scientific · 0° Level'}
            </button>
            <button
              type="button"
              data-testid="mode-classic-tilt"
              onClick={() => updatePrefs({ readingMode: 'classic_tilt' })}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                prefs.readingMode === 'classic_tilt'
                  ? 'bg-[hsl(var(--card))] text-[hsl(var(--secondary))] shadow-[var(--shadow-sm)]'
                  : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
              )}
            >
              {isZh
                ? `经典倾斜 · ${prefs.classicTiltDeg}° 对比`
                : `Classic Tilt · ${prefs.classicTiltDeg}°`}
            </button>
          </div>

          {prefs.readingMode === 'classic_tilt' && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[hsl(var(--secondary)/0.28)] bg-[hsl(var(--secondary)/0.06)] px-3 py-1.5 text-xs">
              <span className="font-semibold text-[hsl(var(--foreground))]">
                {isZh ? '静态倾角' : 'Tilt'}
              </span>
              <div className="w-24">
                <Slider
                  min={10}
                  max={20}
                  step={1}
                  aria-label={isZh ? '经典倾斜角度 10 到 20 度' : 'Classic tilt angle 10 to 20 degrees'}
                  value={[prefs.classicTiltDeg]}
                  onValueChange={([val]) => {
                    if (typeof val === 'number') updatePrefs({ classicTiltDeg: val })
                  }}
                />
              </div>
              <span className="font-mono font-bold tabular-nums text-[hsl(var(--secondary))]">
                {prefs.classicTiltDeg}°
              </span>
              {prefs.classicTiltDeg > 15 && (
                <span className="text-[11px] text-amber-700 dark:text-amber-400">
                  {isZh ? '>15° 眼动负担偏大' : '>15° adds eye load'}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  updatePrefs({ block3Exercise: 'lateral_flexion' })
                  jumpToPhase('block3')
                }}
                className="cursor-pointer rounded-lg bg-[hsl(var(--secondary))] px-2 py-0.5 text-[11px] font-semibold text-[hsl(var(--secondary-foreground))] transition-opacity hover:opacity-90"
              >
                {isZh ? '直达侧倾体验' : 'Try Side Tilt'}
              </button>
            </div>
          )}
        </div>

        {/* Display Size EOR Preset + Sound Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={isZh ? '显示器尺寸校准' : 'Monitor size EOR calibration'}
            className="inline-flex items-center rounded-xl bg-[hsl(var(--surface-subtle))] p-1 text-xs"
          >
            {(
              [
                { id: 'laptop', icon: Laptop, zh: '13–16" 笔记', en: '13–16"' },
                { id: 'desktop', icon: Monitor, zh: '22–27" 标准', en: '22–27"' },
                { id: 'ultrawide', icon: MonitorSmartphone, zh: '32"+ 宽屏', en: '32"+' },
              ] as const
            ).map((preset) => {
              const Icon = preset.icon
              const active = effectivePreset === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updatePrefs({ displayPreset: preset.id })}
                  title={
                    preset.id === 'laptop'
                      ? isZh
                        ? '小屏增强主动转头口令'
                        : 'Stronger nose-turn cues for compact screens'
                      : preset.id === 'ultrawide'
                        ? isZh
                          ? '超宽屏自动钳制在 OSHA <35° 安全视域'
                          : 'Clamps width within OSHA <35° safe gaze range'
                        : isZh
                          ? '标准桌面显示器黄金偏心（约 20°–24°）'
                          : 'Standard 22–27" desktop EOR calibration'
                  }
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors',
                    active
                      ? 'bg-[hsl(var(--card))] font-semibold text-[hsl(var(--foreground))] shadow-[var(--shadow-sm)]'
                      : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isZh ? preset.zh : preset.en}</span>
                </button>
              )
            })}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = !prefs.soundEnabled
              updatePrefs({ soundEnabled: next })
              if (next) {
                soundCues.unlock()
                soundCues.playStageCue()
              }
            }}
            aria-label={
              prefs.soundEnabled
                ? isZh
                  ? '关闭轻柔提示音'
                  : 'Mute gentle audio chimes'
                : isZh
                  ? '开启轻柔提示音'
                  : 'Enable gentle audio chimes'
            }
            title={
              isZh
                ? '20 秒离屏远眺与阶段切换的轻柔 Web Audio 提示音'
                : 'Gentle synthesized chimes for eyes-off-screen 20s far gaze'
            }
            className="h-8 gap-1.5 rounded-xl px-2.5 text-xs font-semibold"
          >
            {prefs.soundEnabled ? (
              <>
                <Volume2 className="h-4 w-4 text-[hsl(var(--primary))]" aria-hidden="true" />
                <span className="hidden sm:inline">{isZh ? '提示音开' : 'Chimes On'}</span>
              </>
            ) : (
              <>
                <VolumeX className="h-4 w-4 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
                <span className="hidden sm:inline">{isZh ? '已静音' : 'Muted'}</span>
              </>
            )}
          </Button>
        </div>
      </section>

      {/* Interactive 5-Step Routine Phase Stepper */}
      <div className="shn-scroll-fade-x flex items-center gap-1.5 pb-0.5">
        {ROUTINE_BLOCKS.filter((b) => b.id !== 'prep').map((block) => {
          const isCurrent = status !== 'idle' && frame.phase === block.id
          const isDone =
            status !== 'idle' && elapsedSec >= block.startSec + block.durationSec
          const customBlock3Label =
            block.id === 'block3' && prefs.block3Exercise !== 'lateral_flexion'
              ? isZh
                ? `④ ${EXERCISE_BY_ID[prefs.block3Exercise].name.zh.split('（')[0]}`
                : `4. ${EXERCISE_BY_ID[prefs.block3Exercise].name.en.split('(')[0].trim()}`
              : block.shortLabel[language]

          return (
            <button
              key={block.id}
              type="button"
              onClick={() => jumpToPhase(block.id)}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                isCurrent
                  ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))] shadow-[var(--shadow-sm)]'
                  : isDone
                    ? 'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--card))] text-[hsl(var(--foreground))]'
                    : 'border-[hsl(var(--border))] bg-[hsl(var(--card)/0.7)] text-[hsl(var(--muted-foreground))] hover:border-[hsl(var(--primary)/0.35)] hover:text-[hsl(var(--foreground))]'
              )}
            >
              {isDone && (
                <CheckCircle2 className="h-3.5 w-3.5 text-[hsl(var(--primary))]" aria-hidden="true" />
              )}
              <span>{customBlock3Label}</span>
            </button>
          )
        })}

        <div className="ml-auto hidden shrink-0 items-center gap-2 text-xs text-[hsl(var(--muted-foreground))] md:flex">
          <span className="font-mono tabular-nums">
            {isZh ? '剩余' : 'Left'} {formatClock(remainingTotalSec)}
          </span>
          {prefersReducedMotion && (
            <Badge variant="outline" className="text-[10px]">
              {isZh ? '已遵循系统减少动态效果' : 'Reduced motion active'}
            </Badge>
          )}
        </div>
      </div>

      {/* ARCHITECTURAL FIXED-REFERENCE MONITOR STAGE (never rotates as a whole) */}
      <div className={cn('mx-auto w-full', stageMaxWidthClass)}>
        <div
          ref={stageRef}
          data-testid="neck-lab-stage"
          className="relative h-[clamp(490px,62vh,620px)] w-full overflow-hidden rounded-3xl border border-[hsl(var(--border)/0.95)] bg-[radial-gradient(ellipse_at_50%_40%,hsl(var(--card))_0%,hsl(var(--surface-subtle))_100%)] shadow-[var(--shadow-lg)]"
        >
          {/* Top hairline routine progress */}
          <div
            className="absolute inset-x-0 top-0 z-30 h-1 bg-[hsl(var(--border)/0.45)]"
            aria-hidden="true"
          >
            <div
              className="h-full bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--secondary))] transition-[width] duration-200 ease-linear"
              style={{ width: `${Math.round(frame.progressRatio * 100)}%` }}
            />
          </div>

          {/* Fixed architectural corner calibration crosshairs (NEVER move — fixed frame of reference) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-3.5 left-3.5 z-10 h-5 w-5 border-t-2 border-l-2 border-[hsl(var(--primary)/0.28)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-3.5 right-3.5 z-10 h-5 w-5 border-t-2 border-r-2 border-[hsl(var(--primary)/0.28)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3.5 left-3.5 z-10 h-5 w-5 border-b-2 border-l-2 border-[hsl(var(--primary)/0.28)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-3.5 bottom-3.5 z-10 h-5 w-5 border-r-2 border-b-2 border-[hsl(var(--primary)/0.28)]"
          />

          {/* Subtle center vertical plumb reference hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-12 left-1/2 z-0 w-px -translate-x-1/2 border-l border-dashed border-[hsl(var(--border)/0.55)]"
          />

          {/* Top Floating Stage HUD Pill */}
          {!showFarGazeScreen && !showCompleteScreen && (
            <div className="absolute top-4 right-4 left-4 z-20 flex flex-wrap items-center justify-between gap-2">
              <div className="flex max-w-full items-center gap-2.5 rounded-2xl border border-[hsl(var(--border)/0.85)] bg-[hsl(var(--card)/0.92)] px-3.5 py-1.5 shadow-[var(--shadow-sm)] backdrop-blur-md">
                <span className="shrink-0 rounded-lg bg-[hsl(var(--primary)/0.12)] px-2 py-0.5 text-[11px] font-bold text-[hsl(var(--primary))]">
                  {status === 'idle'
                    ? isZh
                      ? '准备就绪'
                      : 'Ready'
                    : activeExercise.name[language].split('（')[0].split('(')[0].trim()}
                </span>
                <span className="truncate text-xs font-semibold text-[hsl(var(--foreground))] sm:text-sm">
                  {status === 'idle'
                    ? isZh
                      ? '点击「开始 3 分钟放松」或按 Space 键启动（可随时按 Esc 回正）'
                      : 'Click "Start 3-Min Break" or press Space (Esc anytime to level)'
                    : frame.cueText[language]}
                </span>
                {status !== 'idle' && frame.repLabel && (
                  <span className="hidden shrink-0 rounded-md bg-[hsl(var(--surface-subtle))] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[hsl(var(--muted-foreground))] sm:inline">
                    {frame.repLabel}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {frame.phase === 'block3' && status !== 'idle' && (
                  <Button
                    variant="outline"
                    size="sm"
                    data-testid="btn-replace-block3"
                    onClick={handleReplaceBlock3}
                    className="h-8 gap-1.5 rounded-xl bg-[hsl(var(--card)/0.92)] text-xs font-semibold backdrop-blur-md"
                  >
                    <Repeat2 className="h-3.5 w-3.5 text-[hsl(var(--secondary))]" aria-hidden="true" />
                    <span>{isZh ? '换一个动作' : 'Replace'}</span>
                  </Button>
                )}

                {primarySource && (
                  <button
                    type="button"
                    data-testid="authority-badge-btn"
                    onClick={() => openCitationFor(activeExerciseId)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--card)/0.92)] px-2.5 text-xs font-semibold text-[hsl(var(--primary))] shadow-[var(--shadow-sm)] backdrop-blur-md transition-colors hover:bg-[hsl(var(--primary)/0.08)]"
                    title={isZh ? '点击查看该动作的权威医学出处与常见错误' : 'View official clinical citation & safety cues'}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{primarySource.shortOrg[language]}</span>
                    <Info className="h-3 w-3 opacity-75" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Ghost Side Anchor Slots during Neck Rotation phase */}
          {status !== 'idle' && frame.phase === 'rotation' && (
            <>
              <div
                aria-hidden="true"
                style={{
                  width: `${leftSlotGeom.cardWidth}px`,
                  height: `${Math.min(200, leftSlotGeom.maxCardHeight)}px`,
                  left: '50%',
                  top: '50%',
                  transform: `translate3d(calc(-50% + ${leftSlotGeom.offsetX}px), calc(-50% + ${leftSlotGeom.offsetY}px), 0)`,
                }}
                className={cn(
                  'pointer-events-none absolute z-[2] flex flex-col items-center justify-center rounded-3xl border-2 border-dashed transition-colors duration-300',
                  frame.directionCue === 'left'
                    ? 'border-[hsl(var(--primary)/0.55)] bg-[hsl(var(--primary)/0.05)] text-[hsl(var(--primary))]'
                    : 'border-[hsl(var(--border)/0.65)] text-[hsl(var(--muted-foreground)/0.55)]'
                )}
              >
                <ArrowLeft className="mb-1 h-5 w-5" />
                <span className="text-xs font-bold">
                  {effectivePreset === 'laptop'
                    ? isZh
                      ? '← 鼻尖转向左框外缘'
                      : '← Nose to left bezel'
                    : isZh
                      ? '左侧停稳读字区'
                      : 'Left reading anchor'}
                </span>
              </div>

              <div
                aria-hidden="true"
                style={{
                  width: `${rightSlotGeom.cardWidth}px`,
                  height: `${Math.min(200, rightSlotGeom.maxCardHeight)}px`,
                  left: '50%',
                  top: '50%',
                  transform: `translate3d(calc(-50% + ${rightSlotGeom.offsetX}px), calc(-50% + ${rightSlotGeom.offsetY}px), 0)`,
                }}
                className={cn(
                  'pointer-events-none absolute z-[2] flex flex-col items-center justify-center rounded-3xl border-2 border-dashed transition-colors duration-300',
                  frame.directionCue === 'right'
                    ? 'border-[hsl(var(--primary)/0.55)] bg-[hsl(var(--primary)/0.05)] text-[hsl(var(--primary))]'
                    : 'border-[hsl(var(--border)/0.65)] text-[hsl(var(--muted-foreground)/0.55)]'
                )}
              >
                <ArrowRight className="mb-1 h-5 w-5" />
                <span className="text-xs font-bold">
                  {effectivePreset === 'laptop'
                    ? isZh
                      ? '鼻尖转向右框外缘 →'
                      : 'Nose to right bezel →'
                    : isZh
                      ? '右侧停稳读字区'
                      : 'Right reading anchor'}
                </span>
              </div>
            </>
          )}

          {/* Extended-Exhale Breathing Halo during Chin Tuck / Scapular / Shrug */}
          {showBreathingHalo && (
            <div
              aria-hidden="true"
              style={{
                width: `${Math.min(geom.cardWidth + 44, stageSize.width - 40)}px`,
                height: `${Math.min(geom.maxCardHeight + 40, stageSize.height - 156)}px`,
                left: '50%',
                top: '50%',
                transform: `translate3d(calc(-50% + ${geom.offsetX}px), calc(-50% + ${geom.offsetY}px), 0) scale(${
                  prefersReducedMotion
                    ? 1
                    : frame.breathPhase === 'exhale'
                      ? 1.04
                      : 0.98
                })`,
              }}
              className={cn(
                'pointer-events-none absolute z-[3] rounded-[2rem] border-2 transition-[transform,border-color,background-color] duration-700 ease-in-out',
                frame.breathPhase === 'exhale'
                  ? 'border-[hsl(var(--primary)/0.45)] bg-[hsl(var(--primary)/0.05)]'
                  : 'border-[hsl(var(--secondary)/0.25)] bg-[hsl(var(--secondary)/0.02)]'
              )}
            />
          )}

          {/* CORE NEWS / TRANSITION CARD (Compositor-only transform + zero-clip geometry) */}
          {!showFarGazeScreen && !showCompleteScreen && (
            <div
              ref={cardMeasureRef}
              data-testid="stage-news-card"
              data-show-reading-text={String(status === 'idle' ? true : frame.showReadingText)}
              data-tilt-deg={String(effectiveTilt)}
              style={{
                width: `${geom.cardWidth}px`,
                maxHeight: `${geom.maxCardHeight}px`,
                left: '50%',
                top: '50%',
                transform: `translate3d(calc(-50% + ${geom.offsetX}px), calc(-50% + ${geom.offsetY}px), 0) rotate(${effectiveTilt}deg)`,
              }}
              className={cn(
                'absolute z-10 overflow-hidden rounded-3xl border bg-[hsl(var(--card))] p-5 shadow-[var(--shadow-lg)] sm:p-6',
                prefersReducedMotion
                  ? ''
                  : 'transition-[transform,border-color,box-shadow] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]',
                status !== 'idle' && !frame.showReadingText
                  ? 'border-[hsl(var(--primary)/0.45)] bg-[hsl(var(--card)/0.96)]'
                  : 'border-[hsl(var(--border)/0.95)]'
              )}
            >
              {status !== 'idle' && !frame.showReadingText ? (
                /* HARD SAFETY INVARIANT: Zero readable body news text during movement/transition */
                <div className="flex flex-col items-center justify-center py-4 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                    {frame.directionCue === 'left' ? (
                      <ArrowLeft className="h-6 w-6" aria-hidden="true" />
                    ) : frame.directionCue === 'right' ? (
                      <ArrowRight className="h-6 w-6" aria-hidden="true" />
                    ) : frame.directionCue === 'down' ? (
                      <ArrowDown className="h-6 w-6" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="h-6 w-6" aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-base font-bold text-[hsl(var(--foreground))] sm:text-lg">
                    {frame.cueText[language]}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[hsl(var(--muted-foreground))]">
                    {frame.subCueText[language]}
                  </p>
                  <span className="mt-3 rounded-full bg-[hsl(var(--surface-subtle))] px-3 py-1 font-mono text-xs font-bold tabular-nums text-[hsl(var(--primary))]">
                    {frame.countdownSec}s
                  </span>
                </div>
              ) : (
                /* SETTLED STATIC READING CARD (or Idle Ready Preview) */
                <div className="flex flex-col justify-between gap-2.5 text-left">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="text-[11px]">
                        {currentNews.source}
                      </Badge>
                      {status !== 'idle' && effectiveTilt !== 0 && (
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {effectiveTilt > 0 ? `+${effectiveTilt}°` : `${effectiveTilt}°`}
                        </Badge>
                      )}
                      {status !== 'idle' && showBreathingHalo && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                            frame.breathPhase === 'exhale'
                              ? 'bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]'
                              : 'bg-[hsl(var(--surface-subtle))] text-[hsl(var(--muted-foreground))]'
                          )}
                        >
                          <Wind className="h-3 w-3" aria-hidden="true" />
                          {frame.breathPhase === 'exhale'
                            ? isZh
                              ? `慢呼气保持 ${frame.countdownSec}s`
                              : `Slow exhale · ${frame.countdownSec}s`
                            : isZh
                              ? `轻吸气放松 ${frame.countdownSec}s`
                              : `Inhale & relax · ${frame.countdownSec}s`}
                        </span>
                      )}
                    </div>
                    {currentNews.url && (
                      <a
                        href={currentNews.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[hsl(var(--muted-foreground))] transition-colors hover:text-[hsl(var(--primary))]"
                      >
                        <span>{isZh ? '原文' : 'Link'}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <h2 className="line-clamp-3 text-lg leading-snug font-bold tracking-tight text-[hsl(var(--foreground))] sm:text-xl">
                    {currentNews.title}
                  </h2>

                  {currentNews.description && (
                    <p className="line-clamp-2 text-xs leading-relaxed text-[hsl(var(--muted-foreground))] sm:text-sm">
                      {currentNews.description}
                    </p>
                  )}

                  {status === 'idle' && (
                    <div className="mt-1 flex items-center justify-between border-t border-[hsl(var(--border)/0.7)] pt-2.5 text-xs text-[hsl(var(--muted-foreground))]">
                      <span>
                        {isZh
                          ? '全流程约 2 分 53 秒 · 共 4 段动作 + 20 秒远眺'
                          : '2m 53s total · 4 guided drills + 20s far gaze'}
                      </span>
                      <button
                        type="button"
                        onClick={() => startRoutine(0)}
                        className="cursor-pointer font-semibold text-[hsl(var(--primary))] hover:underline"
                      >
                        {isZh ? '立即开始 →' : 'Start now →'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 20-SECOND TRUE EYES-OFF-SCREEN FAR GAZE SCREEN (Zero news text!) */}
          {showFarGazeScreen && (
            <div
              data-testid="far-gaze-screen"
              className="absolute inset-0 z-25 flex flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_35%,hsl(160_55%_94%)_0%,hsl(204_75%_95%)_100%)] px-6 text-center dark:bg-[radial-gradient(circle_at_50%_35%,hsl(170_35%_12%)_0%,hsl(222_42%_9%)_100%)]"
            >
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))]">
                <Eye className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="max-w-xl text-2xl font-bold tracking-tight text-[hsl(var(--foreground))] sm:text-3xl">
                {isZh
                  ? '视线离开屏幕，望向 6 米以外'
                  : 'Look 6 meters (20 ft) away from your screen'}
              </h2>
              <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
                {isZh
                  ? '看看窗外建筑、绿植或房间尽头，自然多眨几次眼。不用盯着倒计时，结束时会响起轻柔和弦提示音。'
                  : 'Gaze out a window or across the room and blink naturally. No need to watch a timer—a gentle chime will call you back.'}
              </p>

              {/* Soft low-glare progress bar & subtle seconds indicator */}
              <div className="mt-6 flex flex-col items-center gap-2">
                <div className="h-1.5 w-48 overflow-hidden rounded-full bg-[hsl(var(--primary)/0.15)]">
                  <div
                    className="h-full bg-[hsl(var(--primary)/0.65)] transition-[width] duration-300"
                    style={{ width: `${Math.round(frame.breathProgress * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-sm font-medium tabular-nums text-[hsl(var(--muted-foreground))]">
                  {frame.countdownSec}s · {prefs.soundEnabled ? (isZh ? '结束将响轻柔提示音' : 'Audio chime armed') : isZh ? '当前已静音' : 'Muted'}
                </span>
              </div>

              <div className="mt-6 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openCitationFor('far_gaze_blink')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--card)/0.8)] px-3 py-1 text-xs font-semibold text-[hsl(var(--primary))]"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isZh ? 'AOA 20-20-20 依据' : 'AOA 20-20-20 Source'}</span>
                </button>
                <Button variant="ghost" size="sm" onClick={skipCurrentBlock} className="rounded-full text-xs">
                  {isZh ? '提前完成' : 'Finish early'}
                </Button>
              </div>
            </div>
          )}

          {/* COMPLETION & 3-SECOND LOCAL FEEL CHECK SCREEN (Zero anxiety scores) */}
          {showCompleteScreen && (
            <div
              data-testid="routine-complete-screen"
              className="absolute inset-0 z-25 flex flex-col items-center justify-center overflow-y-auto bg-[hsl(var(--card)/0.96)] px-6 py-6 text-center backdrop-blur-md"
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[hsl(var(--primary)/0.14)] text-[hsl(var(--primary))]">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="text-2xl font-bold tracking-tight">
                {isZh ? '太棒了，给脖子放完了一个 3 分钟小假' : 'Nice work — 3-minute break complete'}
              </h2>
              <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-[hsl(var(--muted-foreground))] sm:text-sm">
                {isZh
                  ? '本轮已完成左右慢转头、深层颈肌与肩胛激活、侧倾放松与 20 秒离屏远眺。'
                  : 'You completed gentle neck turns, deep neck & scapular activation, side release, and a 20s eyes-off-screen reset.'}
              </p>

              {/* 3-Second Non-Anxiety Local Feel Check */}
              <div className="mt-4 w-full max-w-md rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--surface-subtle)/0.6)] p-4">
                <div className="text-xs font-semibold text-[hsl(var(--foreground))]">
                  {isZh
                    ? `这轮「${prefs.readingMode === 'scientific' ? '科学 0° 水平' : `经典 ${prefs.classicTiltDeg}° 倾斜`}」感觉如何？（仅保存在本机）`
                    : `How did "${prefs.readingMode === 'scientific' ? '0° Scientific' : `${prefs.classicTiltDeg}° Classic Tilt`}" feel? (Local only)`}
                </div>
                <div className="mt-2.5 flex flex-wrap justify-center gap-2">
                  {(
                    [
                      { id: 'relieved', zh: '😌 轻松多了', en: '😌 Felt relieved' },
                      { id: 'neutral', zh: '🙂 差不多', en: '🙂 About the same' },
                      { id: 'tight', zh: '🫧 偏紧，下次更轻柔', en: '🫧 Felt tight' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleFeelVote(opt.id)}
                      className={cn(
                        'cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                        votedThisRound === opt.id
                          ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                          : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--foreground))] hover:border-[hsl(var(--primary)/0.45)]'
                      )}
                    >
                      {isZh ? opt.zh : opt.en}
                    </button>
                  ))}
                </div>

                {feelSummary.total > 0 && (
                  <div className="mt-3 border-t border-[hsl(var(--border)/0.75)] pt-2.5 text-[11px] text-[hsl(var(--muted-foreground))]">
                    {isZh
                      ? `本机体感记录：水平模式 ${feelSummary.scientific.relieved}/${feelSummary.scientific.total} 次轻松 · 倾斜模式 ${feelSummary.classicTilt.relieved}/${feelSummary.classicTilt.total} 次轻松`
                      : `Your local comfort log: 0° Level ${feelSummary.scientific.relieved}/${feelSummary.scientific.total} relieved · Classic Tilt ${feelSummary.classicTilt.relieved}/${feelSummary.classicTilt.total} relieved`}
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <Button onClick={() => startRoutine(0)} className="gap-1.5 rounded-2xl">
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>{isZh ? '再来一轮' : 'Run Again'}</span>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    updatePrefs({
                      readingMode:
                        prefs.readingMode === 'scientific' ? 'classic_tilt' : 'scientific',
                    })
                    resetToNeutral()
                  }}
                  className="rounded-2xl"
                >
                  {prefs.readingMode === 'scientific'
                    ? isZh
                      ? '切换经典 15° 模式对比'
                      : 'Compare Classic 15° Mode'
                    : isZh
                      ? '切回科学 0° 水平模式'
                      : 'Switch to 0° Scientific Mode'}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setFullBriefOpen(true)
                    resetToNeutral()
                  }}
                  className="rounded-2xl"
                >
                  {isZh ? '展开今日全部简报' : 'Read Full Brief'}
                </Button>
              </div>
            </div>
          )}

          {/* Bottom-Left Dual-View Posture Illustration */}
          {!showFarGazeScreen && !showCompleteScreen && (
            <div className="absolute bottom-3.5 left-4 z-20 hidden sm:block">
              <PostureFigureSvg
                pose={status === 'idle' ? 'neutral' : frame.pose}
                language={language}
                reducedMotion={prefersReducedMotion}
              />
            </div>
          )}

          {/* Bottom-Right Hold Countdown + Quick Stage Actions */}
          {!showFarGazeScreen && !showCompleteScreen && (
            <div className="absolute right-4 bottom-3.5 z-20 flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-2xl border border-[hsl(var(--border)/0.85)] bg-[hsl(var(--card)/0.92)] px-2.5 py-1.5 shadow-[var(--shadow-sm)] backdrop-blur-md">
                <Button
                  variant={isRunning ? 'default' : 'outline'}
                  size="icon"
                  className="h-8 w-8 rounded-xl"
                  onClick={togglePlayPause}
                  aria-label={isRunning ? (isZh ? '暂停' : 'Pause') : isZh ? '开始' : 'Play'}
                  title={`${isRunning ? (isZh ? '暂停' : 'Pause') : isZh ? '开始' : 'Play'} (Space)`}
                >
                  {isRunning ? (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </Button>

                {status !== 'idle' && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-xl"
                      onClick={skipCurrentBlock}
                      aria-label={isZh ? '跳过当前段' : 'Skip current block'}
                      title={isZh ? '跳过当前段' : 'Skip block'}
                    >
                      <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 rounded-xl px-2 text-xs font-semibold"
                      onClick={resetToNeutral}
                      title={isZh ? '立即回正（Esc）' : 'Level immediately (Esc)'}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Esc</span>
                    </Button>
                  </>
                )}

                <div className="border-l border-[hsl(var(--border))] pl-2.5 pr-1 text-right">
                  <div className="font-mono text-lg leading-none font-bold tabular-nums text-[hsl(var(--primary))]">
                    {status === 'idle' ? '2:53' : `${frame.countdownSec}s`}
                  </div>
                  <div className="mt-0.5 text-[10px] font-medium text-[hsl(var(--muted-foreground))]">
                    {status === 'idle'
                      ? isZh
                        ? '完整微休息'
                        : 'Full routine'
                      : frame.subPhase === 'holding'
                        ? isZh
                          ? '停稳保持'
                          : 'Settled hold'
                        : frame.subPhase === 'relax'
                          ? isZh
                            ? '吸气放松'
                            : 'Inhale relax'
                          : isZh
                            ? '缓慢过渡'
                            : 'Transition'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Fixed Reference Sub-Caption */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[hsl(var(--muted-foreground))]">
          <span>
            {isZh
              ? '固定参照系 · 外框静止不动，转场隐藏正文，停稳后呈现清晰简报'
              : 'Fixed monitor reference · Frame stays still, text hidden while moving'}
          </span>
          <span>
            {isZh ? '快捷键：Space 开始/暂停 · Esc 立即回正' : 'Shortcuts: Space start/pause · Esc level immediately'}
          </span>
        </div>
      </div>

      {/* Optional Error / Fallback Notice */}
      {briefNotice && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          {briefNotice}
        </div>
      )}

      {/* Collapsible Today's Full Brief (0° Static Reading via native <details>) */}
      <section className="rounded-3xl border border-[hsl(var(--border)/0.88)] bg-[hsl(var(--card)/0.9)] shadow-[var(--shadow-sm)]">
        <details
          open={fullBriefOpen}
          onToggle={(e) => setFullBriefOpen((e.currentTarget as HTMLDetailsElement).open)}
          className="shn-details-accordion group"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 select-none">
            <div className="flex items-center gap-2.5">
              <ChevronDown
                className="h-4 w-4 shrink-0 text-[hsl(var(--primary))] transition-transform duration-200 group-open:rotate-180"
                aria-hidden="true"
              />
              <span className="text-sm font-bold text-[hsl(var(--foreground))]">
                {isZh
                  ? `展开今日完整简报（0° 静止浏览 · ${activeItems.length} 条）`
                  : `Today’s Full Brief (0° Static Reading · ${activeItems.length} stories)`}
              </span>
              {activeBrief?.lunarDate && (
                <span className="hidden text-xs text-[hsl(var(--muted-foreground))] sm:inline">
                  {activeBrief.dayOfWeek} · {activeBrief.lunarDate}
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={briefLoading}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                void fetchBrief(language, true)
              }}
              className="h-8 gap-1.5 rounded-xl text-xs"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', briefLoading && 'animate-spin')}
                aria-hidden="true"
              />
              <span>{briefLoading ? (isZh ? '刷新中' : 'Refreshing') : isZh ? '刷新简报' : 'Refresh'}</span>
            </Button>
          </summary>

          <div className="border-t border-[hsl(var(--border)/0.75)] px-5 py-4">
            {activeBrief?.tip && (
              <div className="mb-3 rounded-2xl bg-[hsl(var(--primary)/0.07)] px-4 py-2.5 text-xs leading-relaxed text-[hsl(var(--foreground))]">
                <span className="mr-2 font-bold text-[hsl(var(--primary))]">
                  {isZh ? '每日微语' : 'Daily Note'}
                </span>
                {activeBrief.tip}
              </div>
            )}

            <ol className="divide-y divide-[hsl(var(--border)/0.65)]">
              {activeItems.map((item, idx) => (
                <li
                  key={item.id}
                  className="shn-deferred-item flex items-start justify-between gap-3 py-3 text-sm"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[hsl(var(--surface-subtle))] font-mono text-[11px] font-bold text-[hsl(var(--primary))]">
                      {idx + 1}
                    </span>
                    <div>
                      <p className="font-medium leading-relaxed text-[hsl(var(--foreground))]">
                        {item.title}
                      </p>
                      {item.description && (
                        <p className="mt-1 text-xs leading-relaxed text-[hsl(var(--muted-foreground))]">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>
                  {item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--primary))]"
                    >
                      <span>{isZh ? '原文' : 'Read'}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </details>
      </section>

      {/* Subtle Bottom Clinical Honesty Strip */}
      <p className="px-1 text-center text-xs leading-relaxed text-[hsl(var(--muted-foreground))]">
        {DISCLAIMER[language]}
      </p>

      {/* Authority Citation Modal */}
      <SourceCitationDialog
        exerciseId={citationExerciseId}
        language={language}
        open={citationOpen}
        onOpenChange={setCitationOpen}
      />
    </div>
  )
}
