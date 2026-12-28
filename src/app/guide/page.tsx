import type { Metadata } from 'next'
import { ScienceGuideClient } from '@/components/guide/science-guide-client'

export const metadata: Metadata = {
  title: '科学放松指南 · The Science Behind | Shaking Head News',
  description:
    '基于 Mayo Clinic、Cleveland Clinic、NHS、AOA、OSHA、Cochrane 与 JOSPT 公开权威指南的桌面颈眼微休息依据、禁忌动作与红旗警示。',
}

export default function GuidePage() {
  return <ScienceGuideClient />
}
