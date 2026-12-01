import { Packer } from 'docx'

import { renderTailoredDocx } from '../api'
import { getOriginalDocx } from '../originalResume'
import type { EvaluationResult, Profile, ScrapedJD, TitleEdit } from '../types'
import { buildCoverLetterDoc } from './cover_letter'
import { buildDropTexts } from './onePage'
import { buildFilename, buildJobFolder } from './paths'
import { buildResumeDoc } from './resume'

export interface ExportResult {
  folder: string
  resumeDownloadId: number
  coverLetterDownloadId: number | null
  /** true when the resume was built by editing the user's original .docx. */
  usedOriginal: boolean
  /** One-page mode only: bullets dropped and the backend's page estimate. */
  dropped: number
  estimatedPages: number | null
}

export interface ExportOptions {
  /** Only the title edits the user ticked in review — never the raw list. */
  approvedTitleEdits?: TitleEdit[]
  onePage?: boolean
}

interface ResumeBlob {
  blob: Blob
  usedOriginal: boolean
  dropped: number
  estimatedPages: number | null
}

/**
 * {original -> tailored} swaps for the in-place render: tailored bullets plus
 * the JD-tailored summary, which replaces the profile's Summary paragraph.
 */
export function buildReplacements(
  profile: Profile,
  evaluation: EvaluationResult,
): Array<{ original_text: string; tailored_text: string }> {
  const out = (evaluation.tailored_bullets ?? []).map((b) => ({
    original_text: b.original_text,
    tailored_text: b.tailored_text,
  }))
  if (profile.summary && evaluation.tailor_summary) {
    out.push({
      original_text: profile.summary,
      tailored_text: evaluation.tailor_summary,
    })
  }
  return out
}

/**
 * Resume blob: if the user onboarded with a .docx, swap the tailored bullets
 * into that original file (preserving their formatting); otherwise fall back
 * to the generated single-column template (one-page mode needs the original).
 */
async function buildResumeBlob(
  profile: Profile,
  evaluation: EvaluationResult,
  titleEdits: TitleEdit[],
  onePage: boolean,
): Promise<ResumeBlob> {
  const originalDocx = await getOriginalDocx()
  if (originalDocx) {
    const replacements = buildReplacements(profile, evaluation)
    // org lets the backend pick the right header line when two employers
    // share the same title.
    const titleReplacements = titleEdits.map((t) => ({
      original_title: t.original_title,
      tailored_title: t.tailored_title,
      org: profile.experiences.find((e) => e.id === t.experience_id)?.org ?? '',
    }))
    try {
      const result = await renderTailoredDocx(originalDocx, replacements, {
        titleReplacements,
        onePage,
        dropTexts: onePage ? buildDropTexts(profile, evaluation) : [],
        relevantSkills: evaluation.relevant_skills ?? [],
      })
      return {
        blob: result.blob,
        usedOriginal: true,
        dropped: result.dropped,
        estimatedPages: result.estimatedPages,
      }
    } catch {
      // Backend unreachable or original unparseable — fall back to generated.
    }
  }
  const doc = buildResumeDoc(
    profile,
    evaluation.tailored_bullets ?? [],
    titleEdits,
  )
  return {
    blob: await Packer.toBlob(doc),
    usedOriginal: false,
    dropped: 0,
    estimatedPages: null,
  }
}

/**
 * Build resume.docx + (optional) cover_letter.docx and stream them through
 * chrome.downloads. Caller is responsible for ensuring `evaluation.status === 'passed'`
 * before invoking.
 */
export async function exportEvaluation(
  profile: Profile,
  job: ScrapedJD,
  evaluation: EvaluationResult,
  opts: ExportOptions = {},
): Promise<ExportResult> {
  const folder = buildJobFolder({
    company: evaluation.cover_letter?.company_name ?? job.company,
    role: evaluation.cover_letter?.role_title ?? job.title,
    jobId: job.jobId,
  })

  const resume = await buildResumeBlob(
    profile,
    evaluation,
    opts.approvedTitleEdits ?? [],
    opts.onePage ?? false,
  )
  const resumeDownloadId = await downloadBlob(
    resume.blob,
    buildFilename(folder, 'resume.docx'),
  )

  let coverLetterDownloadId: number | null = null
  if (evaluation.cover_letter) {
    const clDoc = buildCoverLetterDoc(profile, evaluation.cover_letter)
    const clBlob = await Packer.toBlob(clDoc)
    coverLetterDownloadId = await downloadBlob(
      clBlob,
      buildFilename(folder, 'cover_letter.docx'),
    )
  }

  return {
    folder,
    resumeDownloadId,
    coverLetterDownloadId,
    usedOriginal: resume.usedOriginal,
    dropped: resume.dropped,
    estimatedPages: resume.estimatedPages,
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Delete prior copies of this exact target before re-downloading, so a
 * re-export replaces the file instead of accumulating "resume (1).docx".
 * `conflictAction: 'overwrite'` alone is unreliable (Chrome still uniquifies
 * when an old download record exists or the file is locked), so we actively
 * removeFile + erase the matching downloads first. Tightly scoped to the
 * job's own folder and the exact basename stem to avoid touching anything else.
 */
async function clearPriorDownloads(relativePath: string): Promise<void> {
  const slash = relativePath.lastIndexOf('/')
  const dir = relativePath.slice(0, slash) // JobHunter/Company_Role_id
  const stem = relativePath.slice(slash + 1).replace(/\.docx$/i, '') // resume
  // .../<dir>/<stem>.docx or .../<dir>/<stem> (2).docx
  const target = new RegExp(
    `(^|/)${escapeRegExp(dir)}/${escapeRegExp(stem)}( \\(\\d+\\))?\\.docx$`,
    'i',
  )
  const items = await chrome.downloads.search({})
  for (const it of items) {
    const norm = (it.filename ?? '').replace(/\\/g, '/')
    if (!target.test(norm)) continue
    try {
      await chrome.downloads.removeFile(it.id)
    } catch {
      // already gone / locked — best effort
    }
    try {
      await chrome.downloads.erase({ id: it.id })
    } catch {
      // best effort
    }
  }
}

async function downloadBlob(blob: Blob, filename: string): Promise<number> {
  // Best-effort cleanup of prior copies — must never block the download.
  try {
    await clearPriorDownloads(filename)
  } catch {
    // ignore — fall through to the actual download
  }
  const url = URL.createObjectURL(blob)
  try {
    const id = await chrome.downloads.download({
      url,
      filename,
      saveAs: false,
      conflictAction: 'uniquify',
    })
    // Give Chrome time to read the blob before revoking (download is already
    // underway by the time download() resolves).
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
    return id
  } catch (e) {
    URL.revokeObjectURL(url)
    const base = filename.split('/').pop() ?? filename
    throw new Error(
      `Could not save ${base}. If it's open in Word/Pages, close it and ` +
        `export again. (${e instanceof Error ? e.message : String(e)})`,
    )
  }
}