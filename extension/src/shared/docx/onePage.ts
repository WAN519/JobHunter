// One-page mode: turn Tailor's drop_order (bullet ids, least relevant first)
// into the original bullet texts the backend removes from the .docx.

import type { EvaluationResult, Profile } from '../types'

// A job with no bullets left reads as an unexplained gap, so these keep one.
const KEEP_ONE_BULLET = new Set(['work', 'internship'])

export function buildDropTexts(
  profile: Profile,
  evaluation: EvaluationResult,
): string[] {
  const remaining = new Map<string, number>()
  for (const exp of profile.experiences) {
    remaining.set(exp.id, exp.bullets?.length ?? 0)
  }

  const texts: string[] = []
  for (const { experience_id, bullet_id } of evaluation.drop_order ?? []) {
    const exp = profile.experiences.find((e) => e.id === experience_id)
    const bullet = exp?.bullets?.find((b) => b.id === bullet_id)
    if (!exp || !bullet) continue
    const left = remaining.get(exp.id) ?? 0
    if (KEEP_ONE_BULLET.has(exp.type) && left <= 1) continue
    remaining.set(exp.id, left - 1)
    texts.push(bullet.raw_text)
  }
  return texts
}
