import { useState } from 'react'
import { onboard, onboardFile } from '../../shared/api'
import { clearOriginalDocx, storeOriginalDocx } from '../../shared/originalResume'
import type { Profile } from '../../shared/types'

interface Props {
  onComplete: (profile: Profile) => Promise<void>
  /** Set when replacing an existing resume, so the user can back out. */
  onCancel?: () => void
}

export function Onboarding({ onComplete, onCancel }: Props) {
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])

  async function run(parse: () => Promise<{ profile: Profile; warnings: string[] }>) {
    setSubmitting(true)
    setError(null)
    setWarnings([])
    try {
      const resp = await parse()
      setWarnings(resp.warnings)
      await onComplete(resp.profile)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSubmitting(false)
    }
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-selecting the same file after an error
    if (!file) return
    const isDocx = /\.docx$/i.test(file.name)
    run(async () => {
      const resp = await onboardFile(file)
      // Keep the original .docx for in-place tailoring; a PDF can't be edited
      // in place, so clear any stale original from a previous .docx onboarding.
      if (isDocx) await storeOriginalDocx(file)
      else await clearOriginalDocx()
      return resp
    })
  }

  async function submit() {
    await run(async () => {
      const resp = await onboard(text)
      await clearOriginalDocx()
      return resp
    })
  }

  return (
    <section style={{ padding: 16 }}>
      {onCancel && (
        <button
          onClick={onCancel}
          style={{
            background: 'none',
            border: 'none',
            color: '#0a66c2',
            cursor: 'pointer',
            padding: 0,
            fontSize: 12,
            marginBottom: 12,
          }}
        >
          ← Back to settings
        </button>
      )}
      <h2 style={{ marginTop: 0 }}>{onCancel ? 'Replace resume' : 'Get started'}</h2>
      <p style={{ color: '#666' }}>
        Upload your resume (.docx or .pdf) and JobHunter parses it into a
        structured profile stored only on this device.
      </p>

      <label
        style={{
          display: 'inline-block',
          padding: '8px 16px',
          background: '#0a66c2',
          color: 'white',
          borderRadius: 4,
          cursor: submitting ? 'wait' : 'pointer',
          opacity: submitting ? 0.5 : 1,
        }}
      >
        {submitting ? 'Parsing…' : 'Choose resume file'}
        <input
          type="file"
          accept=".docx,.pdf"
          onChange={onFileChange}
          disabled={submitting}
          style={{ display: 'none' }}
        />
      </label>
      <p style={{ color: '#999', fontSize: 11, marginTop: 6 }}>
        Legacy .doc isn't supported — save as .docx or PDF first.
      </p>

      <details style={{ marginTop: 16 }}>
        <summary style={{ cursor: 'pointer', color: '#666', fontSize: 13 }}>
          Or paste resume text instead
        </summary>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Jane Doe&#10;San Francisco, CA | jane@example.com&#10;EDUCATION&#10;Stanford University, M.S. Computer Science..."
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
      </details>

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