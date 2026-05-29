// LinkedIn DOM scraper. Runs at document_idle on /jobs/* per manifest.
// SPA-aware retry: tries on load, then once more after 1s for late-rendered content.

import { extractJdDetail, extractJobIdFromUrl } from '../shared/scrape/jd-detail'
import { extractSearchListings } from '../shared/scrape/search-list'
import type { ExtensionMessage } from '../shared/types'

let lastJobIdScraped: string | null = null
let lastListingCount = 0

function scrapeAndSend() {
  const url = location.href

  if (/\/jobs\/(?:view|collections\/[^/]+)\//.test(url)) {
    const jobId = extractJobIdFromUrl(url)
    if (jobId && jobId === lastJobIdScraped) return
    const jd = extractJdDetail(document, url)
    if (jd) {
      lastJobIdScraped = jd.jobId
      const msg: ExtensionMessage = { type: 'JD_DETAIL_SCRAPED', payload: jd }
      chrome.runtime
        .sendMessage(msg)
        .catch((e) => console.warn('[JobHunter] sendMessage failed', e))
      console.log('[JobHunter] scraped JD', jd.jobId, '—', jd.title)
    }
    return
  }

  if (/\/jobs\/search/.test(url)) {
    const listings = extractSearchListings(document)
    if (listings.length === 0 || listings.length === lastListingCount) return
    lastListingCount = listings.length
    const msg: ExtensionMessage = {
      type: 'SEARCH_LISTINGS_SCRAPED',
      payload: listings,
    }
    chrome.runtime
      .sendMessage(msg)
      .catch((e) => console.warn('[JobHunter] sendMessage failed', e))
    console.log('[JobHunter] scraped', listings.length, 'search listings')
  }
}

scrapeAndSend()
setTimeout(scrapeAndSend, 1000)