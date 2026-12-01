import type { ScrapedJD } from '../types'
import { JD_SELECTORS, querySelectorChain } from './selectors'

const JOB_ID_RE = /\/jobs\/(?:view|collections\/[^/]+)\/(\d+)/
// Split-view: /jobs/search/?currentJobId=123, /jobs/collections/recommended/?currentJobId=123
const CURRENT_JOB_ID_RE = /[?&]currentJobId=(\d+)/

export function extractJobIdFromUrl(url: string): string | null {
  const m = url.match(JOB_ID_RE)
  if (m) return m[1]
  const c = url.match(CURRENT_JOB_ID_RE)
  return c ? c[1] : null
}

function textOrEmpty(el: Element | null): string {
  return el?.textContent?.trim().replace(/\s+/g, ' ') ?? ''
}

export function extractJdDetail(
  doc: Document = document,
  url: string = typeof window !== 'undefined' ? window.location.href : '',
): ScrapedJD | null {
  const jobId = extractJobIdFromUrl(url)
  if (!jobId) return null

  const title = textOrEmpty(querySelectorChain(doc, JD_SELECTORS.title))
  const company = textOrEmpty(querySelectorChain(doc, JD_SELECTORS.company))
  const location = textOrEmpty(querySelectorChain(doc, JD_SELECTORS.location))
  const description = textOrEmpty(
    querySelectorChain(doc, JD_SELECTORS.description),
  )

  // Title + description are the minimum signal needed downstream.
  if (!title || !description) return null

  return {
    jobId,
    jdUrl: url,
    title,
    company,
    location,
    description,
    scrapedAt: new Date().toISOString(),
  }
}