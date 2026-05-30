// Filesystem-safe naming for the JobHunter download folder.

const SAFE_CHARS = /[^a-zA-Z0-9_-]+/g
const COLLAPSE_UNDERSCORE = /_+/g
const TRIM_UNDERSCORE = /^_|_$/g

export function sanitizeForPath(input: string | null | undefined): string {
  if (!input) return ''
  return input
    .trim()
    .replace(SAFE_CHARS, '_')
    .replace(COLLAPSE_UNDERSCORE, '_')
    .replace(TRIM_UNDERSCORE, '')
}

export function buildJobFolder(opts: {
  company: string | null | undefined
  role: string | null | undefined
  jobId: string
}): string {
  const company = sanitizeForPath(opts.company) || 'Unknown'
  const role = sanitizeForPath(opts.role) || 'Unknown'
  return `JobHunter/${company}_${role}_${opts.jobId}`
}

export function buildFilename(
  folder: string,
  basename: 'resume.docx' | 'cover_letter.docx',
): string {
  return `${folder}/${basename}`
}