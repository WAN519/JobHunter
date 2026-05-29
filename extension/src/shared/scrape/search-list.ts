import type { ScrapedListing } from '../types'
import {
  SEARCH_SELECTORS,
  querySelectorAllChain,
  querySelectorChain,
} from './selectors'

function textOrEmpty(el: Element | null): string {
  return el?.textContent?.trim().replace(/\s+/g, ' ') ?? ''
}

function jobIdFromCard(card: Element): string | null {
  return (
    card.getAttribute('data-job-id') ||
    card.getAttribute('data-occludable-job-id') ||
    null
  )
}

function extractFromCard(card: Element): ScrapedListing | null {
  const jobId = jobIdFromCard(card)
  if (!jobId) return null

  const title = textOrEmpty(querySelectorChain(card, SEARCH_SELECTORS.cardTitle))
  if (!title) return null

  return {
    jobId,
    jdUrl: `https://www.linkedin.com/jobs/view/${jobId}/`,
    title,
    company: textOrEmpty(querySelectorChain(card, SEARCH_SELECTORS.cardCompany)),
    location: textOrEmpty(
      querySelectorChain(card, SEARCH_SELECTORS.cardLocation),
    ),
  }
}

export function extractSearchListings(doc: Document = document): ScrapedListing[] {
  const cards = querySelectorAllChain(doc, SEARCH_SELECTORS.cards)
  const seen = new Set<string>()
  const out: ScrapedListing[] = []
  for (const card of cards) {
    const listing = extractFromCard(card)
    if (listing && !seen.has(listing.jobId)) {
      seen.add(listing.jobId)
      out.push(listing)
    }
  }
  return out
}