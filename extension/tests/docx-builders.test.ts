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
    name: 'Jane Doe',
    email: 'jane@example.com',
    location: 'Seattle, WA',
  },
  summary: 'MS student building agentic LLM systems.',
  experiences: [
    {
      id: 'exp_demobot',
      type: 'hackathon',
      title: 'DemoBot',
      org: 'TreeHacks',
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
      id: 'exp_acme',
      type: 'work',
      title: 'Integration Engineer',
      org: 'Acme Networks',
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
    experience_id: 'exp_demobot',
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
    expect(text).toContain('Jane Doe')
    expect(text).toContain('jane@example.com')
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
    expect(text).toContain('Acme Networks')
    expect(text).toContain('Spearheaded deep-log analysis')
  })

  it('uses an approved title edit in place of the profile title', async () => {
    const doc = buildResumeDoc(PROFILE, [], [
      {
        experience_id: 'exp_demobot',
        original_title: 'DemoBot',
        tailored_title: 'DemoBot (AI Agents)',
        justification: 'JD wording',
      },
    ])
    const text = await docToText(doc)
    expect(text).toContain('DemoBot (AI Agents)')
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
    expect(text).toContain('Jane Doe')
    expect(text).toContain('Sincerely,')
    expect(text).toContain('Dear Hiring Manager,')
  })

  it('puts the company in the recipient block and the role in a Re: line', async () => {
    const doc = buildCoverLetterDoc(PROFILE, COVER_LETTER)
    const text = await docToText(doc)
    expect(text).toContain('Hiring Team')
    expect(text).toContain('>Anthropic<')
    expect(text).toContain('Re: AI Engineer')
  })

  it('joins available contact fields into one header line', async () => {
    const doc = buildCoverLetterDoc(PROFILE, COVER_LETTER)
    const text = await docToText(doc)
    expect(text).toContain('Seattle, WA | jane@example.com')
  })

  it('omits company and Re: line when they are null', async () => {
    const doc = buildCoverLetterDoc(PROFILE, {
      ...COVER_LETTER,
      company_name: null,
      role_title: null,
    })
    const text = await docToText(doc)
    expect(text).toContain('Hiring Team')
    expect(text).not.toContain('null')
    expect(text).not.toContain('Re: ')
  })
})