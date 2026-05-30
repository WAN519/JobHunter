import { useState } from 'react'
import { onboard } from '../../shared/api'
import type { Profile } from '../../shared/types'

interface Props {
  onComplete: (profile: Profile) => Promise<void>
}

export function Onboarding({ onComplete }: Props) {
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])

  async function submit() {
    setSubmitting(true)
    setError(null)
    setWarnings([])
    try {
      const resp = await onboard(text)
      setWarnings(resp.warnings)
      await onComplete(resp.profile)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section style={{ padding: 16 }}>
      <h2 style={{ marginTop: 0 }}>Get started</h2>
      <p style={{ color: '#666' }}>
        Paste your resume text below. JobHunter parses it into a structured
        profile stored only on this device.
      </p>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Wan Luo&#10;Seattle, WA | luo.wan@northeastern.edu&#10;EDUCATION&#10;Northeastern University, M.S. Data Analytics..."
        style={{
          width: '100%',
          minHeight: 200,
          fontFamily: 'ui-monospace, monospace',
          fontSize: 12,
          padding: 8,
          boxSizing: 'border-box',
          resize: 'vertical',
        }}
      />

      <button
        onClick={submit}
        disabled={submitting || text.trim().length < 50}
        style={{
          marginTop: 12,
          padding: '8px 16px',
          background: '#0a66c2',
          color: 'white',
          border: 'none',
          borderRadius: 4,
          cursor: submitting ? 'wait' : 'pointer',
          opacity: text.trim().length < 50 ? 0.5 : 1,
        }}
      >
        {submitting ? 'Parsing…' : 'Submit'}
      </button>

      {error && (
        <p style={{ color: 'crimson', marginTop: 12 }}>
          <strong>Error:</strong> {error}
        </p>
      )}

      {warnings.length > 0 && (
        <ul style={{ color: '#8b6914', marginTop: 12, paddingLeft: 20 }}>
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
    </section>
  )
}