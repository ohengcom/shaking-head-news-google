import type { MetadataRoute } from 'next'

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://shn-news.cloud.run'
  const lastModified = new Date()

  return [
    { url: `${baseUrl}/`, lastModified, changeFrequency: 'hourly', priority: 1.0 },
    { url: `${baseUrl}/stats`, lastModified, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${baseUrl}/settings`, lastModified, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/about`, lastModified, changeFrequency: 'monthly', priority: 0.7 },
  ]
}
