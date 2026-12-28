'use client'

import { useId, useState } from 'react'
import { useTheme } from 'next-themes'
import { Activity, CheckCircle2, Clock, RotateCw, TrendingUp } from 'lucide-react'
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
  gridColor,
  textColor,
  hint,
}: {
  points: SeriesPoint[]
  metric: 'minutes' | 'rotations'
  title: string
  unit: string
  color: string
  gridColor: string
  textColor: string
  hint: string
}) {
  const titleId = useId()
  const [activeIdx, setActiveIdx] = useState<number | null>(null)

  const values = points.map((p) => (metric === 'minutes' ? Math.round(p.minutes * 10) / 10 : p.rotations))
  const ticks = buildTicks(Math.max(1, ...values))
  const yMax = ticks[ticks.length - 1] || 4
  const yFor = (val: number) => PAD_TOP + PLOT_HEIGHT - (val / yMax) * PLOT_HEIGHT
  const slotWidth = PLOT_WIDTH / Math.max(1, points.length)
  const barWidth = Math.min(34, Math.max(10, slotWidth * 0.56))
  const activePoint = activeIdx !== null ? points[activeIdx] : null
  const activeValue = activeIdx !== null ? values[activeIdx] : null

  return (
    <figure className="space-y-2.5">
      <div className="min-h-5 text-xs text-[hsl(var(--muted-foreground))]" aria-live="polite">
        {activePoint && activeValue !== null
          ? `${activePoint.dateKey}: ${activeValue} ${unit}`
          : hint}
      </div>
      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
        className="h-[220px] w-full overflow-visible"
        role="group"
        aria-labelledby={titleId}
        onMouseLeave={() => setActiveIdx(null)}
      >
        <title id={titleId}>{title}</title>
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
          const barHeight = Math.max(2, PAD_TOP + PLOT_HEIGHT - barY)
          const isActive = activeIdx === idx
          return (
            <g
              key={point.dateKey}
              tabIndex={0}
              role="img"
              aria-label={`${point.dateKey}: ${val} ${unit}`}
              className="cursor-pointer outline-none focus-visible:opacity-100"
              onMouseEnter={() => setActiveIdx(idx)}
              onFocus={() => setActiveIdx(idx)}
              onBlur={() => setActiveIdx(null)}
            >
              <rect
                x={barX}
                y={barY}
                width={barWidth}
                height={barHeight}
                rx={4}
                fill={color}
                opacity={isActive ? 1 : 0.84}
              />
              <text
                x={centerX}
                y={CHART_HEIGHT - 8}
                textAnchor="middle"
                fontSize={11}
                fill={textColor}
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
  const minPath = minCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
  const rotPath = rotCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
  const firstMin = minCoords[0]
  const lastMin = minCoords[minCoords.length - 1]
  const areaPath =
    minCoords.length > 1 && firstMin && lastMin
      ? `${minPath} L ${lastMin.x.toFixed(1)} ${(PAD_TOP + PLOT_HEIGHT).toFixed(1)} L ${firstMin.x.toFixed(1)} ${(PAD_TOP + PLOT_HEIGHT).toFixed(1)} Z`
      : ''

  const xLabelStep = Math.max(1, Math.ceil(points.length / 6))
  const activePoint = activeIdx !== null ? points[activeIdx] : null

  return (
    <figure className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-[hsl(var(--muted-foreground))]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: primaryColor }} />
            {minutesUnit}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: secondaryColor }} />
            {timesUnit}
          </span>
        </div>
        <span className="font-medium text-[hsl(var(--foreground))]" aria-live="polite">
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

        {areaPath && <path d={areaPath} fill={primaryColor} fillOpacity={0.1} />}
        <path d={minPath} fill="none" stroke={primaryColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        <path d={rotPath} fill="none" stroke={secondaryColor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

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
              <circle cx={cx} cy={yFor(Math.round(point.minutes))} r={isActive ? 4.5 : 2.5} fill={primaryColor} />
              <circle cx={cx} cy={yFor(point.rotations)} r={isActive ? 4.5 : 2.5} fill={secondaryColor} />
              {showLabel && (
                <text x={cx} y={CHART_HEIGHT - 8} textAnchor="middle" fontSize={11} fill={textColor}>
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
  const goalPct = Math.min(100, Math.round((todayStats.rotationCount / Math.max(1, dailyGoal)) * 100))
  const goalReached = todayStats.rotationCount >= dailyGoal

  const isDark = resolvedTheme === 'dark'
  const palette = {
    primary: isDark ? '#34d399' : '#0f766e',
    secondary: isDark ? '#60a5fa' : '#2563eb',
    grid: isDark ? '#334155' : '#e2e8f0',
    text: isDark ? '#94a3b8' : '#64748b',
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('statsTitle')}</h1>
          <p className="mt-1.5 text-sm text-[hsl(var(--muted-foreground))]">{t('statsSubtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={range === '7d' ? 'default' : 'outline'}
            onClick={() => setRange('7d')}
          >
            {t('statsRange7d')}
          </Button>
          <Button
            size="sm"
            variant={range === '30d' ? 'default' : 'outline'}
            onClick={() => setRange('30d')}
          >
            {t('statsRange30d')}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[hsl(var(--primary))]" />
              {t('statsTodayMinutes')}
            </CardDescription>
            <CardTitle className="font-mono text-3xl">
              {formatMinutes(todayStats.readingSeconds)}
              <span className="ml-1 text-sm font-normal text-[hsl(var(--muted-foreground))]">
                {t('statsMinutesUnit')}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <RotateCw className="h-4 w-4 text-[hsl(var(--primary))]" />
              {t('statsTodayRotations')}
            </CardDescription>
            <CardTitle className="font-mono text-3xl">
              {todayStats.rotationCount}
              <span className="ml-1 text-sm font-normal text-[hsl(var(--muted-foreground))]">
                {t('statsTimesUnit')}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <TrendingUp className="h-4 w-4 text-[hsl(var(--secondary))]" />
              {t('stats7dMinutes')}
            </CardDescription>
            <CardTitle className="font-mono text-3xl">
              {formatMinutes(totalMinutes7d * 60)}
              <span className="ml-1 text-sm font-normal text-[hsl(var(--muted-foreground))]">
                {t('statsMinutesUnit')}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-[hsl(var(--secondary))]" />
              {t('stats7dRotations')}
            </CardDescription>
            <CardTitle className="font-mono text-3xl">
              {totalRotations7d}
              <span className="ml-1 text-sm font-normal text-[hsl(var(--muted-foreground))]">
                {t('statsTimesUnit')}
              </span>
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Daily Goal Progress */}
      <Card>
        <CardContent className="space-y-2.5 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium">{t('statsGoalProgress')}</span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-[hsl(var(--muted-foreground))]">
                {todayStats.rotationCount} / {dailyGoal} ({goalPct}%)
              </span>
              {goalReached && (
                <Badge variant="default" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  {t('statsGoalReached')}
                </Badge>
              )}
            </div>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[hsl(var(--muted))]">
            <div
              className="h-full rounded-full bg-[hsl(var(--primary))] transition-all duration-500"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </CardContent>
      </Card>

      {range === '7d' ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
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
                gridColor={palette.grid}
                textColor={palette.text}
                hint={t('statsChartHint')}
              />
            </CardContent>
          </Card>

          <Card>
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
                gridColor={palette.grid}
                textColor={palette.text}
                hint={t('statsChartHint')}
              />
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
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
