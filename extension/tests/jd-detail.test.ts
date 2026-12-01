import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { beforeEach, describe, expect, it } from 'vitest'

import {
  extractJdDetail,
  extractJobIdFromUrl,
} from '../src/shared/scrape/jd-detail'

const FIXTURE = readFileSync(
  join(__dirname, 'fixtures/linkedin-jd.html'),
  'utf-8',
)

describe('extractJobIdFromUrl', () => {
  it('extracts id from /jobs/view/<id>', () => {
    expect(extractJobIdFromUrl('https://www.linkedin.com/jobs/view/3987654321/')).toBe(
      '3987654321',
    )
  })

  it('extracts id with trailing query string', () => {
    expect(
      extractJobIdFromUrl(
        'https://www.linkedin.com/jobs/view/123456?utm=foo&bar=baz',
      ),
    ).toBe('123456')
  })

  it('extracts id from collections page', () => {
    expect(
      extractJobIdFromUrl(
        'https://www.linkedin.com/jobs/collections/recommended/987654321/',
      ),
    ).toBe('987654321')
  })

  it('extracts id from split-view search URL (currentJobId)', () => {
    expect(
      extractJobIdFromUrl(
        'https://www.linkedin.com/jobs/search/?currentJobId=4012345678&keywords=ai',
      ),
    ).toBe('4012345678')
  })

  it('extracts id from split-view collections URL (currentJobId)', () => {
    expect(
      extractJobIdFromUrl(
        'https://www.linkedin.com/jobs/collections/recommended/?currentJobId=555&foo=bar',
      ),
    ).toBe('555')
  })

  it('returns null for unrelated URLs', () => {
    expect(extractJobIdFromUrl('https://www.linkedin.com/feed/')).toBeNull()
    expect(extractJobIdFromUrl('https://example.com/jobs/view/123')).toMatch(
      /^\d+$/,
    )
  })
})

describe('extractJdDetail', () => {
  beforeEach(() => {
    document.body.innerHTML = FIXTURE
  })

  it('returns ScrapedJD with all fields populated', () => {
    const result = extractJdDetail(
      document,
      'https://www.linkedin.com/jobs/view/3987654321/',
    )
    expect(result).not.toBeNull()
    expect(result!.jobId).toBe('3987654321')
    expect(result!.title).toBe('Senior AI Engineer')
    expect(result!.company).toBe('Anthropic')
    expect(result!.location).toBe('San Francisco, CA')
    expect(result!.description).toContain('LangGraph')
    expect(result!.description).toContain('Anthropic API')
    expect(result!.scrapedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('returns null when URL has no jobId', () => {
    expect(
      extractJdDetail(document, 'https://www.linkedin.com/feed/'),
    ).toBeNull()
  })

  it('returns null when title is missing', () => {
    document.body.innerHTML = '<div id="job-details">body only</div>'
    expect(
      extractJdDetail(document, 'https://www.linkedin.com/jobs/view/1/'),
    ).toBeNull()
  })

  it('returns null when description is missing', () => {
    document.body.innerHTML =
      '<h1 class="job-details-jobs-unified-top-card__job-title">Title only</h1>'
    expect(
      extractJdDetail(document, 'https://www.linkedin.com/jobs/view/1/'),
    ).toBeNull()
  })

  it('collapses whitespace in fields', () => {
    document.body.innerHTML = `
      <h1 class="job-details-jobs-unified-top-card__job-title">  Multi    space\n\ntitle  </h1>
      <div id="job-details">body</div>
    `
    const result = extractJdDetail(
      document,
      'https://www.linkedin.com/jobs/view/1/',
    )
    expect(result!.title).toBe('Multi space title')
  })
})