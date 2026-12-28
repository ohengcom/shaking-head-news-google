'use client'

import type { PosturePose } from '@/lib/routine-engine'
import type { Language } from '@/types/settings'
import { cn } from '@/lib/utils'

interface PostureFigureSvgProps {
  pose: PosturePose
  language: Language
  reducedMotion?: boolean
  className?: string
}

const POSE_CAPTIONS: Record<PosturePose, { zh: string; en: string; view: 'side' | 'front' }> = {
  neutral: { zh: '双肩下沉 · 脊柱自然中立', en: 'Shoulders down · Neutral neck', view: 'front' },
  turn_left: { zh: '鼻尖缓慢向左 · 双肩不动', en: 'Turn nose left · Shoulders still', view: 'front' },
  turn_right: { zh: '鼻尖缓慢向右 · 双肩不动', en: 'Turn nose right · Shoulders still', view: 'front' },
  chin_tuck: { zh: '下巴水平后移 · 切勿低头', en: 'Glide chin straight back · No nod', view: 'side' },
  scapular_squeeze: {
    zh: '肩胛向后下轻夹 · 头部不动',
    en: 'Squeeze blades back & down',
    view: 'front',
  },
  tilt_left: { zh: '左耳轻靠左肩 · 右肩别耸起', en: 'Left ear down · Keep shoulders low', view: 'front' },
  tilt_right: {
    zh: '右耳轻靠右肩 · 左肩别耸起',
    en: 'Right ear down · Keep shoulders low',
    view: 'front',
  },
  shrug_up: { zh: '吸气轻提双肩', en: 'Inhale · Gentle lift', view: 'front' },
  shrug_drop: { zh: '呼气向后下彻底沉肩', en: 'Exhale · Drop shoulders down', view: 'front' },
  gentle_flexion: { zh: '微低头拉长后颈 · 勿硬扳', en: 'Gentle nod · Mild stretch only', view: 'side' },
  far_gaze: { zh: '平视 6 米外 · 自然多眨眼', en: 'Look 6m away · Blink naturally', view: 'front' },
}

export function PostureFigureSvg({
  pose,
  language,
  reducedMotion = false,
  className,
}: PostureFigureSvgProps) {
  const meta = POSE_CAPTIONS[pose]
  const isSide = meta.view === 'side'
  const animClass = reducedMotion
    ? ''
    : 'transition-transform duration-500 ease-out'

  // Side view transforms (chin_tuck glides horizontally right-to-left or left-to-right toward plumb line)
  // Profile faces LEFT so nose points left; horizontal chin retraction moves head RIGHT (+10px) toward vertical spine line.
  const sideHeadTransform =
    pose === 'chin_tuck'
      ? 'translate(10px, 0px)'
      : pose === 'gentle_flexion'
        ? 'translate(-2px, 3px) rotate(-14deg)'
        : 'translate(0px, 0px)'

  // Front view transforms
  const frontHeadTransform =
    pose === 'tilt_left'
      ? 'rotate(-16deg)'
      : pose === 'tilt_right'
        ? 'rotate(16deg)'
        : pose === 'turn_left'
          ? 'translate(-4px, 0px)'
          : pose === 'turn_right'
            ? 'translate(4px, 0px)'
            : 'translate(0px, 0px)'

  const frontNoseOffsetX = pose === 'turn_left' ? -8 : pose === 'turn_right' ? 8 : 0
  const shoulderTransform =
    pose === 'shrug_up'
      ? 'translate(0px, -6px)'
      : pose === 'shrug_drop'
        ? 'translate(0px, 4px)'
        : 'translate(0px, 0px)'

  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-2xl border border-[hsl(var(--border)/0.85)] bg-[hsl(var(--card)/0.92)] px-3 py-2 shadow-[var(--shadow-sm)] backdrop-blur-md',
        className
      )}
    >
      <div className="mb-1 flex w-full items-center justify-between text-[10px] font-semibold tracking-wide text-[hsl(var(--muted-foreground))]">
        <span>{isSide ? (language === 'zh' ? '侧面参考' : 'Side View') : language === 'zh' ? '正面参考' : 'Front View'}</span>
        <span className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--primary))]" aria-hidden="true" />
      </div>

      {isSide ? (
        <svg
          viewBox="0 0 128 84"
          className="h-14 w-28"
          role="img"
          aria-label={meta[language]}
        >
          {/* Vertical ear-over-shoulder plumb reference line */}
          <line
            x1="78"
            y1="10"
            x2="78"
            y2="78"
            stroke="hsl(var(--primary) / 0.35)"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          {/* Shoulders / upper torso */}
          <path
            d="M52 78 Q78 60 104 78"
            fill="none"
            stroke="hsl(var(--muted-foreground) / 0.55)"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          {/* Head & cervical column (facing left) */}
          <g
            style={{
              transform: sideHeadTransform,
              transformOrigin: '72px 62px',
            }}
            className={animClass}
          >
            <line
              x1="72"
              y1="62"
              x2="70"
              y2="46"
              stroke="hsl(var(--primary))"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <circle
              cx="66"
              cy="31"
              r="15"
              fill="hsl(var(--primary) / 0.12)"
              stroke="hsl(var(--primary))"
              strokeWidth="2.4"
            />
            {/* Nose indicator facing left */}
            <path
              d="M51 31 L46 34 L51 36"
              fill="none"
              stroke="hsl(var(--primary))"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Ear dot aligned toward plumb line */}
            <circle cx="71" cy="33" r="2.4" fill="hsl(var(--secondary))" />
          </g>
          {/* Horizontal glide arrow for chin tuck */}
          {pose === 'chin_tuck' && (
            <g stroke="hsl(var(--secondary))" strokeWidth="2" strokeLinecap="round">
              <line x1="20" y1="33" x2="38" y2="33" />
              <polyline points="33,28 38,33 33,38" fill="none" />
            </g>
          )}
          {/* Gentle downward arc for flexion */}
          {pose === 'gentle_flexion' && (
            <g stroke="hsl(var(--secondary))" strokeWidth="2" strokeLinecap="round" fill="none">
              <path d="M35 28 Q30 38 37 46" />
              <polyline points="32,45 37,46 37,41" />
            </g>
          )}
        </svg>
      ) : (
        <svg
          viewBox="0 0 128 84"
          className="h-14 w-28"
          role="img"
          aria-label={meta[language]}
        >
          {/* Horizontal level-shoulder reference guide */}
          <line
            x1="20"
            y1="66"
            x2="108"
            y2="66"
            stroke="hsl(var(--primary) / 0.3)"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          {/* Shoulders */}
          <g style={{ transform: shoulderTransform }} className={animClass}>
            <path
              d="M28 77 Q64 56 100 77"
              fill="none"
              stroke="hsl(var(--muted-foreground) / 0.65)"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </g>
          {/* Scapular squeeze inward arrows */}
          {pose === 'scapular_squeeze' && (
            <g stroke="hsl(var(--secondary))" strokeWidth="2.1" strokeLinecap="round" fill="none">
              <line x1="26" y1="68" x2="46" y2="68" />
              <polyline points="41,64 46,68 41,72" />
              <line x1="102" y1="68" x2="82" y2="68" />
              <polyline points="87,64 82,68 87,72" />
            </g>
          )}
          {/* Head + neck */}
          <g
            style={{
              transform: frontHeadTransform,
              transformOrigin: '64px 58px',
            }}
            className={animClass}
          >
            <line
              x1="64"
              y1="60"
              x2="64"
              y2="46"
              stroke="hsl(var(--primary))"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <circle
              cx="64"
              cy="31"
              r="15"
              fill="hsl(var(--primary) / 0.12)"
              stroke="hsl(var(--primary))"
              strokeWidth="2.4"
            />
            {/* Nose / gaze centerline shifts left or right on yaw turn */}
            <circle
              cx={64 + frontNoseOffsetX}
              cy="32"
              r="2.6"
              fill="hsl(var(--secondary))"
            />
          </g>
          {/* Direction cue arrows */}
          {(pose === 'turn_left' || pose === 'tilt_left') && (
            <g stroke="hsl(var(--secondary))" strokeWidth="2" strokeLinecap="round" fill="none">
              <line x1="36" y1="30" x2="18" y2="30" />
              <polyline points="23,25 18,30 23,35" />
            </g>
          )}
          {(pose === 'turn_right' || pose === 'tilt_right') && (
            <g stroke="hsl(var(--secondary))" strokeWidth="2" strokeLinecap="round" fill="none">
              <line x1="92" y1="30" x2="110" y2="30" />
              <polyline points="105,25 110,30 105,35" />
            </g>
          )}
        </svg>
      )}

      <p className="mt-1 max-w-[148px] text-center text-[11px] leading-snug font-medium text-[hsl(var(--muted-foreground))]">
        {meta[language]}
      </p>
    </div>
  )
}
