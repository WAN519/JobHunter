// LinkedIn DOM selectors with fallback chains.
// LinkedIn changes class names regularly; each field tries multiple selectors
// and uses the first match. When you spot a broken extraction in practice,
// inspect the live DOM and add the new selector to the front of the chain.

export const JD_SELECTORS = {
  title: [
    'h1.job-details-jobs-unified-top-card__job-title',
    '[data-test-job-details-job-title]',
    'h1.t-24',
    'h1.topcard__title',
  ],
  company: [
    '.job-details-jobs-unified-top-card__company-name a',
    '.job-details-jobs-unified-top-card__company-name',
    '[data-test-job-details-company-name]',
    '.jobs-unified-top-card__company-name',
    '.topcard__org-name-link',
  ],
  location: [
    '.job-details-jobs-unified-top-card__primary-description-container span:first-child',
    '.jobs-unified-top-card__bullet',
    '.topcard__flavor--bullet',
  ],
  description: [
    '#job-details',
    '.jobs-description__content .jobs-box__html-content',
    '.jobs-description-content__text',
    '.description__text',
  ],
} as const

export const SEARCH_SELECTORS = {
  cards: [
    '.job-card-container[data-job-id]',
    'li[data-occludable-job-id]',
    '[data-job-id]',
  ],
  cardTitle: [
    '.job-card-list__title',
    'a.job-card-container__link span[aria-hidden="true"]',
    'a.job-card-container__link',
    '.job-card-list__title-link',
  ],
  cardCompany: [
    '.job-card-container__primary-description',
    '.artdeco-entity-lockup__subtitle',
    '.job-card-container__company-name',
  ],
  cardLocation: [
    '.job-card-container__metadata-item',
    '.job-card-container__metadata-wrapper li',
    '.artdeco-entity-lockup__caption',
  ],
} as const

export function querySelectorChain(
  root: ParentNode,
  chain: readonly string[],
): Element | null {
  for (const sel of chain) {
    const el = root.querySelector(sel)
    if (el) return el
  }
  return null
}

export function querySelectorAllChain(
  root: ParentNode,
  chain: readonly string[],
): Element[] {
  for (const sel of chain) {
    const els = root.querySelectorAll(sel)
    if (els.length > 0) return Array.from(els)
  }
  return []
}