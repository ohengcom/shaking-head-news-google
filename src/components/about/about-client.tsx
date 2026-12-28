'use client'

import { Cloud, ShieldCheck, Sparkles } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const GOOGLE_STACK = [
  'Next.js 16.5.3 (App Router + SSR)',
  'React 19.3.1',
  'TypeScript 6.0.3',
  'Tailwind CSS 4.3.5',
  'Google Cloud Run (Node.js 24)',
  'Cloud Firestore (Web SDK + writeBatch + Rules)',
  'Firebase Authentication (Google Sign-In)',
  'fast-xml-parser (processEntities: false)',
  'Pure CSS Compositor Tilt',
  'Native <dialog> Drawer',
  'Radix UI',
  'Vitest',
]

export function AboutClient() {
  const { t, language } = useI18n()

  const rows =
    language === 'zh'
      ? [
          {
            dim: t('aboutRowFramework'),
            v1: 'Next.js 16 App Router',
            v2: 'Vite 8 SPA + Hono',
            v3: 'Next.js 16 Standalone (SSR)',
          },
          {
            dim: t('aboutRowHost'),
            v1: 'Vercel Hobby',
            v2: 'Cloudflare Workers + Assets',
            v3: 'Google Cloud Run (Node 24)',
          },
          {
            dim: t('aboutRowAuth'),
            v1: 'Auth.js v5',
            v2: 'Better Auth',
            v3: 'Firebase Authentication',
          },
          {
            dim: t('aboutRowStorage'),
            v1: 'Upstash Redis',
            v2: 'SQLite Durable Objects + KV',
            v3: 'Cloud Firestore (UID 隔离)',
          },
        ]
      : [
          {
            dim: t('aboutRowFramework'),
            v1: 'Next.js 16 App Router',
            v2: 'Vite 8 SPA + Hono',
            v3: 'Next.js 16 Standalone (SSR)',
          },
          {
            dim: t('aboutRowHost'),
            v1: 'Vercel Hobby',
            v2: 'Cloudflare Workers + Assets',
            v3: 'Google Cloud Run (Node 24)',
          },
          {
            dim: t('aboutRowAuth'),
            v1: 'Auth.js v5',
            v2: 'Better Auth',
            v3: 'Firebase Authentication',
          },
          {
            dim: t('aboutRowStorage'),
            v1: 'Upstash Redis',
            v2: 'SQLite Durable Objects + KV',
            v3: 'Cloud Firestore (UID-scoped)',
          },
        ]

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-[hsl(var(--border)/0.9)] bg-[hsl(var(--card))] px-6 py-8 text-center shadow-[var(--shadow-md)] sm:py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 h-56 w-80 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,hsl(var(--primary)/0.14),transparent_70%)]"
        />
        <div className="relative space-y-3">
          <Badge variant="default" className="px-3 py-1">
            {t('aboutBadge')}
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t('aboutTitle')}</h1>
          <p className="mx-auto max-w-2xl text-base leading-relaxed text-[hsl(var(--muted-foreground))]">
            {t('aboutLead')}
          </p>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="shn-card-lift hover:shadow-[var(--shadow-md)]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5 text-base">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              {t('aboutCard1Title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
            {t('aboutCard1Body')}
          </CardContent>
        </Card>

        <Card className="shn-card-lift hover:shadow-[var(--shadow-md)]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5 text-base">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--secondary)/0.12)] text-[hsl(var(--secondary))]">
                <Cloud className="h-4 w-4" aria-hidden="true" />
              </span>
              {t('aboutCard2Title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
            {t('aboutCard2Body')}
          </CardContent>
        </Card>

        <Card className="shn-card-lift hover:shadow-[var(--shadow-md)]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5 text-base">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              {t('aboutCard3Title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
            {t('aboutCard3Body')}
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader>
          <CardTitle>{t('aboutCompareTitle')}</CardTitle>
          <CardDescription>{t('aboutCompareDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))]">
                <th className="py-3 pr-4 font-medium">{t('aboutColDim')}</th>
                <th className="py-3 pr-4 font-medium">{t('aboutColV1')}</th>
                <th className="py-3 pr-4 font-medium">{t('aboutColV2')}</th>
                <th className="rounded-t-xl bg-[hsl(var(--primary)/0.08)] px-3 py-3 font-semibold text-[hsl(var(--primary))]">
                  {t('aboutColV3')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {rows.map((row) => (
                <tr key={row.dim}>
                  <td className="py-3 pr-4 font-medium">{row.dim}</td>
                  <td className="py-3 pr-4 text-[hsl(var(--muted-foreground))]">{row.v1}</td>
                  <td className="py-3 pr-4 text-[hsl(var(--muted-foreground))]">{row.v2}</td>
                  <td className="bg-[hsl(var(--primary)/0.04)] px-3 py-3 font-medium text-[hsl(var(--foreground))]">
                    {row.v3}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card className="shadow-[var(--shadow-md)]">
        <CardHeader>
          <CardTitle>{t('aboutStackTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {GOOGLE_STACK.map((item) => (
            <Badge key={item} variant="secondary" className="px-3 py-1 text-xs">
              {item}
            </Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
