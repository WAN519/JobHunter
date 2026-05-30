import { AlignmentType, Document, Paragraph, TextRun } from 'docx'

import type { CoverLetter, Profile } from '../types'
import { todayFormatted } from './format'

const FONT = 'Calibri'

function plain(text: string, opts: { bold?: boolean } = {}): Paragraph {
  return new Paragraph({
    spacing: { after: 160 },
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

function blank(): Paragraph {
  return new Paragraph({ children: [new TextRun({ text: '' })] })
}

function senderBlock(profile: Profile): Paragraph[] {
  const lines: string[] = [profile.basic.name]
  if (profile.basic.location) lines.push(profile.basic.location)
  if (profile.basic.email) lines.push(profile.basic.email)
  const phone = (profile.basic as Record<string, unknown>).phone
  if (typeof phone === 'string') lines.push(phone)
  return lines.map(
    (l) =>
      new Paragraph({
        alignment: AlignmentType.LEFT,
        children: [new TextRun({ text: l, size: 22, font: FONT })],
      }),
  )
}

export function buildCoverLetterDoc(
  profile: Profile,
  letter: CoverLetter,
): Document {
  const children: Paragraph[] = []

  children.push(...senderBlock(profile))
  children.push(blank())
  children.push(plain(todayFormatted()))
  children.push(blank())

  const recipientLine = letter.company_name
    ? `${letter.company_name} Hiring Team`
    : 'Hiring Team'
  children.push(plain(recipientLine))
  children.push(blank())

  children.push(plain('Dear Hiring Manager,'))

  if (letter.opener) children.push(plain(letter.opener))
  for (const p of letter.body_paragraphs ?? []) {
    if (p.trim()) children.push(plain(p))
  }
  if (letter.closer) children.push(plain(letter.closer))

  children.push(blank())
  children.push(plain('Sincerely,'))
  children.push(plain(profile.basic.name))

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
            margin: { top: 720, bottom: 720, left: 1080, right: 1080 },
          },
        },
        children,
      },
    ],
  })
}