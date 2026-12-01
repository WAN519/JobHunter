import { describe, expect, it } from 'vitest'

import {
  addExample,
  letterToText,
  parseLetter,
  removeExample,
} from '../src/shared/coverLetterExamples'
import type { Profile } from '../src/shared/types'

const PROFILE: Profile = {
  version: '1.0',
  meta: { career_stage: 'intern' },
  basic: { name: 'Jane Doe', email: 'jane@example.com' },
  experiences: [],
}

describe('cover letter examples', () => {
  it('flattens a letter into blank-line-separated paragraphs', () => {
    const text = letterToText({
      company_name: 'Acme',
      role_title: 'QA Engineer',
      opener: 'Opener.',
      body_paragraphs: ['Body one.', '  ', 'Body two.'],
      closer: 'Closer.',
    })
    expect(text).toBe('Opener.\n\nBody one.\n\nBody two.\n\nCloser.')
  })

  it('appends and removes without mutating the input profile', () => {
    const added = addExample(PROFILE, { role_title: 'QA', text: 'A' })
    const twice = addExample(added, { role_title: 'ML', text: 'B' })
    expect(PROFILE.cover_letter_examples).toBeUndefined()
    expect(twice.cover_letter_examples?.map((e) => e.text)).toEqual(['A', 'B'])
    expect(removeExample(twice, 0).cover_letter_examples).toEqual([
      { role_title: 'ML', text: 'B' },
    ])
  })
})

describe('parseLetter', () => {
  it('pulls role, company, and body out of an exported letter', () => {
    const raw = [
      'Jane Doe',
      'San Francisco, CA | jane@example.com',
      'October 13, 2026',
      'Hiring Team, Platform QA',
      'Example Corp, Engineering',
      'Austin, Texas',
      'Re: Machine Learning Engineer, Software QA (Role 12345-678)',
      'Dear Hiring Manager,',
      'Opener paragraph.',
      'Body paragraph.',
      'Closer.',
      'Sincerely,',
      'Jane Doe',
    ].join('\n')
    expect(parseLetter(raw)).toEqual({
      role_title: 'Machine Learning Engineer, Software QA',
      company: 'Example Corp',
      text: 'Opener paragraph.\n\nBody paragraph.\n\nCloser.',
    })
  })

  it('leaves role and company empty when the letter has neither', () => {
    const parsed = parseLetter('Dear Team,\nOnly body.\nBest regards,\nJane')
    expect(parsed).toEqual({ role_title: '', company: null, text: 'Only body.' })
  })
})
