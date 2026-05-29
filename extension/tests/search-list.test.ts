import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { beforeEach, describe, expect, it } from 'vitest'

import { extractSearchListings } from '../src/shared/scrape/search-list'

const FIXTURE = readFileSync(
  join(__dirname, 'fixtures/linkedin-search.html'),
  'utf-8',
)

describe('extractSearchListings', () => {
  beforeEach(() => {
    document.body.innerHTML = FIXTURE
  })

  it('extracts each card with id, title, company, location', () => {
    const results = extractSearchListings(document)
    expect(results).toHaveLength(2)

    expect(results[0]).toEqual({
      jobId: '3987654321',
      jdUrl: 'https://www.linkedin.com/jobs/view/3987654321/',
      title: 'AI Engineer',
      company: 'Anthropic',
      location: 'San Francisco, CA',
    })

    expect(results[1]).toMatchObject({
      jobId: '3987654322',
      title: 'Agent Engineer (LLM)',
      company: 'OpenAI',
      location: 'Remote',
    })
  })

  it('dedupes cards with the same jobId', () => {
    const results = extractSearchListings(document)
    const ids = results.map((r) => r.jobId)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('skips cards missing data-job-id', () => {
    const results = extractSearchListings(document)
    // The fixture has 4 <li>s; only 2 distinct ids should survive.
    expect(results).toHaveLength(2)
  })

  it('returns empty array on empty DOM', () => {
    document.body.innerHTML = '<div></div>'
    expect(extractSearchListings(document)).toEqual([])
  })
})