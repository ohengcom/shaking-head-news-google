'use client'

import Link from 'next/link'
import { AlertTriangle, Home, RefreshCw } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const { t } = useI18n()

  return (
    <div className="mx-auto flex max-w-lg flex-1 items-center justify-center py-16">
      <Card className="w-full text-center">
        <CardHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <CardTitle>{t('errorTitle')}</CardTitle>
          <CardDescription>{t('errorDesc')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap justify-center gap-3">
          <Button onClick={reset}>
            <RefreshCw className="h-4 w-4" />
            {t('retry')}
          </Button>
          <Link href="/" className={buttonVariants({ variant: 'outline' })}>
            <Home className="h-4 w-4" />
            {t('backHome')}
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
