import { describe, expect, it } from 'vitest'

import {
  buildJobFolder,
  sanitizeForPath,
} from '../src/shared/docx/paths'

describe('sanitizeForPath', () => {
  it('passes safe input through', () => {
    expect(sanitizeForPath('Anthropic')).toBe('Anthropic')
  })

  it('replaces special characters with underscores', () => {
    expect(sanitizeForPath('Anthropic, Inc.')).toBe('Anthropic_Inc')
  })

  it('collapses consecutive underscores', () => {
    expect(sanitizeForPath('A   B!!!C')).toBe('A_B_C')
  })

  it('trims leading and trailing underscores', () => {
    expect(sanitizeForPath('!!!Foo!!!')).toBe('Foo')
  })

  it('handles null / undefined', () => {
    expect(sanitizeForPath(null)).toBe('')
    expect(sanitizeForPath(undefined)).toBe('')
  })

  it('preserves hyphens', () => {
    expect(sanitizeForPath('Multi-Agent Engineer')).toBe('Multi-Agent_Engineer')
  })
})

describe('buildJobFolder', () => {
  it('joins company, role, and jobId', () => {
    expect(
      buildJobFolder({
        company: 'Anthropic',
        role: 'AI Engineer',
        jobId: '3987654321',
      }),
    ).toBe('JobHunter/Anthropic_AI_Engineer_3987654321')
  })

  it('falls back to Unknown for missing company / role', () => {
    expect(buildJobFolder({ company: null, role: null, jobId: '1' })).toBe(
      'JobHunter/Unknown_Unknown_1',
    )
  })

  it('sanitizes special characters', () => {
    expect(
      buildJobFolder({
        company: 'OpenAI / OAI',
        role: 'Senior AI Engineer (Agents)',
        jobId: '42',
      }),
    ).toBe('JobHunter/OpenAI_OAI_Senior_AI_Engineer_Agents_42')
  })
})