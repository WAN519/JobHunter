import { describe, expect, it } from 'vitest'

import {
  chooseJobsToScrape,
  paginatedSearchUrls,
  parseSearchUrls,
  type ListingLike,
} from '../src/shared/batch'

describe('paginatedSearchUrls', () => {
  it('sets start=0,25,50 across pages', () => {
    const urls = paginatedSearchUrls(
      'https://www.linkedin.com/jobs/search/?keywords=ai',
      3,
    )
    expect(urls).toHaveLength(3)
    expect(urls[0]).toContain('start=0')
    expect(urls[1]).toContain('start=25')
    expect(urls[2]).toContain('start=50')
    expect(urls[0]).toContain('keywords=ai')
  })

  it('overwrites an existing start param', () => {
    const [first] = paginatedSearchUrls(
      'https://www.linkedin.com/jobs/search/?keywords=ai&start=99',
      1,
    )
    expect(first).toContain('start=0')
    expect(first).not.toContain('start=99')
  })

  it('falls back to the original string when unparseable', () => {
    expect(paginatedSearchUrls('not a url', 3)).toEqual(['not a url'])
  })
})

describe('parseSearchUrls', () => {
  it('returns lines that are LinkedIn job URLs', () => {
    const input = `
      https://www.linkedin.com/jobs/search/?keywords=ai
      https://www.linkedin.com/jobs/view/123
      https://www.linkedin.com/feed/
      not-a-url

      https://www.linkedin.com/jobs/collections/recommended/
    `
    expect(parseSearchUrls(input)).toEqual([
      'https://www.linkedin.com/jobs/search/?keywords=ai',
      'https://www.linkedin.com/jobs/view/123',
      'https://www.linkedin.com/jobs/collections/recommended/',
    ])
  })

  it('returns empty array for blank input', () => {
    expect(parseSearchUrls('')).toEqual([])
    expect(parseSearchUrls('   \n   ')).toEqual([])
  })

  it('trims whitespace around each URL', () => {
    expect(
      parseSearchUrls('   https://www.linkedin.com/jobs/search/?k=ai   '),
    ).toEqual(['https://www.linkedin.com/jobs/search/?k=ai'])
  })

  it('rejects http (non-https) URLs', () => {
    expect(
      parseSearchUrls('http://www.linkedin.com/jobs/search/?k=ai'),
    ).toEqual([])
  })
})

describe('chooseJobsToScrape', () => {
  const listings: ListingLike[] = [
    { jobId: '1', jdUrl: 'u1' },
    { jobId: '2', jdUrl: 'u2' },
    { jobId: '3', jdUrl: 'u3' },
    { jobId: '4', jdUrl: 'u4' },
  ]

  it('skips already-seen jobIds', () => {
    const seen = new Set(['1', '3'])
    expect(chooseJobsToScrape(listings, seen, 10)).toEqual([
      { jobId: '2', jdUrl: 'u2' },
      { jobId: '4', jdUrl: 'u4' },
    ])
  })

  it('caps at maxPerBatch', () => {
    expect(chooseJobsToScrape(listings, new Set(), 2)).toEqual([
      { jobId: '1', jdUrl: 'u1' },
      { jobId: '2', jdUrl: 'u2' },
    ])
  })

  it('returns empty when everything is seen', () => {
    expect(
      chooseJobsToScrape(listings, new Set(['1', '2', '3', '4']), 10),
    ).toEqual([])
  })

  it('dedupes within the same batch even when not yet in seen', () => {
    const dupes: ListingLike[] = [
      { jobId: '1', jdUrl: 'u1' },
      { jobId: '1', jdUrl: 'u1-again' },
      { jobId: '2', jdUrl: 'u2' },
    ]
    expect(chooseJobsToScrape(dupes, new Set(), 10)).toEqual([
      { jobId: '1', jdUrl: 'u1' },
      { jobId: '2', jdUrl: 'u2' },
    ])
  })

  it('skips listings missing jobId', () => {
    const bad: ListingLike[] = [
      { jobId: '', jdUrl: 'empty' },
      { jobId: '1', jdUrl: 'u1' },
    ]
    expect(chooseJobsToScrape(bad, new Set(), 10)).toEqual([
      { jobId: '1', jdUrl: 'u1' },
    ])
  })

  it('returns empty when listings is empty', () => {
    expect(chooseJobsToScrape([], new Set(), 10)).toEqual([])
  })
})