// jobright.ai job-detail text extraction. The page mixes the JD with company
// cards (funding, leadership, news, H1B sponsorship) under class names that
// change often, so the JD is located by its content: the smallest block that
// holds at least two typical JD section headings.

const JD_SECTIONS = [
  /responsibilit/i,
  /qualification/i,
  /requirement/i,
  /what you('|’)ll do/i,
  /what you('|’)ll bring/i,
  /about the (role|job|position)/i,
  /job description/i,
  /skills/i,
  /nice to have|preferred/i,
]
const MIN_LEN = 200

function clean(text: string | null | undefined): string {
  return (text ?? '').trim().replace(/\s+/g, ' ')
}

function sectionHits(text: string): number {
  return JD_SECTIONS.filter((re) => re.test(text)).length
}

/** Most JD section headings wins (so no section is cut off); ties go to the
 * smallest block (so surrounding company cards are left out). */
export function extractJobrightDescription(root: ParentNode): string {
  let best = ''
  let bestHits = 1
  for (const el of Array.from(root.querySelectorAll('div, section, article, main'))) {
    const text = clean(el.textContent)
    if (text.length < MIN_LEN) continue
    const hits = sectionHits(text)
    if (hits > bestHits || (hits === bestHits && best && text.length < best.length)) {
      best = text
      bestHits = hits
    }
  }
  if (best) return best
  // Fallback: the old class-name guess, better than nothing for odd layouts.
  return clean(root.querySelector('[class*="detail"]')?.textContent)
}
