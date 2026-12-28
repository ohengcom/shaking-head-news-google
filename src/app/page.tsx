import { HomeClient } from '@/components/home/home-client'
import { getHomeData } from '@/lib/server/aggregator'
import type { HomeApiResponse } from '@/types/news'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  let initialHomeData: HomeApiResponse | null = null
  try {
    initialHomeData = await getHomeData({ refresh: false })
  } catch {
    initialHomeData = null
  }

  return <HomeClient initialHomeData={initialHomeData} />
}
