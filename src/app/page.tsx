import { NeckLabStage } from '@/components/lab/neck-lab-stage'
import { getBriefData } from '@/lib/server/aggregator'
import type { BriefApiResponse } from '@/types/news'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const [zhRes, enRes] = await Promise.allSettled([
    getBriefData('zh', { refresh: false }),
    getBriefData('en', { refresh: false }),
  ])

  const initialZhBrief: BriefApiResponse | null =
    zhRes.status === 'fulfilled' ? zhRes.value : null
  const initialEnBrief: BriefApiResponse | null =
    enRes.status === 'fulfilled' ? enRes.value : null

  return <NeckLabStage initialZhBrief={initialZhBrief} initialEnBrief={initialEnBrief} />
}
