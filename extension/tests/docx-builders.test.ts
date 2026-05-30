import { Packer } from 'docx'
import { describe, expect, it } from 'vitest'

import { buildCoverLetterDoc } from '../src/shared/docx/cover_letter'
import { buildResumeDoc } from '../src/shared/docx/resume'
import type {
  CoverLetter,
  Profile,
  TailoredBullet,
} from '../src/shared/types'

const PROFILE: Profile = {
  version: '1.0',
  meta: { career_stage: 'intern' },
  basic: {
    name: 'Wan Luo',
    email: 'luo.wan@northeastern.edu',
    location: 'Seattle, WA',
  },
  summary: 'MS student building agentic LLM systems.',
  experiences: [
    {
      id: 'exp_retainiq',
      type: 'hackathon',
      title: 'RetainIQ',
      org: 'Workhuman Hackathon',
      start: '2025-11',
      end: '2025-11',
      bullets: [
        {
          id: 'b1',
          raw_text: 'Original first bullet.',
          surface_priority: 'high',
        },
        {
          id: 'b2',
          raw_text: 'Original second bullet.',
          surface_priority: 'medium',
        },
        {
          id: 'b3',
          raw_text: 'Should be hidden — low priority.',
          surface_priority: 'low',
        },
      ],
    },
    {
      id: 'exp_nokia',
      type: 'work',
      title: 'Integration Engineer',
      org: 'Nokia',
      start: '2018-04',
      end: '2023-01',
      bullets: [
        {
          id: 'n1',
          raw_text: 'Spearheaded deep-log analysis for 100+ system logs.',
          surface_priority: 'medium',
        },
      ],
    },
  ],
}

const TAILORED: TailoredBullet[] = [
  {
    experience_id: 'exp_retainiq',
    bullet_id: 'b1',
    original_text: 'Original first bullet.',
    tailored_text: 'Tailored first bullet for the JD.',
    justification: 'matches LangGraph requirement',
  },
]

const COVER_LETTER: CoverLetter = {
  company_name: 'Anthropic',
  role_title: 'AI Engineer',
  opener: 'Anthropic\'s AI Engineer role caught my eye.',
  body_paragraphs: ['Body paragraph one.', 'Body paragraph two.'],
  closer: 'Happy to discuss.',
}

async function docToText(doc: import('docx').Document): Promise<string> {
  // .docx is a ZIP — unzip and concatenate the text-bearing XML parts so
  // we can substring-match against rendered content.
  const { unzipSync, strFromU8 } = await import('fflate')
  const buf = await Packer.toBuffer(doc)
  const files = unzipSync(new Uint8Array(buf))
  const docXml = files['word/document.xml']
  if (!docXml) throw new Error('docx zip missing word/document.xml')
  return strFromU8(docXml)
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

describe('buildResumeDoc', () => {
  it('includes the candidate name and contact info', async () => {
    const doc = buildResumeDoc(PROFILE, [])
    const text = await docToText(doc)
    expect(text).toContain('Wan Luo')
    expect(text).toContain('luo.wan@northeastern.edu')
    expect(text).toContain('Seattle, WA')
  })

  it('replaces matched bullet with tailored_text', async () => {
    const doc = buildResumeDoc(PROFILE, TAILORED)
    const text = await docToText(doc)
    expect(text).toContain('Tailored first bullet for the JD.')
    // Original of b1 should be gone (replaced) but original of b2 remains
    expect(text).not.toContain('Original first bullet.')
    expect(text).toContain('Original second bullet.')
  })

  it('drops low surface_priority bullets', async () => {
    const doc = buildResumeDoc(PROFILE, [])
    const text = await docToText(doc)
    expect(text).not.toContain('Should be hidden')
  })

  it('keeps non-tailored experiences in the resume', async () => {
    const doc = buildResumeDoc(PROFILE, TAILORED)
    const text = await docToText(doc)
    expect(text).toContain('Nokia')
    expect(text).toContain('Spearheaded deep-log analysis')
  })

  it('formats dates as MMM YYYY', async () => {
    const doc = buildResumeDoc(PROFILE, [])
    const text = await docToText(doc)
    expect(text).toContain('Nov 2025')
    expect(text).toContain('Apr 2018')
    expect(text).toContain('Jan 2023')
  })
})

describe('buildCoverLetterDoc', () => {
  it('renders opener, body paragraphs, and closer', async () => {
    const doc = buildCoverLetterDoc(PROFILE, COVER_LETTER)
    const text = await docToText(doc)
    expect(text).toContain('Anthropic\'s AI Engineer role caught my eye.')
    expect(text).toContain('Body paragraph one.')
    expect(text).toContain('Body paragraph two.')
    expect(text).toContain('Happy to discuss.')
  })

  it('includes sender and signoff using profile name', async () => {
    const doc = buildCoverLetterDoc(PROFILE, COVER_LETTER)
    const text = await docToText(doc)
    expect(text).toContain('Wan Luo')
    expect(text).toContain('Sincerely,')
    expect(text).toContain('Dear Hiring Manager,')
  })

  it('uses company name in recipient line when available', async () => {
    const doc = buildCoverLetterDoc(PROFILE, COVER_LETTER)
    const text = await docToText(doc)
    expect(text).toContain('Anthropic Hiring Team')
  })

  it('falls back to generic recipient when company_name is null', async () => {
    const doc = buildCoverLetterDoc(PROFILE, {
      ...COVER_LETTER,
      company_name: null,
    })
    const text = await docToText(doc)
    expect(text).toContain('Hiring Team')
    expect(text).not.toContain('null Hiring Team')
  })
})