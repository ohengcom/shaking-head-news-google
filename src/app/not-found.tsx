'use client'

import Link from 'next/link'
import { Home } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export default function NotFoundPage() {
  const { t } = useI18n()

  return (
    <div className="mx-auto flex max-w-lg flex-1 items-center justify-center py-16">
      <Card className="w-full text-center">
        <CardHeader>
          <p className="font-mono text-4xl font-bold text-[hsl(var(--primary))]">404</p>
          <CardTitle>{t('notFoundTitle')}</CardTitle>
          <CardDescription>{t('notFoundDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/" className={buttonVariants()}>
            <Home className="h-4 w-4" />
            {t('backHome')}
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
