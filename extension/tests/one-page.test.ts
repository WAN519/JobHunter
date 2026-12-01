import { describe, expect, it } from 'vitest'

import { buildDropTexts } from '../src/shared/docx/onePage'
import type { EvaluationResult, Profile } from '../src/shared/types'

const PROFILE: Profile = {
  version: '1.0',
  meta: { career_stage: 'intern' },
  basic: { name: 'Jane Doe', email: 'jane@example.com' },
  experiences: [
    {
      id: 'exp_job',
      type: 'work',
      title: 'QA Engineer',
      org: 'Acme',
      bullets: [
        { id: 'j1', raw_text: 'Job bullet one.' },
        { id: 'j2', raw_text: 'Job bullet two.' },
      ],
    },
    {
      id: 'exp_proj',
      type: 'project',
      title: 'Side Project',
      org: 'Personal',
      bullets: [{ id: 'p1', raw_text: 'Project bullet.' }],
    },
  ],
}

function evaluation(
  dropOrder: Array<[string, string]>,
): EvaluationResult {
  return {
    status: 'passed',
    total_cost_usd: 0,
    drop_order: dropOrder.map(([experience_id, bullet_id]) => ({
      experience_id,
      bullet_id,
    })),
  }
}

describe('buildDropTexts', () => {
  it('maps ids to original texts in drop order', () => {
    expect(
      buildDropTexts(PROFILE, evaluation([['exp_proj', 'p1'], ['exp_job', 'j2']])),
    ).toEqual(['Project bullet.', 'Job bullet two.'])
  })

  it('keeps the last bullet of a work experience but not of a project', () => {
    expect(
      buildDropTexts(
        PROFILE,
        evaluation([['exp_job', 'j1'], ['exp_job', 'j2'], ['exp_proj', 'p1']]),
      ),
    ).toEqual(['Job bullet one.', 'Project bullet.'])
  })

  it('skips ids that are not in the profile', () => {
    expect(buildDropTexts(PROFILE, evaluation([['exp_x', 'b']]))).toEqual([])
  })
})
