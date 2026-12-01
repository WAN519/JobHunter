// Approved cover letters live in profile.cover_letter_examples, so they ride
// inside the cached profile prompt as style exemplars (see cover_letter SKILL).

import type { CoverLetter, CoverLetterExample, Profile } from './types'

export function letterToText(letter: CoverLetter): string {
  return [letter.opener, ...(letter.body_paragraphs ?? []), letter.closer]
    .map((p) => p.trim())
    .filter(Boolean)
    .join('\n\n')
}

export function addExample(
  profile: Profile,
  example: CoverLetterExample,
): Profile {
  return {
    ...profile,
    cover_letter_examples: [...(profile.cover_letter_examples ?? []), example],
  }
}

export function removeExample(profile: Profile, index: number): Profile {
  return {
    ...profile,
    cover_letter_examples: (profile.cover_letter_examples ?? []).filter(
      (_, i) => i !== index,
    ),
  }
}

const SALUTATION = /^dear\b/i
const SIGNOFF = /^(sincerely|best regards|kind regards|regards|best|respectfully),?$/i

/**
 * Best-effort split of an exported letter (one paragraph per line, as the
 * backend extracts .docx) into an example. Role comes from a "Re:" line,
 * company from the line after "Hiring Team"; the body sits between the
 * salutation and the sign-off. The user reviews the fields before saving.
 */
export function parseLetter(raw: string): CoverLetterExample {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

  const re = lines.find((l) => /^re:/i.test(l))
  const role_title = re
    ? re.replace(/^re:\s*/i, '').replace(/\s*\(role[^)]*\)\s*$/i, '').trim()
    : ''

  const team = lines.findIndex((l) => /^hiring team\b/i.test(l))
  const after = team >= 0 ? lines[team + 1] : undefined
  const company =
    after && !/^re:/i.test(after) && !SALUTATION.test(after)
      ? after.split(',')[0].trim()
      : null

  const start = lines.findIndex((l) => SALUTATION.test(l))
  const end = lines.findIndex((l, i) => i > start && SIGNOFF.test(l))
  const body = lines.slice(start + 1, end === -1 ? undefined : end)

  return { role_title, company, text: body.join('\n\n') }
}
