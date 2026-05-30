import type { CoverLetter } from '../../shared/types'

export function CoverLetterPreview({ letter }: { letter: CoverLetter }) {
  return (
    <div
      style={{
        border: '1px solid #e0e0e0',
        borderRadius: 4,
        padding: 16,
        background: '#fafafa',
        fontSize: 13,
        lineHeight: 1.6,
      }}
    >
      {(letter.company_name || letter.role_title) && (
        <p style={{ marginTop: 0, color: '#888', fontSize: 11 }}>
          For: <strong>{letter.role_title ?? '(role)'}</strong> at{' '}
          <strong>{letter.company_name ?? '(company)'}</strong>
        </p>
      )}

      {letter.opener && <p>{letter.opener}</p>}

      {letter.body_paragraphs.map((p, i) => (
        <p key={i}>{p}</p>
      ))}

      {letter.closer && <p>{letter.closer}</p>}
    </div>
  )
}