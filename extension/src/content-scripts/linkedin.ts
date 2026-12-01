// LinkedIn DOM scraper. Runs at document_idle on /jobs/* per manifest.
// Handles both the standalone JD page (/jobs/view/<id>) and the split-view
// (/jobs/search|collections/?currentJobId=<id>), where clicking a job swaps
// the detail pane and updates the URL without a full reload.

import { extractJdDetail, extractJobIdFromUrl } from '../shared/scrape/jd-detail'
import { extractSearchListings } from '../shared/scrape/search-list'
import type { ExtensionMessage } from '../shared/types'

// LinkedIn streams the description body in ~1-3s after the pane appears, so an
// early scrape catches only the "About the job" header. Require a substantial
// description before accepting (and locking) a JD; otherwise keep retrying.
const MIN_DESCRIPTION_LEN = 200

let lastJobIdScraped: string | null = null
let lastListingCount = 0

function send(msg: ExtensionMessage) {
  chrome.runtime
    .sendMessage(msg)
    .catch((e) => console.warn('[JobHunter] sendMessage failed', e))
}

function scrapeJdIfPresent() {
  // A jobId can come from the path (/jobs/view/<id>) or the split-view query
  // param (?currentJobId=<id>). The detail pane DOM is the same in both.
  const jobId = extractJobIdFromUrl(location.href)
  if (!jobId || jobId === lastJobIdScraped) return
  const jd = extractJdDetail(document, location.href)
  if (jd && jd.description.length >= MIN_DESCRIPTION_LEN) {
    lastJobIdScraped = jd.jobId
    send({ type: 'JD_DETAIL_SCRAPED', payload: jd })
    console.log('[JobHunter] scraped JD', jd.jobId, '—', jd.title)
  }
  // Header-only (description still loading): don't lock — retry next tick.
}

function isSearchPage(): boolean {
  return /\/jobs\/(?:search|collections)/.test(location.href)
}

// The job results list is lazy-loaded (LinkedIn renders only ~7 cards until
// you scroll). Auto-scroll the list container so every page of results loads;
// the poll below then captures the growing set. Walks up from a card to its
// nearest scrollable ancestor since the list scrolls independently of window.
function autoScrollSearchList() {
  if (!isSearchPage()) return
  // Only auto-scroll batch windows (opened by the batch runner with a
  // #jh-batch marker), never a tab the user is browsing themselves.
  if (!location.hash.toLowerCase().includes('jh-batch')) return
  const card = document.querySelector(
    '[data-job-id], li[data-occludable-job-id]',
  )
  let el = card?.parentElement ?? null
  while (el && el !== document.body) {
    const oy = getComputedStyle(el).overflowY
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 40) {
      el.scrollTop = el.scrollHeight
      return
    }
    el = el.parentElement
  }
  // No inner scroller found — fall back to scrolling the page itself.
  const doc = document.scrollingElement ?? document.documentElement
  doc.scrollTop = doc.scrollHeight
}

function scrapeListingsIfSearch() {
  if (!isSearchPage()) return
  const listings = extractSearchListings(document)
  if (listings.length === 0 || listings.length === lastListingCount) return
  lastListingCount = listings.length
  send({ type: 'SEARCH_LISTINGS_SCRAPED', payload: listings })
  console.log('[JobHunter] scraped', listings.length, 'search listings')
}

function scrapeAndSend() {
  scrapeJdIfPresent()
  autoScrollSearchList()
  scrapeListingsIfSearch()
}

// Poll every 700ms. This (a) picks up the late-loading JD description, (b)
// handles SPA navigation in the split-view, and (c) progressively scrolls the
// search list so lazily-loaded results get captured. The lastJobIdScraped /
// lastListingCount guards keep each tick idempotent.
scrapeAndSend()
setInterval(scrapeAndSend, 700)