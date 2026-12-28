'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LazyMotion, domAnimation, m } from 'framer-motion'
import {
  BarChart3,
  Info,
  Languages,
  LogIn,
  Moon,
  Newspaper,
  Pause,
  Play,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sun,
} from 'lucide-react'
import { useAppSettings } from '@/components/app-settings-provider'
import { useAuth } from '@/components/auth-provider'
import { RuntimeRecovery } from '@/components/runtime-recovery'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Slider } from '@/components/ui/slider'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'])
const REMINDER_INTERVAL_MS = 30 * 60 * 1000

function isEditableOrInteractive(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (INTERACTIVE_TAGS.has(target.tagName)) return true
  return (
    target.closest(
      'input, textarea, select, button, a[href], [contenteditable="true"], [role="button"], [role="slider"], [role="switch"], [role="tab"], [role="dialog"]'
    ) !== null
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const { t, language } = useI18n()
  const {
    settings,
    updateSettings,
    reminderEnabled,
    angle,
    isPaused,
    prefersReducedMotion,
    effectiveRotationActive,
    togglePause,
    resetAngle,
  } = useAppSettings()
  const { isConfigured, user, signInWithGoogle } = useAuth()
  const [quickOpen, setQuickOpen] = useState(false)

  const isReadingPage = pathname === '/'
  const displayAngle = isReadingPage ? angle : 0

  useEffect(() => {
    if (!isReadingPage) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isEditableOrInteractive(event.target)) return
      event.preventDefault()
      togglePause()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isReadingPage, togglePause])

  // Global posture-break desktop notification timer (active across all routes while visible).
  useEffect(() => {
    if (!reminderEnabled || typeof window === 'undefined' || !('Notification' in window)) {
      return
    }
    if (Notification.permission !== 'granted') {
      return
    }

    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      try {
        const notification = new Notification(t('reminderNotifyTitle'), {
          body: t('reminderNotifyBody'),
          icon: '/icon.svg',
          tag: 'shn-posture-reminder',
        })
        notification.onclick = () => {
          window.focus()
          notification.close()
        }
        setTimeout(() => notification.close(), 10_000)
      } catch {
        // Ignore browser notification exceptions cleanly.
      }
    }, REMINDER_INTERVAL_MS)

    return () => clearInterval(timer)
  }, [reminderEnabled, t])

  const navItems = [
    { href: '/', label: t('navHome'), icon: Newspaper },
    { href: '/stats', label: t('navStats'), icon: BarChart3 },
    { href: '/settings', label: t('navSettings'), icon: Settings },
    { href: '/about', label: t('navAbout'), icon: Info },
  ]

  const cycleTheme = () => {
    const next =
      settings.theme === 'light' ? 'dark' : settings.theme === 'dark' ? 'system' : 'light'
    updateSettings({ theme: next })
  }

  const toggleLanguage = () => {
    updateSettings({ language: language === 'zh' ? 'en' : 'zh' })
  }

  const initials = user?.displayName?.[0] || user?.email?.[0]?.toUpperCase() || 'G'
  const showPlayIcon = isPaused || !settings.rotationEnabled

  return (
    <LazyMotion features={domAnimation}>
      <RuntimeRecovery />
      <div className="flex min-h-screen flex-col overflow-x-clip bg-[hsl(var(--background))] text-[hsl(var(--foreground))]">
        <header className="sticky top-0 z-40 border-b border-[hsl(var(--border))] bg-[hsl(var(--background)/0.88)] backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <Link href="/" className="flex shrink-0 items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icon.svg"
                alt="Shaking Head News"
                className="h-9 w-9 rounded-xl shadow-sm"
              />
              <div className="leading-tight">
                <div className="text-sm font-bold tracking-tight sm:text-base">
                  {t('brandName')}
                </div>
                <div className="hidden text-[11px] text-[hsl(var(--muted-foreground))] sm:block">
                  {t('brandSub')}
                </div>
              </div>
            </Link>

            <nav className="flex items-center gap-1" aria-label={t('navLabel')}>
              {navItems.map((item) => {
                const Icon = item.icon
                const active = pathname === item.href
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors sm:px-3',
                      active
                        ? 'bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]'
                        : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))]'
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden md:inline">{item.label}</span>
                  </Link>
                )
              })}
            </nav>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleLanguage}
                aria-label={t('switchLang')}
                title={language === 'zh' ? 'Switch to English' : '切换为中文'}
              >
                <Languages className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={cycleTheme}
                aria-label={t('switchTheme')}
                title={`Theme: ${settings.theme}`}
              >
                {settings.theme === 'dark' ? (
                  <Moon className="h-4 w-4" />
                ) : (
                  <Sun className="h-4 w-4" />
                )}
              </Button>
              {user ? (
                <Link href="/settings" title={user.email || user.displayName || 'Account'}>
                  <Avatar className="h-8 w-8 border border-[hsl(var(--border))]">
                    <AvatarImage src={user.photoURL || undefined} alt={user.displayName || 'User'} />
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                </Link>
              ) : isConfigured ? (
                <Button variant="outline" size="sm" onClick={() => void signInWithGoogle()}>
                  <LogIn className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t('signInGoogle')}</span>
                </Button>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 pb-24 sm:px-6">
          <m.div
            animate={{ rotate: displayAngle }}
            transition={{ duration: 0.75, ease: 'easeInOut' }}
            style={{ transformOrigin: 'center 240px' }}
            className="w-full will-change-transform"
            data-testid="reading-rotation-container"
          >
            {children}
          </m.div>
        </main>

        <footer className="border-t border-[hsl(var(--border))] py-5 pb-28 text-center text-xs text-[hsl(var(--muted-foreground))]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <p>{t('nonMedicalNotice')}</p>
            <p className="mt-1">
              Shaking Head News · Google Cloud Edition · Cloud Run + Firestore + Firebase Auth
            </p>
          </div>
        </footer>

        {isReadingPage && (
          <div
            className="fixed right-4 bottom-4 left-4 z-40 mx-auto flex max-w-fit items-center gap-1.5 rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--card)/0.94)] px-3 py-1.5 shadow-lg backdrop-blur-md sm:left-auto"
            data-testid="rotation-quick-bar"
          >
            <Button
              variant={effectiveRotationActive ? 'default' : 'outline'}
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={togglePause}
              aria-label={showPlayIcon ? t('resume') : t('pause')}
              title={`${showPlayIcon ? t('resume') : t('pause')} (Space)`}
            >
              {showPlayIcon ? (
                <Play className="h-3.5 w-3.5" />
              ) : (
                <Pause className="h-3.5 w-3.5" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={resetAngle}
              aria-label={t('resetAngle')}
              title={t('resetAngle')}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
            <span className="px-1.5 font-mono text-xs text-[hsl(var(--muted-foreground))]">
              {displayAngle > 0 ? `+${displayAngle.toFixed(1)}°` : `${displayAngle.toFixed(1)}°`}
            </span>

            <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full"
                  aria-label={t('quickParams')}
                  title={t('quickParams')}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('quickParams')}</DialogTitle>
                  <DialogDescription>{t('nonMedicalNotice')}</DialogDescription>
                </DialogHeader>
                <div className="space-y-5">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>{t('intervalSec')}</Label>
                      <span className="font-mono text-xs text-[hsl(var(--muted-foreground))]">
                        {settings.rotationInterval}
                        {t('secondsUnit')}
                      </span>
                    </div>
                    <Slider
                      min={15}
                      max={300}
                      step={5}
                      value={[settings.rotationInterval]}
                      onValueChange={([value]) => {
                        if (typeof value === 'number') updateSettings({ rotationInterval: value })
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>{t('maxAngleDeg')}</Label>
                      <span className="font-mono text-xs text-[hsl(var(--muted-foreground))]">
                        {settings.maxAngle.toFixed(1)}°
                      </span>
                    </div>
                    <Slider
                      min={0.5}
                      max={5}
                      step={0.5}
                      value={[settings.maxAngle]}
                      onValueChange={([value]) => {
                        if (typeof value === 'number') updateSettings({ maxAngle: value })
                      }}
                    />
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            <span className="hidden border-l border-[hsl(var(--border))] pl-2 text-xs text-[hsl(var(--muted-foreground))] sm:inline">
              {prefersReducedMotion && !settings.overrideReducedMotion
                ? t('rotationReduced')
                : effectiveRotationActive
                  ? `${t('rotationActive')} · ${t('spaceHint')}`
                  : t('rotationPaused')}
            </span>
          </div>
        )}
      </div>
    </LazyMotion>
  )
}
