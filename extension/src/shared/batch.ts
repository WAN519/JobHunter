// Pure helpers for batch scraping. Chrome-free so tests can run in happy-dom
// without any global mocking. Chrome glue lives in service-worker/batch-runner.ts.

export interface ListingLike {
  jobId: string
  jdUrl: string
}

const LINKEDIN_JOB_URL_RE = /^https:\/\/www\.linkedin\.com\/jobs\//

export function parseSearchUrls(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => LINKEDIN_JOB_URL_RE.test(line))
}

export function chooseJobsToScrape(
  listings: readonly ListingLike[],
  seenIds: ReadonlySet<string>,
  maxPerBatch: number,
): ListingLike[] {
  const out: ListingLike[] = []
  const localSeen = new Set<string>()
  for (const listing of listings) {
    if (out.length >= maxPerBatch) break
    if (!listing.jobId) continue
    if (seenIds.has(listing.jobId)) continue
    if (localSeen.has(listing.jobId)) continue
    localSeen.add(listing.jobId)
    out.push(listing)
  }
  return out
}