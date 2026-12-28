import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/500.css'
import '@fontsource/manrope/600.css'
import '@fontsource/manrope/700.css'
import '@/app/globals.css'
import {
  buildFirebaseRuntimeConfigFromEnv,
  serializeFirebaseRuntimeConfigScript,
} from '@/lib/firebase-config'
import { ThemeProvider } from '@/components/theme-provider'
import { AuthProvider } from '@/components/auth-provider'
import { AppSettingsProvider } from '@/components/app-settings-provider'
import { AppShell } from '@/components/app-shell'

// Ensure runtime Cloud Run env vars are evaluated per request (no build-time freeze).
export const dynamic = 'force-dynamic'

// Declare color-scheme early in <head> to prevent un-themed flash (Modern Web Guidance).
export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#080d1a' },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL('https://shn-news.cloud.run'),
  title: 'Shaking Head News · 摇头新闻',
  description: '边看新闻，边用轻微页面旋转打断固定阅读姿势（非医疗工具 · Google Cloud 版）',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon.svg',
  },
  openGraph: {
    type: 'website',
    url: 'https://shn-news.cloud.run',
    title: 'Shaking Head News · 摇头新闻',
    description: '边看每日简报、热榜、AI/IT 资讯与个人 RSS，边用轻微页面旋转提醒打断久坐姿势。',
    siteName: 'Shaking Head News',
  },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const runtimeConfig = buildFirebaseRuntimeConfigFromEnv(process.env)
  const runtimeConfigScript = serializeFirebaseRuntimeConfigScript(runtimeConfig)

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="antialiased">
        <script
          id="firebase-runtime-config"
          dangerouslySetInnerHTML={{ __html: runtimeConfigScript }}
        />
        <ThemeProvider>
          <AuthProvider>
            <AppSettingsProvider>
              <AppShell>{children}</AppShell>
            </AppSettingsProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
