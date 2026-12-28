'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BarChart3,
  Heart,
  Info,
  Languages,
  LogIn,
  Menu,
  Monitor,
  Moon,
  Newspaper,
  Pause,
  Play,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react'
import { useAppSettings } from '@/components/app-settings-provider'
import { useAuth } from '@/components/auth-provider'
import { RuntimeRecovery } from '@/components/runtime-recovery'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import packageJson from '../../package.json'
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

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.52 2.87 8.35 6.84 9.71.5.1.68-.22.68-.49v-1.9c-2.78.62-3.37-1.22-3.37-1.22-.45-1.19-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.35 1.12 2.92.86.09-.67.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.3 9.3 0 0 1 12 6.95c.85 0 1.7.12 2.5.35 1.9-1.33 2.74-1.05 2.74-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.95.68 1.91v2.8c0 .27.18.59.69.49A10.08 10.08 0 0 0 22 12.26C22 6.58 17.52 2 12 2Z" />
    </svg>
  )
}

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

let cachedDisplayTransitionSupport: boolean | undefined

function supportsTopLayerExitAnimation(): boolean {
  if (typeof window === 'undefined' || !document.body) return false
  if (!window.CSS?.supports?.('overlay', 'auto')) return false
  if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport
  if (!window.CSS.supports('transition-behavior', 'allow-discrete')) {
    cachedDisplayTransitionSupport = false
    return false
  }
  const probe = document.createElement('div')
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;'
  document.body.appendChild(probe)
  void getComputedStyle(probe).display
  probe.style.display = 'none'
  cachedDisplayTransitionSupport = getComputedStyle(probe).display === 'block'
  probe.remove()
  return cachedDisplayTransitionSupport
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
  const [drawerOpen, setDrawerOpen] = useState(false)

  const drawerRef = useRef<HTMLDialogElement | null>(null)
  const drawerSheetRef = useRef<HTMLElement | null>(null)
  const drawerId = useId()

  const isReadingPage = pathname === '/'
  const displayAngle = isReadingPage ? angle : 0

  const openDrawer = useCallback(() => {
    const dialog = drawerRef.current
    if (!dialog || dialog.open) return
    dialog.removeAttribute('data-closing')
    dialog.showModal()
    setDrawerOpen(true)
  }, [])

  const closeDrawer = useCallback(async () => {
    const dialog = drawerRef.current
    if (!dialog || !dialog.open) return
    if (dialog.hasAttribute('data-closing')) return

    if (!supportsTopLayerExitAnimation()) {
      dialog.setAttribute('data-closing', '')
      const animations = dialog.getAnimations({ subtree: true })
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((resolve) => setTimeout(resolve, 400)),
        ])
      }
      if (!dialog.hasAttribute('data-closing')) return
      dialog.removeAttribute('data-closing')
    }

    if (dialog.open) {
      dialog.close()
    }
    setDrawerOpen(false)
  }, [])

  // Close mobile drawer automatically after route transitions.
  useEffect(() => {
    const dialog = drawerRef.current
    if (dialog?.open) {
      dialog.removeAttribute('data-closing')
      dialog.close()
      queueMicrotask(() => setDrawerOpen(false))
    }
  }, [pathname])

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

  const themeLabel =
    settings.theme === 'dark'
      ? t('themeDark')
      : settings.theme === 'light'
        ? t('themeLight')
        : t('themeSystem')

  const initials = user?.displayName?.[0] || user?.email?.[0]?.toUpperCase() || 'G'
  const showPlayIcon = isPaused || !settings.rotationEnabled

  return (
    <>
      <RuntimeRecovery />
      <div className="flex min-h-screen flex-col overflow-x-clip text-[hsl(var(--foreground))]">
        <a
          href="#main-content"
          className="sr-only fixed top-3 left-3 z-[100] rounded-xl bg-[hsl(var(--primary))] px-3.5 py-2 text-sm font-medium text-[hsl(var(--primary-foreground))] shadow-[var(--shadow-lg)] focus:not-sr-only focus:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]"
        >
          {t('skipToContent')}
        </a>

        {/* Floating Soft-UI Glass Header (inspired by Vercel & Cloudflare editions) */}
        <div className="sticky top-3 z-40 mx-auto w-full max-w-6xl px-3 sm:px-6">
          <header className="shn-glass-surface flex h-15 items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border)/0.85)] bg-[hsl(var(--card)/0.82)] px-3.5 shadow-[var(--shadow-lg)] backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-200 sm:px-5">
            <div className="flex items-center gap-4 lg:gap-6">
              <Link
                href="/"
                className="group flex shrink-0 items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] focus-visible:outline-none"
              >
                <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-[hsl(var(--primary)/0.1)] shadow-[var(--shadow-sm)] ring-1 ring-[hsl(var(--primary)/0.2)] transition-shadow group-hover:shadow-[var(--shadow-md)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/icon.svg" alt="" aria-hidden="true" className="h-9 w-9" />
                </span>
                <div className="leading-tight">
                  <div className="text-sm font-bold tracking-tight sm:text-[15px]">
                    {t('brandName')}
                  </div>
                  <div className="hidden text-[11px] font-medium text-[hsl(var(--muted-foreground))] sm:block">
                    {t('brandSub')}
                  </div>
                </div>
              </Link>

              <nav
                className="hidden items-center gap-1 rounded-xl bg-[hsl(var(--surface-subtle)/0.75)] p-1 md:flex"
                aria-label={t('navLabel')}
              >
                {navItems.map((item) => {
                  const Icon = item.icon
                  const active = pathname === item.href
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-[color,background-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] focus-visible:outline-none',
                        active
                          ? 'bg-[hsl(var(--card))] font-semibold text-[hsl(var(--primary))] shadow-[var(--shadow-sm)]'
                          : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  )
                })}
              </nav>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={toggleLanguage}
                aria-label={t('switchLang')}
                title={language === 'zh' ? 'Switch to English' : '切换为中文'}
                className="h-9 gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              >
                <Languages className="h-4 w-4" aria-hidden="true" />
                <span>{language === 'zh' ? 'EN' : '中文'}</span>
              </Button>

              <Button
                variant="ghost"
                size="icon"
                onClick={cycleTheme}
                aria-label={`${t('switchTheme')} (${themeLabel})`}
                title={`${t('switchTheme')}: ${themeLabel}`}
                className="rounded-xl text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              >
                {settings.theme === 'dark' ? (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                ) : settings.theme === 'light' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>

              <a
                href="https://github.com/ohengcom/shaking-head-news-google"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('footerGithub')}
                title="GitHub"
                className="hidden h-9 w-9 items-center justify-center rounded-xl text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))] focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] focus-visible:outline-none sm:inline-flex"
              >
                <GitHubIcon className="h-4 w-4" />
              </a>

              {user ? (
                <Link
                  href="/settings"
                  title={user.email || user.displayName || 'Account'}
                  className="rounded-full focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))] focus-visible:outline-none"
                >
                  <Avatar className="h-8 w-8 border border-[hsl(var(--border))] shadow-[var(--shadow-sm)]">
                    <AvatarImage
                      src={user.photoURL || undefined}
                      alt={user.displayName || 'User'}
                    />
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                </Link>
              ) : isConfigured ? (
                <Button variant="outline" size="sm" onClick={() => void signInWithGoogle()}>
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('signInGoogle')}</span>
                </Button>
              ) : null}

              {/* Mobile Native <dialog> Navigation Drawer Trigger */}
              <div className="md:hidden">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={openDrawer}
                  aria-label={t('openMenu')}
                  aria-expanded={drawerOpen}
                  aria-controls={drawerId}
                  className="rounded-xl"
                >
                  <Menu className="h-5 w-5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </header>
        </div>

        {/* Native Top-Layer Modal <dialog> Mobile Navigation Drawer (Modern Web Guidance) */}
        <dialog
          id={drawerId}
          ref={drawerRef}
          aria-label={t('mobileNavLabel')}
          className="shn-mobile-drawer"
          onClose={() => setDrawerOpen(false)}
          onCancel={(event) => {
            if (event.cancelable) {
              event.preventDefault()
              void closeDrawer()
            }
          }}
          onClick={(event) => {
            if (drawerSheetRef.current && !drawerSheetRef.current.contains(event.target as Node)) {
              void closeDrawer()
            }
          }}
        >
          <nav
            ref={drawerSheetRef}
            aria-label={t('mobileNavLabel')}
            className="shn-drawer-sheet flex flex-col border-r border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 text-[hsl(var(--foreground))] shadow-[var(--shadow-lg)]"
          >
            <div className="mb-5 flex items-center justify-between border-b border-[hsl(var(--border))] pb-4">
              <div className="flex items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icon.svg" alt="" aria-hidden="true" className="h-8 w-8 rounded-lg" />
                <div className="leading-tight">
                  <div className="text-sm font-bold">{t('brandName')}</div>
                  <div className="text-[11px] text-[hsl(var(--muted-foreground))]">
                    {t('brandSub')}
                  </div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => void closeDrawer()}
                aria-label={t('closeMenu')}
                autoFocus
                className="rounded-xl"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>

            <ul className="space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon
                const active = pathname === item.href
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => void closeDrawer()}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                        active
                          ? 'bg-[hsl(var(--primary)/0.12)] font-semibold text-[hsl(var(--primary))]'
                          : 'text-[hsl(var(--foreground))] hover:bg-[hsl(var(--accent))]'
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>

            <div className="mt-auto border-t border-[hsl(var(--border))] pt-4 text-xs text-[hsl(var(--muted-foreground))]">
              <p className="leading-relaxed">{t('nonMedicalNotice')}</p>
            </div>
          </nav>
        </dialog>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-3 pt-6 pb-20 focus:outline-none sm:px-6 sm:pt-7"
        >
          <div
            style={{ transform: `rotate(${displayAngle}deg)` }}
            className="shn-reading-stage w-full"
            data-testid="reading-rotation-container"
          >
            {children}
          </div>
        </main>

        {/* Dual-Column Soft-UI Footer with generous bottom clearance for the floating rotation pill */}
        <footer className="mt-auto border-t border-[hsl(var(--border)/0.85)] bg-[hsl(var(--card)/0.65)] backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 pt-6 pb-24 text-xs text-[hsl(var(--muted-foreground))] sm:flex-row sm:px-6">
            <div className="flex flex-col items-center gap-1 text-center sm:items-start sm:text-left">
              <div className="inline-flex flex-wrap items-center justify-center gap-1.5 font-medium text-[hsl(var(--foreground)/0.85)] sm:justify-start">
                <Heart className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                <span>{t('footerMadeWith')}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px] text-[hsl(var(--muted-foreground))]">
                  v{packageJson.version}
                </span>
              </div>
              <p>{t('nonMedicalNotice')}</p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/about"
                className="transition-colors hover:text-[hsl(var(--primary))]"
              >
                {t('navAbout')}
              </Link>
              <Link
                href="/settings"
                className="transition-colors hover:text-[hsl(var(--primary))]"
              >
                {t('navSettings')}
              </Link>
              <a
                href="https://github.com/ohengcom/shaking-head-news-google"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 transition-colors hover:text-[hsl(var(--primary))]"
              >
                <GitHubIcon className="h-3.5 w-3.5" />
                <span>{t('footerGithub')}</span>
              </a>
            </div>
          </div>
        </footer>

        {/* Glassmorphic Floating Rotation Control Capsule */}
        {isReadingPage && (
          <div
            className="shn-glass-surface fixed right-4 bottom-4 left-4 z-40 mx-auto flex max-w-fit items-center gap-1.5 rounded-full border border-[hsl(var(--border)/0.9)] bg-[hsl(var(--card)/0.9)] px-2.5 py-1.5 shadow-[var(--shadow-lg)] backdrop-blur-xl sm:left-auto sm:px-3"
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
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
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
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-[hsl(var(--surface-subtle))] px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-[hsl(var(--foreground))]">
              <span
                aria-hidden="true"
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  effectiveRotationActive
                    ? 'bg-[hsl(var(--primary))] motion-safe:animate-pulse'
                    : 'bg-[hsl(var(--muted-foreground)/0.5)]'
                )}
              />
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
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </DialogTrigger>
              <DialogContent closeLabel={t('closeDialog')}>
                <DialogHeader>
                  <DialogTitle>{t('quickParams')}</DialogTitle>
                  <DialogDescription>{t('nonMedicalNotice')}</DialogDescription>
                </DialogHeader>
                <div className="space-y-5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Label>{t('intervalSec')}</Label>
                      <span className="rounded-md bg-[hsl(var(--muted))] px-2 py-0.5 font-mono text-xs tabular-nums text-[hsl(var(--foreground))]">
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
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Label>{t('maxAngleDeg')}</Label>
                      <span className="rounded-md bg-[hsl(var(--muted))] px-2 py-0.5 font-mono text-xs tabular-nums text-[hsl(var(--foreground))]">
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

            <span className="hidden items-center gap-1.5 border-l border-[hsl(var(--border))] pl-2.5 pr-1 text-xs text-[hsl(var(--muted-foreground))] sm:inline-flex">
              <span>
                {prefersReducedMotion && !settings.overrideReducedMotion
                  ? t('rotationReduced')
                  : effectiveRotationActive
                    ? t('rotationActive')
                    : t('rotationPaused')}
              </span>
              {effectiveRotationActive && (
                <kbd className="rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--surface-subtle))] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[hsl(var(--foreground))]">
                  Space
                </kbd>
              )}
            </span>
          </div>
        )}
      </div>
    </>
  )
}
