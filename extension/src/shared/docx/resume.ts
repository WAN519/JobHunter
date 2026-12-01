import {
  AlignmentType,
  Document,
  Paragraph,
  TextRun,
  TabStopType,
} from 'docx'

import type {
  Profile,
  ProfileExperience,
  TailoredBullet,
  TitleEdit,
} from '../types'
import { formatDateRange } from './format'

const FONT = 'Calibri'

function tab(): string {
  return '\t'
}

function nameHeader(profile: Profile): Paragraph[] {
  const name = profile.basic.name
  const contactBits: string[] = []
  if (profile.basic.location) contactBits.push(profile.basic.location)
  if (profile.basic.email) contactBits.push(profile.basic.email)
  const phone = (profile.basic as Record<string, unknown>).phone
  if (typeof phone === 'string') contactBits.push(phone)
  const linkedin = (profile.basic as Record<string, unknown>).linkedin
  const github = (profile.basic as Record<string, unknown>).github
  const linksBits: string[] = []
  if (typeof linkedin === 'string') linksBits.push(linkedin)
  if (typeof github === 'string') linksBits.push(github)

  const out: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ text: name, bold: true, size: 32, font: FONT }),
      ],
    }),
  ]
  if (contactBits.length > 0) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: contactBits.join(' · '),
            size: 20,
            font: FONT,
          }),
        ],
      }),
    )
  }
  if (linksBits.length > 0) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: linksBits.join(' · '),
            size: 20,
            font: FONT,
          }),
        ],
      }),
    )
  }
  return out
}

function sectionHeading(label: string): Paragraph {
  return new Paragraph({
    spacing: { before: 240, after: 60 },
    children: [
      new TextRun({
        text: label,
        bold: true,
        size: 24,
        font: FONT,
        allCaps: true,
      }),
    ],
  })
}

function educationBlock(profile: Profile): Paragraph[] {
  const out: Paragraph[] = []
  const list = (profile as Record<string, unknown>).education
  if (!Array.isArray(list) || list.length === 0) return out
  out.push(sectionHeading('Education'))
  for (const ed of list as Array<Record<string, unknown>>) {
    const school = String(ed.school ?? '')
    const degree = String(ed.degree ?? '')
    const field = String(ed.field ?? '')
    const dateRange = formatDateRange(
      ed.start as string | undefined,
      ed.end as string | undefined,
    )
    out.push(
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: 9000 }],
        children: [
          new TextRun({ text: school, bold: true, size: 22, font: FONT }),
          new TextRun({ text: tab(), font: FONT }),
          new TextRun({ text: dateRange, size: 22, font: FONT }),
        ],
      }),
    )
    const secondLine = [degree, field].filter(Boolean).join(' · ')
    const gpa = ed.gpa as string | null | undefined
    out.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: secondLine + (gpa ? ` · GPA ${gpa}` : ''),
            italics: true,
            size: 22,
            font: FONT,
          }),
        ],
      }),
    )
  }
  return out
}

interface BulletText {
  bulletId: string
  text: string
}

function selectBulletsForExperience(
  exp: ProfileExperience,
  tailoredByExp: Map<string, Map<string, TailoredBullet>>,
): BulletText[] {
  const tailored = tailoredByExp.get(exp.id)
  const out: BulletText[] = []
  for (const b of exp.bullets ?? []) {
    const t = tailored?.get(b.id)
    if (t) {
      out.push({ bulletId: b.id, text: t.tailored_text })
    } else if (b.surface_priority !== 'low') {
      out.push({ bulletId: b.id, text: b.raw_text })
    }
  }
  return out
}

function experienceBlock(
  profile: Profile,
  tailoredBullets: TailoredBullet[],
  titleEdits: TitleEdit[],
): Paragraph[] {
  const out: Paragraph[] = []
  if (profile.experiences.length === 0) return out

  // Group tailored bullets by experience for O(1) lookup
  const tailoredByExp = new Map<string, Map<string, TailoredBullet>>()
  for (const tb of tailoredBullets) {
    if (!tailoredByExp.has(tb.experience_id)) {
      tailoredByExp.set(tb.experience_id, new Map())
    }
    tailoredByExp.get(tb.experience_id)!.set(tb.bullet_id, tb)
  }

  out.push(sectionHeading('Experience'))

  for (const exp of profile.experiences) {
    const bullets = selectBulletsForExperience(exp, tailoredByExp)
    if (bullets.length === 0) continue

    const title =
      titleEdits.find((t) => t.experience_id === exp.id)?.tailored_title ??
      exp.title
    const org = exp.org
    const dateRange = formatDateRange(
      exp.start as string | undefined,
      exp.end as string | undefined,
    )

    // First line: <Org> — <Title>            <date range>
    out.push(
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: 9000 }],
        children: [
          new TextRun({ text: org, bold: true, size: 22, font: FONT }),
          new TextRun({ text: ' — ', size: 22, font: FONT }),
          new TextRun({ text: title, italics: true, size: 22, font: FONT }),
          new TextRun({ text: tab(), font: FONT }),
          new TextRun({ text: dateRange, size: 22, font: FONT }),
        ],
      }),
    )

    for (const b of bullets) {
      out.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: [new TextRun({ text: b.text, size: 22, font: FONT })],
        }),
      )
    }
  }
  return out
}

function skillsBlock(profile: Profile): Paragraph[] {
  const skills = (profile as Record<string, unknown>).skills as
    | Record<string, unknown>
    | undefined
  if (!skills) return []
  const lines: { label: string; items: string[] }[] = []
  const order: Array<[string, string]> = [
    ['languages', 'Languages'],
    ['ml_ai', 'ML / AI'],
    ['backend_db', 'Backend / DB'],
    ['frontend', 'Frontend'],
    ['tools_infra', 'Tools / Infra'],
    ['domain', 'Domain'],
  ]
  for (const [key, label] of order) {
    const v = skills[key]
    if (!Array.isArray(v) || v.length === 0) continue
    const items = v.map((item) => {
      if (typeof item === 'string') return item
      if (item && typeof item === 'object' && 'name' in item) {
        return String((item as { name: unknown }).name)
      }
      return ''
    }).filter(Boolean)
    if (items.length > 0) lines.push({ label, items })
  }
  if (lines.length === 0) return []

  const out: Paragraph[] = [sectionHeading('Skills')]
  for (const { label, items } of lines) {
    out.push(
      new Paragraph({
        spacing: { after: 40 },
        children: [
          new TextRun({ text: `${label}: `, bold: true, size: 22, font: FONT }),
          new TextRun({ text: items.join(' · '), size: 22, font: FONT }),
        ],
      }),
    )
  }
  return out
}

export function buildResumeDoc(
  profile: Profile,
  tailoredBullets: TailoredBullet[],
  titleEdits: TitleEdit[] = [],
): Document {
  const children: Paragraph[] = [
    ...nameHeader(profile),
    ...educationBlock(profile),
    ...experienceBlock(profile, tailoredBullets, titleEdits),
    ...skillsBlock(profile),
  ]
  return new Document({
    creator: 'JobHunter',
    title: `${profile.basic.name} — Resume`,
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