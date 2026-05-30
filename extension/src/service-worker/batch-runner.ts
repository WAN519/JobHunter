import { chooseJobsToScrape, type ListingLike } from '../shared/batch'
import { loadSettings } from '../shared/settings'
import type { BatchRunResult, ScrapedListing } from '../shared/types'

const SEEN_PREFIX = 'seen:'
const LISTING_PREFIX = 'listing:'

let inFlight = false

export async function runBatchScrape(): Promise<BatchRunResult> {
  if (inFlight) {
    return {
      searchUrlsScraped: 0,
      newJdsOpened: 0,
      errors: ['batch already running'],
    }
  }
  inFlight = true
  try {
    return await doRun()
  } finally {
    inFlight = false
  }
}

async function doRun(): Promise<BatchRunResult> {
  const settings = await loadSettings()
  const errors: string[] = []

  if (settings.searchUrls.length === 0) {
    return {
      searchUrlsScraped: 0,
      newJdsOpened: 0,
      errors: ['no search URLs configured'],
    }
  }

  // Phase 1: visit each search URL so the search-page content script can
  // populate listing:<jobId> entries in chrome.storage.local.
  for (const url of settings.searchUrls) {
    try {
      await openBackgroundTab(url, settings.tabDwellMs)
    } catch (e) {
      errors.push(`search ${url}: ${stringifyErr(e)}`)
    }
  }

  // Phase 2: collect listings + seen set; choose new ones to deep-scrape.
  const all = await chrome.storage.local.get(null)
  const seenIds = new Set<string>()
  const listings: ListingLike[] = []
  for (const [key, value] of Object.entries(all)) {
    if (key.startsWith(SEEN_PREFIX)) {
      seenIds.add(key.slice(SEEN_PREFIX.length))
    } else if (key.startsWith(LISTING_PREFIX)) {
      const v = value as ScrapedListing
      if (v?.jobId && v?.jdUrl) listings.push(v)
    }
  }

  const toScrape = chooseJobsToScrape(
    listings,
    seenIds,
    settings.maxJobsPerBatch,
  )

  // Phase 3: open each JD tab. Mark as seen first so a crash mid-batch
  // doesn't re-open everything next run.
  const seenUpdates: Record<string, true> = {}
  for (const listing of toScrape) {
    seenUpdates[`${SEEN_PREFIX}${listing.jobId}`] = true
  }
  await chrome.storage.local.set(seenUpdates)

  let opened = 0
  for (const listing of toScrape) {
    try {
      await openBackgroundTab(listing.jdUrl, settings.tabDwellMs)
      opened += 1
    } catch (e) {
      errors.push(`jd ${listing.jobId}: ${stringifyErr(e)}`)
    }
  }

  return {
    searchUrlsScraped: settings.searchUrls.length,
    newJdsOpened: opened,
    errors,
  }
}

async function openBackgroundTab(url: string, dwellMs: number): Promise<void> {
  const tab = await chrome.tabs.create({ url, active: false })
  try {
    await sleep(dwellMs)
  } finally {
    if (tab.id != null) {
      try {
        await chrome.tabs.remove(tab.id)
      } catch {
        // tab may already be closed by the user; ignore
      }
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function stringifyErr(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
