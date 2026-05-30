// Small formatting helpers used by both resume and cover_letter builders.

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

export function formatDate(yyyymm: string | null | undefined): string {
  if (!yyyymm) return 'Present'
  const parts = yyyymm.split('-')
  if (parts.length < 2) return parts[0] ?? ''
  const m = parseInt(parts[1], 10)
  if (isNaN(m) || m < 1 || m > 12) return parts[0]
  return `${MONTHS[m - 1]} ${parts[0]}`
}

export function formatDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  return `${formatDate(start)} – ${formatDate(end)}`
}

export function todayFormatted(): string {
  const d = new Date()
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
}