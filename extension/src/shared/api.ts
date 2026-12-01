import type { EvaluationResult, Profile } from './types'

const BACKEND_URL = 'http://localhost:8000'

export interface HealthResponse {
  status: string
}

export async function getHealth(): Promise<HealthResponse> {
  const resp = await fetch(`${BACKEND_URL}/health`)
  if (!resp.ok) throw new Error(`Health check failed: HTTP ${resp.status}`)
  return resp.json() as Promise<HealthResponse>
}

export interface OnboardResponse {
  profile: Profile
  warnings: string[]
  cost_usd: number
  tokens_in: number
  tokens_out: number
  model: string
}

export async function onboard(resumeText: string): Promise<OnboardResponse> {
  const resp = await fetch(`${BACKEND_URL}/api/onboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resume_text: resumeText }),
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`Onboard failed: HTTP ${resp.status} ${detail}`)
  }
  return resp.json() as Promise<OnboardResponse>
}

export async function onboardFile(file: File): Promise<OnboardResponse> {
  const form = new FormData()
  form.append('file', file)
  const resp = await fetch(`${BACKEND_URL}/api/onboard/file`, {
    method: 'POST',
    body: form,
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`Onboard failed: HTTP ${resp.status} ${detail}`)
  }
  return resp.json() as Promise<OnboardResponse>
}

export async function extractText(file: File): Promise<string> {
  const form = new FormData()
  form.append('file', file)
  const resp = await fetch(`${BACKEND_URL}/api/extract-text`, {
    method: 'POST',
    body: form,
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`Could not read file: HTTP ${resp.status} ${detail}`)
  }
  return ((await resp.json()) as { text: string }).text
}

export interface RenderDocxResult {
  blob: Blob
  replaced: number
  unmatched: number
  dropped: number
  /** Only set in one-page mode. */
  estimatedPages: number | null
}

export interface RenderDocxOptions {
  titleReplacements?: Array<{
    original_title: string
    tailored_title: string
    org: string
  }>
  onePage?: boolean
  /** Original bullet texts to drop in one-page mode, least relevant first. */
  dropTexts?: string[]
  /** Trim the SKILLS section to these. Empty leaves it unchanged. */
  relevantSkills?: string[]
}

export async function renderTailoredDocx(
  docxBase64: string,
  replacements: Array<{ original_text: string; tailored_text: string }>,
  opts: RenderDocxOptions = {},
): Promise<RenderDocxResult> {
  const resp = await fetch(`${BACKEND_URL}/api/render-docx`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      docx_base64: docxBase64,
      replacements,
      title_replacements: opts.titleReplacements ?? [],
      one_page: opts.onePage ?? false,
      drop_texts: opts.dropTexts ?? [],
      relevant_skills: opts.relevantSkills ?? [],
    }),
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`Render failed: HTTP ${resp.status} ${detail}`)
  }
  return {
    blob: await resp.blob(),
    replaced: Number(resp.headers.get('X-Replaced-Count') ?? 0),
    unmatched: Number(resp.headers.get('X-Unmatched-Count') ?? 0),
    dropped: Number(resp.headers.get('X-Dropped-Count') ?? 0),
    estimatedPages: resp.headers.get('X-Estimated-Pages')
      ? Number(resp.headers.get('X-Estimated-Pages'))
      : null,
  }
}

export interface EvaluateOptions {
  allowTitleEdits?: boolean
  onePage?: boolean
}

export async function evaluate(
  jdText: string,
  profile: Profile,
  force = false,
  analyzeOnly = false,
  opts: EvaluateOptions = {},
): Promise<EvaluationResult> {
  const resp = await fetch(`${BACKEND_URL}/api/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jd_text: jdText,
      profile,
      force,
      analyze_only: analyzeOnly,
      allow_title_edits: opts.allowTitleEdits ?? false,
      one_page: opts.onePage ?? false,
    }),
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`Evaluate failed: HTTP ${resp.status} ${detail}`)
  }
  return resp.json() as Promise<EvaluationResult>
}