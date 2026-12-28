'use client'

import { useRef, useState, type ChangeEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Cloud,
  CloudOff,
  Download,
  LogIn,
  LogOut,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Rss,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react'
import { useAppSettings } from '@/components/app-settings-provider'
import { useAuth } from '@/components/auth-provider'
import { useI18n } from '@/lib/i18n'
import { exportOpmlXml, mergeRssSources, parseOpmlXml } from '@/lib/opml'
import type { FontSize, Language, LayoutMode, RotationMode, ThemeMode } from '@/types/settings'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'

export function SettingsClient() {
  const { t, language } = useI18n()
  const {
    settings,
    updateSettings,
    rssSources,
    setRssSources,
    resetRssSources,
    dailyGoal,
    setDailyGoal,
    reminderEnabled,
    setReminderEnabled,
    prefersReducedMotion,
    isSyncing,
    syncError,
    lastSyncedAt,
    syncNow,
  } = useAppSettings()
  const { isConfigured, user, authError, signInWithGoogle, signOutUser } = useAuth()

  const [newName, setNewName] = useState('')
  const [newUrl, setNewUrl] = useState('')
  const [rssMessage, setRssMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [notifyMessage, setNotifyMessage] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const handleToggleReminder = async (checked: boolean) => {
    setNotifyMessage(null)
    if (!checked) {
      setReminderEnabled(false)
      return
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifyMessage(t('settingsNotifyUnsupported'))
      setReminderEnabled(false)
      return
    }
    if (Notification.permission === 'granted') {
      setReminderEnabled(true)
      return
    }
    try {
      const result = await Notification.requestPermission()
      if (result === 'granted') {
        setReminderEnabled(true)
      } else {
        setReminderEnabled(false)
        setNotifyMessage(t('settingsNotifyDenied'))
      }
    } catch {
      setReminderEnabled(false)
      setNotifyMessage(t('settingsNotifyDenied'))
    }
  }

  const handleAddRss = () => {
    const trimmedUrl = newUrl.trim()
    if (!trimmedUrl) {
      setRssMessage({ kind: 'err', text: t('rssErrEmptyUrl') })
      return
    }
    let parsed: URL
    try {
      parsed = new URL(trimmedUrl)
    } catch {
      setRssMessage({ kind: 'err', text: t('rssErrInvalidUrl') })
      return
    }
    if (parsed.protocol !== 'https:') {
      setRssMessage({ kind: 'err', text: t('rssErrHttpsOnly') })
      return
    }
    const name = newName.trim() || parsed.hostname
    const id = `custom-${Date.now().toString(36)}`
    const { merged, addedCount } = mergeRssSources(rssSources, [
      { id, name, url: parsed.toString(), enabled: true },
    ])
    setRssSources(merged)
    setNewName('')
    setNewUrl('')
    setRssMessage({
      kind: 'ok',
      text: addedCount > 0 ? `${t('rssMsgAdded')}: ${name}` : t('rssMsgDuplicate'),
    })
  }

  const moveSource = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= rssSources.length) return
    const next = [...rssSources]
    const [moved] = next.splice(index, 1)
    if (!moved) return
    next.splice(target, 0, moved)
    setRssSources(next)
  }

  const removeSource = (id: string) => {
    setRssSources(rssSources.filter((s) => s.id !== id))
  }

  const toggleSource = (id: string, enabled: boolean) => {
    setRssSources(rssSources.map((s) => (s.id === id ? { ...s, enabled } : s)))
  }

  const handleOpmlImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const xml = await file.text()
      const imported = parseOpmlXml(xml)
      if (imported.length === 0) {
        setRssMessage({ kind: 'err', text: t('rssErrNoOpml') })
        return
      }
      const { merged, addedCount } = mergeRssSources(rssSources, imported)
      setRssSources(merged)
      setRssMessage({
        kind: 'ok',
        text: `${t('rssMsgOpmlImported')}: ${imported.length} (+${addedCount})`,
      })
    } catch (error: unknown) {
      setRssMessage({
        kind: 'err',
        text:
          error instanceof Error
            ? `${t('rssMsgOpmlFailed')}: ${error.message}`
            : t('rssMsgOpmlFailed'),
      })
    }
  }

  const handleOpmlExport = () => {
    const xml = exportOpmlXml(rssSources)
    const blob = new Blob([xml], { type: 'text/xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `shaking-head-news-${new Date().toISOString().slice(0, 10)}.opml`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    setRssMessage({
      kind: 'ok',
      text: `${t('rssMsgOpmlExported')} (${rssSources.length})`,
    })
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t('settingsTitle')}</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
          {t('settingsSubtitle')}
        </p>
      </div>

      {/* Rotation settings */}
      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </span>
            {t('settingsRotationTitle')}
          </CardTitle>
          <CardDescription>{t('nonMedicalNotice')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-[hsl(var(--surface-subtle)/0.7)] px-4 py-3.5">
            <div>
              <Label htmlFor="rotation-enabled">{t('settingsEnableRotation')}</Label>
              <p className="mt-0.5 text-xs text-[hsl(var(--muted-foreground))]">
                {t('settingsEnableRotationDesc')}
              </p>
            </div>
            <Switch
              id="rotation-enabled"
              checked={settings.rotationEnabled}
              onCheckedChange={(checked) => updateSettings({ rotationEnabled: checked })}
            />
          </div>

          {prefersReducedMotion && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
              <span className="text-amber-900 dark:text-amber-200">
                {t('settingsReducedNotice')}
              </span>
              <div className="flex items-center gap-2">
                <Label htmlFor="override-reduced" className="text-xs">
                  {t('settingsOverrideReduced')}
                </Label>
                <Switch
                  id="override-reduced"
                  checked={settings.overrideReducedMotion}
                  onCheckedChange={(checked) => updateSettings({ overrideReducedMotion: checked })}
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label>{t('settingsRotationMode')}</Label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: 'swing', label: t('settingsModeSwing') },
                  { value: 'tilt', label: t('settingsModeTilt') },
                ] as Array<{ value: RotationMode; label: string }>
              ).map((option) => (
                <Button
                  key={option.value}
                  variant={settings.rotationMode === option.value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => updateSettings({ rotationMode: option.value })}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Label>{t('intervalSec')}</Label>
                <span className="rounded-md bg-[hsl(var(--surface-subtle))] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-[hsl(var(--foreground))]">
                  {settings.rotationInterval} {t('secondsUnit')}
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
                <span className="rounded-md bg-[hsl(var(--surface-subtle))] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-[hsl(var(--foreground))]">
                  {settings.maxAngle.toFixed(1)}° ({t('angleCapHint')})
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

          <div className="space-y-2.5 border-t border-[hsl(var(--border))] pt-4">
            <div className="flex items-center justify-between">
              <Label>{t('settingsDailyGoal')}</Label>
              <span className="rounded-md bg-[hsl(var(--surface-subtle))] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-[hsl(var(--foreground))]">
                {dailyGoal} {t('settingsGoalUnit')}
              </span>
            </div>
            <Slider
              min={5}
              max={100}
              step={5}
              value={[dailyGoal]}
              onValueChange={([value]) => {
                if (typeof value === 'number') setDailyGoal(value)
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl bg-[hsl(var(--surface-subtle)/0.7)] px-4 py-3.5">
            <div>
              <Label htmlFor="desktop-reminder" className="inline-flex items-center gap-1.5">
                <Bell className="h-3.5 w-3.5 text-[hsl(var(--primary))]" aria-hidden="true" />
                {t('settingsDesktopReminder')}
              </Label>
              <p className="mt-0.5 text-xs text-[hsl(var(--muted-foreground))]">
                {t('settingsDesktopReminderDesc')}
              </p>
              {notifyMessage && (
                <p className="mt-1 text-xs text-[hsl(var(--destructive))]">{notifyMessage}</p>
              )}
            </div>
            <Switch
              id="desktop-reminder"
              checked={reminderEnabled}
              onCheckedChange={(checked) => void handleToggleReminder(checked)}
            />
          </div>
        </CardContent>
      </Card>

      {/* Appearance & Reading */}
      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--secondary)/0.12)] text-[hsl(var(--secondary))]">
              <Palette className="h-4 w-4" aria-hidden="true" />
            </span>
            {t('settingsAppearanceTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>{t('settingsThemeLabel')}</Label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: 'light', label: t('themeLight') },
                  { value: 'dark', label: t('themeDark') },
                  { value: 'system', label: t('themeSystem') },
                ] as Array<{ value: ThemeMode; label: string }>
              ).map((option) => (
                <Button
                  key={option.value}
                  variant={settings.theme === option.value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => updateSettings({ theme: option.value })}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t('settingsLangLabel')}</Label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: 'zh', label: '简体中文' },
                  { value: 'en', label: 'English' },
                ] as Array<{ value: Language; label: string }>
              ).map((option) => (
                <Button
                  key={option.value}
                  variant={settings.language === option.value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => updateSettings({ language: option.value })}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t('settingsFontLabel')}</Label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: 'small', label: t('fontSmall') },
                  { value: 'medium', label: t('fontMedium') },
                  { value: 'large', label: t('fontLarge') },
                  { value: 'xlarge', label: t('fontXlarge') },
                ] as Array<{ value: FontSize; label: string }>
              ).map((option) => (
                <Button
                  key={option.value}
                  variant={settings.fontSize === option.value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => updateSettings({ fontSize: option.value })}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t('settingsDensityLabel')}</Label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: 'comfortable', label: t('densityComfortable') },
                  { value: 'compact', label: t('densityCompact') },
                ] as Array<{ value: LayoutMode; label: string }>
              ).map((option) => (
                <Button
                  key={option.value}
                  variant={settings.layoutMode === option.value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => updateSettings({ layoutMode: option.value })}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* RSS Management & OPML */}
      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                  <Rss className="h-4 w-4" aria-hidden="true" />
                </span>
                {t('settingsRssTitle')}
              </CardTitle>
              <CardDescription className="mt-1">{t('settingsRssDesc')}</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".opml,.xml,text/xml,application/xml"
                className="hidden"
                onChange={(e) => void handleOpmlImport(e)}
              />
              <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {t('importOpml')}
              </Button>
              <Button variant="outline" size="sm" onClick={handleOpmlExport}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('exportOpml')}
              </Button>
              <Button variant="ghost" size="sm" onClick={resetRssSources}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t('resetDefaults')}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-[180px_1fr_auto]">
            <Input
              placeholder={t('rssNamePlaceholder')}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <Input
              placeholder="https://example.com/rss.xml"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
            />
            <Button onClick={handleAddRss}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('rssAddButton')}
            </Button>
          </div>

          {rssMessage && (
            <p
              role="status"
              className={
                rssMessage.kind === 'ok'
                  ? 'text-xs font-medium text-[hsl(var(--primary))]'
                  : 'text-xs font-medium text-[hsl(var(--destructive))]'
              }
            >
              {rssMessage.text}
            </p>
          )}

          <div className="space-y-2.5">
            {rssSources.map((source, index) => (
              <div
                key={source.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border)/0.85)] bg-[hsl(var(--background)/0.55)] px-4 py-3 transition-colors hover:border-[hsl(var(--primary)/0.4)] hover:bg-[hsl(var(--card))]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Switch
                    checked={source.enabled}
                    onCheckedChange={(checked) => toggleSource(source.id, checked)}
                    aria-label={`${t('enableSourcePrefix')} ${source.name}`}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{source.name}</div>
                    <div className="truncate text-xs text-[hsl(var(--muted-foreground))]">
                      {source.url}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-lg"
                    disabled={index === 0}
                    onClick={() => moveSource(index, -1)}
                    aria-label={t('moveUp')}
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-lg"
                    disabled={index === rssSources.length - 1}
                    onClick={() => moveSource(index, 1)}
                    aria-label={t('moveDown')}
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-lg text-[hsl(var(--destructive))]"
                    onClick={() => removeSource(source.id)}
                    aria-label={t('remove')}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Firebase Account & Cloud Sync */}
      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                  {isConfigured ? (
                    <Cloud className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <CloudOff className="h-4 w-4 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
                  )}
                </span>
                {t('settingsCloudTitle')}
              </CardTitle>
              <CardDescription className="mt-1">
                {isConfigured ? t('cloudMode') : t('guestMode')}
              </CardDescription>
            </div>
            <Badge variant={isConfigured ? 'default' : 'secondary'}>
              {isConfigured ? 'Firebase Auth + Firestore' : 'Local Only'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!isConfigured ? (
            <p className="rounded-2xl bg-[hsl(var(--surface-subtle))] p-4 text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
              {t('settingsGuestBanner')}
            </p>
          ) : !user ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[hsl(var(--surface-subtle))] p-4">
              <p className="text-sm text-[hsl(var(--muted-foreground))]">
                {t('settingsSignInHint')}
              </p>
              <Button onClick={() => void signInWithGoogle()}>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {t('signInGoogle')}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[hsl(var(--surface-subtle))] p-4">
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10 border border-[hsl(var(--border))] shadow-[var(--shadow-sm)]">
                    <AvatarImage
                      src={user.photoURL || undefined}
                      alt={user.displayName || 'User'}
                    />
                    <AvatarFallback>{user.email?.[0]?.toUpperCase() || 'G'}</AvatarFallback>
                  </Avatar>
                  <div>
                    <div className="font-medium">
                      {user.displayName || t('googleUserFallback')}
                    </div>
                    <div className="text-xs text-[hsl(var(--muted-foreground))]">{user.email}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void syncNow()}
                    disabled={isSyncing}
                  >
                    <RefreshCw
                      className={
                        isSyncing ? 'h-3.5 w-3.5 motion-safe:animate-spin' : 'h-3.5 w-3.5'
                      }
                      aria-hidden="true"
                    />
                    {isSyncing ? t('syncing') : t('syncNow')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void signOutUser()}>
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('signOut')}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                {t('lastSync')}:{' '}
                {lastSyncedAt
                  ? new Date(lastSyncedAt).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US')
                  : t('neverSynced')}
              </p>
            </div>
          )}

          {(authError || syncError) && (
            <p
              role="alert"
              className="rounded-xl bg-[hsl(var(--destructive)/0.1)] px-3.5 py-2.5 text-xs font-medium text-[hsl(var(--destructive))]"
            >
              {authError || syncError}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
