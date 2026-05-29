export interface ScrapedJD {
  jobId: string
  jdUrl: string
  title: string
  company: string
  location: string
  description: string
  scrapedAt: string
}

export interface ScrapedListing {
  jobId: string
  jdUrl: string
  title: string
  company: string
  location: string
}

export type ExtensionMessage =
  | { type: 'JD_DETAIL_SCRAPED'; payload: ScrapedJD }
  | { type: 'SEARCH_LISTINGS_SCRAPED'; payload: ScrapedListing[] }