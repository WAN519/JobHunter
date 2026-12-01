import { describe, expect, it } from 'vitest'

import { buildReplacements } from '../src/shared/docx/export'
import type { EvaluationResult, Profile } from '../src/shared/types'

const PROFILE: Profile = {
  version: '1.0',
  meta: { career_stage: 'intern' },
  basic: { name: 'Jane Doe', email: 'jane@example.com' },
  summary: 'Original summary.',
  experiences: [],
}

const EVALUATION: EvaluationResult = {
  status: 'passed',
  total_cost_usd: 0,
  tailored_bullets: [
    {
      experience_id: 'e',
      bullet_id: 'b',
      original_text: 'Old bullet.',
      tailored_text: 'New bullet.',
      justification: '',
    },
  ],
  tailor_summary: 'Summary for this JD.',
}

describe('buildReplacements', () => {
  it('adds the tailored summary as a swap for the profile summary', () => {
    expect(buildReplacements(PROFILE, EVALUATION)).toEqual([
      { original_text: 'Old bullet.', tailored_text: 'New bullet.' },
      { original_text: 'Original summary.', tailored_text: 'Summary for this JD.' },
    ])
  })

  it('skips the summary when either side is missing', () => {
    expect(
      buildReplacements({ ...PROFILE, summary: null }, EVALUATION),
    ).toHaveLength(1)
    expect(
      buildReplacements(PROFILE, { ...EVALUATION, tailor_summary: null }),
    ).toHaveLength(1)
  })
})
