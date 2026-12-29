import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '@fontsource-variable/noto-sans/wght.css'
import '@fontsource-variable/noto-sans-sc/wght.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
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
    { media: '(prefers-color-scheme: light)', color: '#f7f5ef' },
    { media: '(prefers-color-scheme: dark)', color: '#121519' },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL('https://shn-news.cloud.run'),
  title: 'Shaking Head News · 摇头新闻 Desktop Neck Lab',
  description:
    '面向桌面固定显示器的 3 分钟循证颈眼微休息实验室：视觉靶点引导慢转头与深层颈肌激活，停稳后阅读每日 60s / BBC 简报，收尾 20 秒真离屏远眺。',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon.svg',
  },
  other: {
    'text-scale': 'scale',
  },
  openGraph: {
    type: 'website',
    url: 'https://shn-news.cloud.run',
    title: 'Shaking Head News · Desktop Neck Lab',
    description:
      'Give your neck a 3-minute evidence-based desk break with settled daily brief reading and a 20-second eyes-off-screen far gaze.',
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
