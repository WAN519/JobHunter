// jobright.ai scraper. Job detail lives at /jobs/info/<id> (a React SPA — the
// title/company/body stream in ~3-4s after navigation, and switching jobs is a
// soft URL change). Scraped JDs flow through the same JD_DETAIL_SCRAPED path as
// LinkedIn, so background.ts auto-evaluates them as the user browses.

import { extractJobrightDescription } from '../shared/scrape/jobright'
import type { ExtensionMessage, ScrapedJD } from '../shared/types'

const MIN_DESCRIPTION_LEN = 200
const JOB_ID_RE = /\/jobs\/info\/([^/?#]+)/

let lastJobIdScraped: string | null = null

function send(msg: ExtensionMessage) {
  chrome.runtime
    .sendMessage(msg)
    .catch((e) => console.warn('[JobHunter] sendMessage failed', e))
}

function text(el: Element | null): string {
  return el?.textContent?.trim().replace(/\s+/g, ' ') ?? ''
}

function jobIdFromUrl(url: string): string | null {
  const m = url.match(JOB_ID_RE)
  return m ? m[1] : null
}

function extractJd(url: string): ScrapedJD | null {
  const jobId = jobIdFromUrl(url)
  if (!jobId) return null

  const title = text(document.querySelector('h1'))
  // h2 is "<Company> · <posted>" — keep the part before the bullet.
  const company = text(document.querySelector('h2')).split('·')[0].trim()
  const description = extractJobrightDescription(document)

  if (!title || description.length < MIN_DESCRIPTION_LEN) return null

  return {
    jobId,
    jdUrl: url,
    title,
    company,
    location: '',
    description,
    scrapedAt: new Date().toISOString(),
  }
}

function scrapeIfReady() {
  const jobId = jobIdFromUrl(location.href)
  if (!jobId || jobId === lastJobIdScraped) return
  const jd = extractJd(location.href)
  if (jd) {
    lastJobIdScraped = jd.jobId
    send({ type: 'JD_DETAIL_SCRAPED', payload: jd })
    console.log('[JobHunter] scraped jobright JD', jd.jobId, '—', jd.title)
  }
  // Not ready yet (content still streaming): retry on the next tick.
}

// Poll: handles the delayed render and SPA navigation between jobs. The
// lastJobIdScraped guard keeps it idempotent once a job is captured.
scrapeIfReady()
setInterval(scrapeIfReady, 700)