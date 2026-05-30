import { Packer } from 'docx'

import type { EvaluationResult, Profile, ScrapedJD } from '../types'
import { buildCoverLetterDoc } from './cover_letter'
import { buildFilename, buildJobFolder } from './paths'
import { buildResumeDoc } from './resume'

export interface ExportResult {
  folder: string
  resumeDownloadId: number
  coverLetterDownloadId: number | null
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
): Promise<ExportResult> {
  const folder = buildJobFolder({
    company: evaluation.cover_letter?.company_name ?? job.company,
    role: evaluation.cover_letter?.role_title ?? job.title,
    jobId: job.jobId,
  })

  const resumeDoc = buildResumeDoc(profile, evaluation.tailored_bullets ?? [])
  const resumeBlob = await Packer.toBlob(resumeDoc)
  const resumeDownloadId = await downloadBlob(
    resumeBlob,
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

  return { folder, resumeDownloadId, coverLetterDownloadId }
}

async function downloadBlob(blob: Blob, filename: string): Promise<number> {
  const url = URL.createObjectURL(blob)
  try {
    const id = await chrome.downloads.download({
      url,
      filename,
      saveAs: false,
      conflictAction: 'uniquify',
    })
    // Give Chrome time to read the blob before revoking. The download
    // is already underway by the time download() resolves; 30s is a
    // safe upper bound for the chunked read.
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
    return id
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}