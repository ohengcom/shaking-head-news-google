'use client'

import { ShieldCheck, Sparkles, Cloud } from 'lucide-react'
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
  'Framer Motion (LazyMotion)',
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
      <div className="space-y-3 text-center">
        <Badge variant="default">{t('aboutBadge')}</Badge>
        <h1 className="text-4xl font-bold tracking-tight">{t('aboutTitle')}</h1>
        <p className="mx-auto max-w-2xl text-base text-[hsl(var(--muted-foreground))]">
          {t('aboutLead')}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-[hsl(var(--primary))]" />
              {t('aboutCard1Title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
            {t('aboutCard1Body')}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cloud className="h-4 w-4 text-[hsl(var(--primary))]" />
              {t('aboutCard2Title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
            {t('aboutCard2Body')}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-[hsl(var(--primary))]" />
              {t('aboutCard3Title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-[hsl(var(--muted-foreground))]">
            {t('aboutCard3Body')}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('aboutCompareTitle')}</CardTitle>
          <CardDescription>{t('aboutCompareDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))]">
                <th className="py-2.5 pr-4 font-medium">{t('aboutColDim')}</th>
                <th className="py-2.5 pr-4 font-medium">{t('aboutColV1')}</th>
                <th className="py-2.5 pr-4 font-medium">{t('aboutColV2')}</th>
                <th className="py-2.5 font-medium text-[hsl(var(--primary))]">{t('aboutColV3')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {rows.map((row) => (
                <tr key={row.dim}>
                  <td className="py-2.5 pr-4 font-medium">{row.dim}</td>
                  <td className="py-2.5 pr-4 text-[hsl(var(--muted-foreground))]">{row.v1}</td>
                  <td className="py-2.5 pr-4 text-[hsl(var(--muted-foreground))]">{row.v2}</td>
                  <td className="py-2.5 font-medium">{row.v3}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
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
