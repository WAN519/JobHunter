import { beforeEach, describe, expect, it } from 'vitest'

import { extractJobrightDescription } from '../src/shared/scrape/jobright'

const FILLER = 'Build and evaluate machine learning models for production use. '.repeat(4)

function page(jd: string) {
  document.body.innerHTML = `
    <main>
      <div class="company-detail">
        <h2>H1B Sponsorship</h2><p>${'Sponsored 120 H1B visas last year. '.repeat(8)}</p>
        <h2>Funding</h2><p>${'Series C, $80M raised. '.repeat(8)}</p>
      </div>
      <div class="job-body">${jd}</div>
    </main>`
}

describe('extractJobrightDescription', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('picks the JD block, not the company cards around it', () => {
    page(`<h3>Responsibilities</h3><p>${FILLER}</p><h3>Qualifications</h3><p>${FILLER}</p>`)
    const text = extractJobrightDescription(document)
    expect(text.startsWith('Responsibilities')).toBe(true)
    expect(text).toContain('Qualifications')
    expect(text).not.toContain('H1B')
  })

  it('keeps every section when they sit in sibling blocks', () => {
    page(
      `<section><h3>Responsibilities</h3><p>${FILLER}</p></section>` +
        `<section><h3>Required Qualifications</h3><p>${FILLER}</p></section>` +
        `<section><h3>Preferred Skills</h3><p>${FILLER}</p></section>`,
    )
    const text = extractJobrightDescription(document)
    expect(text).toContain('Responsibilities')
    expect(text).toContain('Preferred Skills')
    expect(text).not.toContain('Funding')
  })

  it('falls back to a detail-class block when no section headings exist', () => {
    document.body.innerHTML = `<div class="job-detail">${FILLER}</div>`
    expect(extractJobrightDescription(document)).toContain('Build and evaluate')
  })
})
