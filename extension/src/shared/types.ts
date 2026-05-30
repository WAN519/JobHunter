export interface ScrapedJD {
  jobId: string
  jdUrl: string
  title: string
  company: string
  location: string
  description: string
  scrapedAt: string
}

export interface ScrapedListing {
  jobId: string
  jdUrl: string
  title: string
  company: string
  location: string
}

export type ExtensionMessage =
  | { type: 'JD_DETAIL_SCRAPED'; payload: ScrapedJD }
  | { type: 'SEARCH_LISTINGS_SCRAPED'; payload: ScrapedListing[] }
  | { type: 'BATCH_RUN_NOW' }

export interface BatchRunResult {
  searchUrlsScraped: number
  newJdsOpened: number
  errors: string[]
}

// --- Master profile (loose; full shape in profile.schema.json) ----------

export interface ProfileBullet {
  id: string
  raw_text: string
  surface_priority?: 'high' | 'medium' | 'low'
  [key: string]: unknown
}

export interface ProfileExperience {
  id: string
  type: string
  title: string
  org: string
  bullets?: ProfileBullet[]
  [key: string]: unknown
}

export interface Profile {
  version: string
  meta: { career_stage: string }
  basic: { name: string; email: string; location?: string | null }
  summary?: string | null
  experiences: ProfileExperience[]
  [key: string]: unknown
}

// --- Pipeline outputs (mirror backend EvaluateResponse) -----------------

export interface TailoredBullet {
  experience_id: string
  bullet_id: string
  original_text: string
  tailored_text: string
  justification: string
}

export interface CoverLetter {
  company_name: string | null
  role_title: string | null
  opener: string
  body_paragraphs: string[]
  closer: string
}

export interface EvaluationResult {
  status:
    | 'passed'
    | 'rejected_prefilter'
    | 'rejected_analyzer'
    | 'pending'
    | string
  prefilter_score?: number | null
  analyzer_score?: number | null
  analyzer_reasoning?: string | null
  matched_experience_ids?: string[] | null
  matched_skills?: string[] | null
  key_gaps?: string[] | null
  stage_alignment?: string | null
  tailored_bullets?: TailoredBullet[] | null
  tailor_summary?: string | null
  tailor_warnings?: string[] | null
  cover_letter?: CoverLetter | null
  cover_letter_warnings?: string[] | null
  total_cost_usd: number
}