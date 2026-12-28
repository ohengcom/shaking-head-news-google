'use client'

import { useId, useState } from 'react'
import { useTheme } from 'next-themes'
import { Activity, CheckCircle2, Clock, RotateCw, Target, TrendingUp } from 'lucide-react'
import { useAppSettings } from '@/components/app-settings-provider'
import { useI18n } from '@/lib/i18n'
import { formatMinutes, formatShortDate, getRecentDateKeys } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

interface SeriesPoint {
  dateKey: string
  label: string
  minutes: number
  rotations: number
}

const CHART_WIDTH = 560
const CHART_HEIGHT = 230
const PAD_LEFT = 36
const PAD_RIGHT = 14
const PAD_TOP = 16
const PAD_BOTTOM = 30
const PLOT_WIDTH = CHART_WIDTH - PAD_LEFT - PAD_RIGHT
const PLOT_HEIGHT = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM

function buildTicks(maxVal: number): number[] {
  const safeMax = Math.max(4, Math.ceil(maxVal / 4) * 4)
  return [0, safeMax / 4, safeMax / 2, (safeMax * 3) / 4, safeMax]
}

function AccessibleBarSvg({
  points,
  metric,
  title,
  unit,
  color,
  colorEnd,
  gridColor,
  textColor,
  hint,
}: {
  points: SeriesPoint[]
  metric: 'minutes' | 'rotations'
  title: string
  unit: string
  color: string
  colorEnd: string
  gridColor: string
  textColor: string
  hint: string
}) {
  const titleId = useId()
  const gradId = useId()
  const [activeIdx, setActiveIdx] = useState<number | null>(null)

  const values = points.map((p) =>
    metric === 'minutes' ? Math.round(p.minutes * 10) / 10 : p.rotations
  )
  const ticks = buildTicks(Math.max(1, ...values))
  const yMax = ticks[ticks.length - 1] || 4
  const yFor = (val: number) => PAD_TOP + PLOT_HEIGHT - (val / yMax) * PLOT_HEIGHT
  const slotWidth = PLOT_WIDTH / Math.max(1, points.length)
  const barWidth = Math.min(34, Math.max(10, slotWidth * 0.56))
  const activePoint = activeIdx !== null ? points[activeIdx] : null
  const activeValue = activeIdx !== null ? values[activeIdx] : null

  return (
    <figure className="space-y-3">
      <div
        className="inline-flex min-h-6 items-center rounded-full bg-[hsl(var(--surface-subtle))] px-3 py-0.5 text-xs font-medium tabular-nums text-[hsl(var(--muted-foreground))]"
        aria-live="polite"
      >
        {activePoint && activeValue !== null ? (
          <span className="text-[hsl(var(--foreground))]">
            {activePoint.dateKey}: {activeValue} {unit}
          </span>
        ) : (
          hint
        )}
      </div>
      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        className="h-[220px] w-full overflow-visible"
        role="group"
        aria-labelledby={titleId}
        onMouseLeave={() => setActiveIdx(null)}
      >
        <title id={titleId}>{title}</title>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="1" />
            <stop offset="100%" stopColor={colorEnd} stopOpacity="0.65" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => {
          const y = yFor(tick)
          return (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={CHART_WIDTH - PAD_RIGHT}
                y2={y}
                stroke={gridColor}
                strokeDasharray={tick === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text x={PAD_LEFT - 6} y={y + 4} textAnchor="end" fontSize={11} fill={textColor}>
                {tick}
              </text>
            </g>
          )
        })}
        {points.map((point, idx) => {
          const val = values[idx] ?? 0
          const centerX = PAD_LEFT + slotWidth * idx + slotWidth / 2
          const barX = centerX - barWidth / 2
          const barY = yFor(val)
          const barHeight = Math.max(3, PAD_TOP + PLOT_HEIGHT - barY)
          const isActive = activeIdx === idx
          return (
            <g
              key={point.dateKey}
              tabIndex={0}
              role="img"
              aria-label={`${point.dateKey}: ${val} ${unit}`}
              className="cursor-pointer outline-none"
              onMouseEnter={() => setActiveIdx(idx)}
              onFocus={() => setActiveIdx(idx)}
              onBlur={() => setActiveIdx(null)}
            >
              <rect
                x={barX}
                y={barY}
                width={barWidth}
                height={barHeight}
                rx={6}
                fill={`url(#${gradId})`}
                opacity={isActive ? 1 : 0.85}
                stroke={isActive ? color : 'none'}
                strokeWidth={isActive ? 1.5 : 0}
              />
              <text
                x={centerX}
                y={CHART_HEIGHT - 8}
                textAnchor="middle"
                fontSize={11}
                fontWeight={isActive ? 600 : 400}
                fill={isActive ? color : textColor}
              >
                {point.label}
              </text>
            </g>
          )
        })}
      </svg>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {points.map((point, idx) => (
            <tr key={point.dateKey}>
              <td>{point.dateKey}</td>
              <td>
                {values[idx]} {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

function AccessibleTrendSvg({
  points,
  title,
  minutesUnit,
  timesUnit,
  primaryColor,
  secondaryColor,
  gridColor,
  textColor,
  hint,
}: {
  points: SeriesPoint[]
  title: string
  minutesUnit: string
  timesUnit: string
  primaryColor: string
  secondaryColor: string
  gridColor: string
  textColor: string
  hint: string
}) {
  const titleId = useId()
  const areaGradId = useId()
  const [activeIdx, setActiveIdx] = useState<number | null>(null)

  const maxVal = Math.max(
    1,
    ...points.map((p) => Math.max(Math.round(p.minutes), p.rotations))
  )
  const ticks = buildTicks(maxVal)
  const yMax = ticks[ticks.length - 1] || 4
  const yFor = (val: number) => PAD_TOP + PLOT_HEIGHT - (val / yMax) * PLOT_HEIGHT
  const stepX = points.length > 1 ? PLOT_WIDTH / (points.length - 1) : 0
  const xFor = (idx: number) =>
    points.length > 1 ? PAD_LEFT + idx * stepX : PAD_LEFT + PLOT_WIDTH / 2

  const minCoords = points.map((p, i) => ({ x: xFor(i), y: yFor(Math.round(p.minutes)) }))
  const rotCoords = points.map((p, i) => ({ x: xFor(i), y: yFor(p.rotations) }))
  const minPath = minCoords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ')
  const rotPath = rotCoords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ')
  const firstMin = minCoords[0]
  const lastMin = minCoords[minCoords.length - 1]
  const areaPath =
    minCoords.length > 1 && firstMin && lastMin
      ? `${minPath} L ${lastMin.x.toFixed(1)} ${(PAD_TOP + PLOT_HEIGHT).toFixed(1)} L ${firstMin.x.toFixed(1)} ${(PAD_TOP + PLOT_HEIGHT).toFixed(1)} Z`
      : ''

  const xLabelStep = Math.max(1, Math.ceil(points.length / 6))
  const activePoint = activeIdx !== null ? points[activeIdx] : null

  return (
    <figure className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-[hsl(var(--muted-foreground))]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: primaryColor }}
            />
            {minutesUnit}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: secondaryColor }}
            />
            {timesUnit}
          </span>
        </div>
        <span
          className="rounded-full bg-[hsl(var(--surface-subtle))] px-3 py-0.5 font-medium tabular-nums text-[hsl(var(--foreground))]"
          aria-live="polite"
        >
          {activePoint
            ? `${activePoint.dateKey}: ${formatMinutes(activePoint.minutes * 60)} ${minutesUnit} · ${activePoint.rotations} ${timesUnit}`
            : hint}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        className="h-[240px] w-full overflow-visible"
        role="group"
        aria-labelledby={titleId}
        onMouseLeave={() => setActiveIdx(null)}
      >
        <title id={titleId}>{title}</title>
        <defs>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={primaryColor} stopOpacity="0.24" />
            <stop offset="100%" stopColor={primaryColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => {
          const y = yFor(tick)
          return (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                y1={y}
                x2={CHART_WIDTH - PAD_RIGHT}
                y2={y}
                stroke={gridColor}
                strokeDasharray={tick === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text x={PAD_LEFT - 6} y={y + 4} textAnchor="end" fontSize={11} fill={textColor}>
                {tick}
              </text>
            </g>
          )
        })}

        {areaPath && <path d={areaPath} fill={`url(#${areaGradId})`} />}
        <path
          d={minPath}
          fill="none"
          stroke={primaryColor}
          strokeWidth={2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={rotPath}
          fill="none"
          stroke={secondaryColor}
          strokeWidth={2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((point, idx) => {
          const cx = xFor(idx)
          const showLabel = idx % xLabelStep === 0 || idx === points.length - 1
          const isActive = activeIdx === idx
          return (
            <g
              key={point.dateKey}
              tabIndex={0}
              role="img"
              aria-label={`${point.dateKey}: ${formatMinutes(point.minutes * 60)} ${minutesUnit}, ${point.rotations} ${timesUnit}`}
              className="cursor-pointer outline-none"
              onMouseEnter={() => setActiveIdx(idx)}
              onFocus={() => setActiveIdx(idx)}
              onBlur={() => setActiveIdx(null)}
            >
              <rect
                x={cx - Math.max(6, stepX / 2)}
                y={PAD_TOP}
                width={Math.max(12, stepX)}
                height={PLOT_HEIGHT}
                fill="transparent"
              />
              {isActive && (
                <line
                  x1={cx}
                  y1={PAD_TOP}
                  x2={cx}
                  y2={PAD_TOP + PLOT_HEIGHT}
                  stroke={gridColor}
                  strokeDasharray="2 2"
                  strokeWidth={1}
                />
              )}
              <circle
                cx={cx}
                cy={yFor(Math.round(point.minutes))}
                r={isActive ? 5 : 2.5}
                fill={primaryColor}
              />
              <circle
                cx={cx}
                cy={yFor(point.rotations)}
                r={isActive ? 5 : 2.5}
                fill={secondaryColor}
              />
              {showLabel && (
                <text
                  x={cx}
                  y={CHART_HEIGHT - 8}
                  textAnchor="middle"
                  fontSize={11}
                  fill={textColor}
                >
                  {point.label}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </figure>
  )
}

export function StatsClient() {
  const { t } = useI18n()
  const { resolvedTheme } = useTheme()
  const { statsMap, todayStats, dailyGoal } = useAppSettings()
  const [range, setRange] = useState<'7d' | '30d'>('7d')

  const buildSeries = (days: number): SeriesPoint[] =>
    getRecentDateKeys(days).map((dateKey) => {
      const entry = statsMap[dateKey]
      return {
        dateKey,
        label: formatShortDate(dateKey),
        minutes: entry ? entry.readingSeconds / 60 : 0,
        rotations: entry?.rotationCount ?? 0,
      }
    })

  const series7d = buildSeries(7)
  const series30d = buildSeries(30)

  const totalMinutes7d = series7d.reduce((sum, item) => sum + item.minutes, 0)
  const totalRotations7d = series7d.reduce((sum, item) => sum + item.rotations, 0)
  const goalPct = Math.min(
    100,
    Math.round((todayStats.rotationCount / Math.max(1, dailyGoal)) * 100)
  )
  const goalReached = todayStats.rotationCount >= dailyGoal

  const isDark = resolvedTheme === 'dark'
  const palette = {
    primary: isDark ? '#34d399' : '#0b8763',
    primaryEnd: isDark ? '#059669' : '#10b981',
    secondary: isDark ? '#60a5fa' : '#2563eb',
    secondaryEnd: isDark ? '#3b82f6' : '#60a5fa',
    grid: isDark ? '#273449' : '#e2e8f0',
    text: isDark ? '#94a3b8' : '#64748b',
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('statsTitle')}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
            {t('statsSubtitle')}
          </p>
        </div>
        <div className="inline-flex items-center gap-1 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--surface-subtle))] p-1 shadow-[var(--shadow-sm)]">
          <Button
            size="sm"
            variant={range === '7d' ? 'default' : 'ghost'}
            onClick={() => setRange('7d')}
            className="rounded-xl"
          >
            {t('statsRange7d')}
          </Button>
          <Button
            size="sm"
            variant={range === '30d' ? 'default' : 'ghost'}
            onClick={() => setRange('30d')}
            className="rounded-xl"
          >
            {t('statsRange30d')}
          </Button>
        </div>
      </div>

      {/* 4 Elevated Soft-UI KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shn-card-lift hover:shadow-[var(--shadow-md)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardDescription>{t('statsTodayMinutes')}</CardDescription>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <CardTitle className="pt-1 font-mono text-3xl font-bold tabular-nums">
              {formatMinutes(todayStats.readingSeconds)}
              <span className="ml-1.5 text-sm font-normal text-[hsl(var(--muted-foreground))]">
                {t('statsMinutesUnit')}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card className="shn-card-lift hover:shadow-[var(--shadow-md)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardDescription>{t('statsTodayRotations')}</CardDescription>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                <RotateCw className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <CardTitle className="pt-1 font-mono text-3xl font-bold tabular-nums">
              {todayStats.rotationCount}
              <span className="ml-1.5 text-sm font-normal text-[hsl(var(--muted-foreground))]">
                {t('statsTimesUnit')}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card className="shn-card-lift hover:shadow-[var(--shadow-md)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardDescription>{t('stats7dMinutes')}</CardDescription>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--secondary)/0.12)] text-[hsl(var(--secondary))]">
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <CardTitle className="pt-1 font-mono text-3xl font-bold tabular-nums">
              {formatMinutes(totalMinutes7d * 60)}
              <span className="ml-1.5 text-sm font-normal text-[hsl(var(--muted-foreground))]">
                {t('statsMinutesUnit')}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card className="shn-card-lift hover:shadow-[var(--shadow-md)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardDescription>{t('stats7dRotations')}</CardDescription>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--secondary)/0.12)] text-[hsl(var(--secondary))]">
                <Activity className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <CardTitle className="pt-1 font-mono text-3xl font-bold tabular-nums">
              {totalRotations7d}
              <span className="ml-1.5 text-sm font-normal text-[hsl(var(--muted-foreground))]">
                {t('statsTimesUnit')}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Daily Goal Progress */}
      <Card className="shadow-[var(--shadow-md)]">
        <CardContent className="space-y-3 pt-5 sm:pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 font-semibold">
              <Target className="h-4 w-4 text-[hsl(var(--primary))]" aria-hidden="true" />
              {t('statsGoalProgress')}
            </span>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[hsl(var(--surface-subtle))] px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-[hsl(var(--foreground))]">
                {todayStats.rotationCount} / {dailyGoal} ({goalPct}%)
              </span>
              {goalReached && (
                <Badge variant="default" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {t('statsGoalReached')}
                </Badge>
              )}
            </div>
          </div>
          <div
            role="progressbar"
            aria-label={t('statsGoalProgress')}
            aria-valuenow={todayStats.rotationCount}
            aria-valuemin={0}
            aria-valuemax={dailyGoal}
            className="h-3 w-full overflow-hidden rounded-full bg-[hsl(var(--muted))]"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--secondary))] transition-[width] duration-500"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </CardContent>
      </Card>

      {range === '7d' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="shadow-[var(--shadow-md)]">
            <CardHeader>
              <CardTitle className="text-base">{t('statsChartMinutesTitle')}</CardTitle>
              <CardDescription>{t('statsChartDesc')}</CardDescription>
            </CardHeader>
            <CardContent>
              <AccessibleBarSvg
                points={series7d}
                metric="minutes"
                title={t('statsChartMinutesTitle')}
                unit={t('statsMinutesUnit')}
                color={palette.primary}
                colorEnd={palette.primaryEnd}
                gridColor={palette.grid}
                textColor={palette.text}
                hint={t('statsChartHint')}
              />
            </CardContent>
          </Card>

          <Card className="shadow-[var(--shadow-md)]">
            <CardHeader>
              <CardTitle className="text-base">{t('statsChartRotationsTitle')}</CardTitle>
              <CardDescription>{t('statsChartDesc')}</CardDescription>
            </CardHeader>
            <CardContent>
              <AccessibleBarSvg
                points={series7d}
                metric="rotations"
                title={t('statsChartRotationsTitle')}
                unit={t('statsTimesUnit')}
                color={palette.secondary}
                colorEnd={palette.secondaryEnd}
                gridColor={palette.grid}
                textColor={palette.text}
                hint={t('statsChartHint')}
              />
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="shadow-[var(--shadow-md)]">
          <CardHeader>
            <CardTitle className="text-base">{t('statsChartDualTitle')}</CardTitle>
            <CardDescription>{t('statsChartDesc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <AccessibleTrendSvg
              points={series30d}
              title={t('statsChartDualTitle')}
              minutesUnit={t('statsMinutesUnit')}
              timesUnit={t('statsTimesUnit')}
              primaryColor={palette.primary}
              secondaryColor={palette.secondary}
              gridColor={palette.grid}
              textColor={palette.text}
              hint={t('statsChartHint')}
            />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
