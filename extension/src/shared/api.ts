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

export async function evaluate(
  jdText: string,
  profile: Profile,
): Promise<EvaluationResult> {
  const resp = await fetch(`${BACKEND_URL}/api/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jd_text: jdText, profile }),
  })
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '')
    throw new Error(`Evaluate failed: HTTP ${resp.status} ${detail}`)
  }
  return resp.json() as Promise<EvaluationResult>
}