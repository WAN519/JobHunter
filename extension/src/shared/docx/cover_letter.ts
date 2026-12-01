import { AlignmentType, Document, Paragraph, TextRun } from 'docx'

import type { CoverLetter, Profile } from '../types'
import { todayFormatted } from './format'

const FONT = 'Calibri'

function plain(
  text: string,
  opts: { bold?: boolean; after?: number } = {},
): Paragraph {
  return new Paragraph({
    spacing: { after: opts.after ?? 200 },
    children: [
      new TextRun({
        text,
        size: 22,
        font: FONT,
        bold: opts.bold ?? false,
      }),
    ],
  })
}

// Centered name over a single " | "-joined contact line.
function header(profile: Profile): Paragraph[] {
  const basic = profile.basic as Record<string, unknown>
  const contact = ['location', 'phone', 'email', 'linkedin', 'github']
    .map((k) => basic[k])
    .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({ text: profile.basic.name, bold: true, size: 32, font: FONT }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 360 },
      children: [
        new TextRun({ text: contact.join(' | '), size: 18, font: FONT }),
      ],
    }),
  ]
}

export function buildCoverLetterDoc(
  profile: Profile,
  letter: CoverLetter,
): Document {
  const children: Paragraph[] = []

  children.push(...header(profile))
  children.push(plain(todayFormatted(), { after: 240 }))

  if (letter.company_name) {
    children.push(plain('Hiring Team', { after: 0 }))
    children.push(plain(letter.company_name, { after: 240 }))
  } else {
    children.push(plain('Hiring Team', { after: 240 }))
  }

  if (letter.role_title) {
    children.push(plain(`Re: ${letter.role_title}`, { bold: true, after: 240 }))
  }

  children.push(plain('Dear Hiring Manager,'))

  if (letter.opener) children.push(plain(letter.opener))
  for (const p of letter.body_paragraphs ?? []) {
    if (p.trim()) children.push(plain(p))
  }
  if (letter.closer) children.push(plain(letter.closer, { after: 360 }))

  children.push(plain('Sincerely,', { after: 0 }))
  children.push(plain(profile.basic.name, { after: 0 }))

  return new Document({
    creator: 'JobHunter',
    title: `${profile.basic.name} — Cover Letter${
      letter.company_name ? ` — ${letter.company_name}` : ''
    }`,
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 22 },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 }, // US Letter
            margin: { top: 1080, bottom: 1080, left: 1260, right: 1260 },
          },
        },
        children,
      },
    ],
  })
}
