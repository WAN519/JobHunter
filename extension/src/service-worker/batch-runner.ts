import { evaluate } from '../shared/api'
import {
  chooseJobsToScrape,
  paginatedSearchUrls,
  type ListingLike,
} from '../shared/batch'
import { loadSettings } from '../shared/settings'
import type {
  BatchRunResult,
  Profile,
  ScrapedJD,
  ScrapedListing,
} from '../shared/types'

const SEEN_PREFIX = 'seen:'
const LISTING_PREFIX = 'listing:'
const JD_PREFIX = 'jd:'
const RESULT_PREFIX = 'result:'

let inFlight = false

export async function runBatchScrape(): Promise<BatchRunResult> {
  if (inFlight) {
    return {
      searchUrlsScraped: 0,
      newJdsOpened: 0,
      jobsEvaluated: 0,
      jobsPassed: 0,
      errors: ['batch already running'],
    }
  }
  inFlight = true
  try {
    const result = await doRun()
    await chrome.storage.local.set({
      last_batch: { ...result, at: new Date().toISOString() },
    })
    return result
  } finally {
    inFlight = false
  }
}

const BATCH_MARKER = '#jh-batch'

// Tag a URL so the content script knows it's a batch page (enables
// auto-scroll). Skip if the URL already has a fragment.
function withMarker(url: string): string {
  return url.includes('#') ? url : url + BATCH_MARKER
}

async function doRun(): Promise<BatchRunResult> {
  const settings = await loadSettings()
  const errors: string[] = []

  if (settings.searchUrls.length === 0) {
    return {
      searchUrlsScraped: 0,
      newJdsOpened: 0,
      jobsEvaluated: 0,
      jobsPassed: 0,
      errors: ['no search URLs configured'],
    }
  }

  // Phase 1: visit each search URL — paginated via &start=0,25,50,... so we
  // cover many results without depending on scroll-loading a single page in a
  // background tab (LinkedIn under-renders hidden tabs). Pages scale with the
  // batch size; the content script still auto-scrolls each page for a few more.
  const pages = Math.min(10, Math.max(1, Math.ceil(settings.maxJobsPerBatch / 12)))
  const searchDwellMs = Math.max(settings.tabDwellMs, 8000)
  for (const url of settings.searchUrls) {
    for (const pageUrl of paginatedSearchUrls(url, pages)) {
      try {
        await openBackgroundTab(withMarker(pageUrl), searchDwellMs)
      } catch (e) {
        errors.push(`search ${pageUrl}: ${stringifyErr(e)}`)
      }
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

  // Phase 3: open each JD tab. We mark jobs `seen` only AFTER a successful
  // evaluation (in evaluateScraped) — not here — so a job whose description
  // failed to load in time isn't burned and gets retried on the next run.
  // Background tabs load + lazy-render the JD description slower than a
  // foreground tab, and the scraper needs the full body (MIN_DESCRIPTION_LEN)
  // before it stores jd:<id>. Give each JD at least 9s or many get closed
  // before their description arrives and then can't be evaluated.
  // LinkedIn rate-limits rapid job-page loads (the first loads, the rest come
  // back empty), so space the JDs out: load one, then idle before the next so
  // the limiter resets. Slow on purpose — keep Max jobs/batch small.
  const jdDwellMs = Math.max(settings.tabDwellMs, 9000)
  const JD_GAP_MS = 12000
  let opened = 0
  for (let i = 0; i < toScrape.length; i++) {
    const listing = toScrape[i]
    try {
      await openBackgroundTab(withMarker(listing.jdUrl), jdDwellMs)
      opened += 1
    } catch (e) {
      errors.push(`jd ${listing.jobId}: ${stringifyErr(e)}`)
    }
    if (i < toScrape.length - 1) await sleep(JD_GAP_MS)
  }

  // Phase 4: auto-evaluate the freshly scraped JDs (analyzer-only — cheap
  // Haiku pass) so passing jobs surface in Matches without manual clicks.
  // Full Sonnet tailoring runs later, on demand, for jobs the user picks.
  const { evaluated, passed } = await evaluateScraped(toScrape, errors)

  return {
    searchUrlsScraped: settings.searchUrls.length,
    newJdsOpened: opened,
    jobsEvaluated: evaluated,
    jobsPassed: passed,
    errors,
  }
}

async function evaluateScraped(
  toScrape: ListingLike[],
  errors: string[],
): Promise<{ evaluated: number; passed: number }> {
  const profile = (await chrome.storage.local.get('profile')).profile as
    | Profile
    | undefined
  if (!profile) {
    errors.push('skipped evaluation: no profile (complete onboarding first)')
    return { evaluated: 0, passed: 0 }
  }

  let evaluated = 0
  let passed = 0
  for (const listing of toScrape) {
    const jdKey = `${JD_PREFIX}${listing.jobId}`
    const resultKey = `${RESULT_PREFIX}${listing.jobId}`
    const seenKey = `${SEEN_PREFIX}${listing.jobId}`
    const stored = await chrome.storage.local.get([jdKey, resultKey])
    const jd = stored[jdKey] as ScrapedJD | undefined
    if (stored[resultKey]) {
      await chrome.storage.local.set({ [seenKey]: true }) // already done
      continue
    }
    if (!jd?.description) continue // tab failed to scrape — leave unseen, retry

    try {
      const result = await evaluate(jd.description, profile, false, true)
      // Mark seen only on success so failures retry on the next run.
      await chrome.storage.local.set({ [resultKey]: result, [seenKey]: true })
      evaluated += 1
      if (result.status === 'passed') passed += 1
    } catch (e) {
      errors.push(`eval ${listing.jobId}: ${stringifyErr(e)}`)
    }
  }
  return { evaluated, passed }
}

async function openBackgroundTab(url: string, dwellMs: number): Promise<void> {
  // Use an UNFOCUSED WINDOW, not a background tab. LinkedIn defers loading
  // page content while document.hidden is true, so a hidden background tab
  // never renders the JD body and nothing can be scraped. An unfocused window
  // stays 'visible' per the Page Visibility API, so content loads normally —
  // without stealing focus from whatever the user is doing.
  const win = await chrome.windows.create({
    url,
    focused: false,
    width: 1000,
    height: 800,
  })
  try {
    await sleep(dwellMs)
  } finally {
    if (win?.id != null) {
      try {
        await chrome.windows.remove(win.id)
      } catch {
        // window may already be closed; ignore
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
