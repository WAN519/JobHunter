import { useState } from 'react'
import { addExample, letterToText } from '../../shared/coverLetterExamples'
import { exportEvaluation } from '../../shared/docx'
import type { Profile } from '../../shared/types'
import { useSettings } from '../hooks/useSettings'
import type { JobRow } from '../hooks/useStoredJobs'
import { BulletDiff } from './BulletDiff'
import { CoverLetterPreview } from './CoverLetterPreview'

interface Props {
  job: JobRow
  profile: Profile
  onBack: () => void
  onSaveProfile: (profile: Profile) => Promise<void>
}

// Mirrors backend FITS_ONE_PAGE (app/output/page_estimate.py).
const FITS_ONE_PAGE = 0.975

function OnePageNote({
  dropped,
  estimatedPages,
}: {
  dropped: number
  estimatedPages: number
}) {
  const removed = dropped > 0 ? `, ${dropped} least-relevant bullet(s) removed` : ''
  if (estimatedPages <= FITS_ONE_PAGE) {
    return <> · fitted to one page{removed}</>
  }
  return (
    <span style={{ color: '#8b6914' }}>
      {' '}
      · may still exceed one page{removed} — check it in Word
    </span>
  )
}

export function JobDetail({ job, profile, onBack, onSaveProfile }: Props) {
  const ev = job.evaluation
  const { settings } = useSettings()
  // Title edits start unapproved: each one must be ticked before export.
  const [approvedTitles, setApprovedTitles] = useState<Set<string>>(new Set())
  const [savedExample, setSavedExample] = useState(false)
  const [exportState, setExportState] = useState<
    | { kind: 'idle' }
    | { kind: 'exporting' }
    | {
        kind: 'done'
        folder: string
        usedOriginal: boolean
        dropped: number
        estimatedPages: number | null
      }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' })

  async function handleExport() {
    if (!ev) return
    setExportState({ kind: 'exporting' })
    try {
      const approved = (ev.title_edits ?? []).filter((t) =>
        approvedTitles.has(t.experience_id),
      )
      const result = await exportEvaluation(profile, job, ev, {
        approvedTitleEdits: approved,
        onePage: settings.onePage,
      })
      setExportState({
        kind: 'done',
        folder: result.folder,
        usedOriginal: result.usedOriginal,
        dropped: result.dropped,
        estimatedPages: result.estimatedPages,
      })
    } catch (e) {
      setExportState({
        kind: 'error',
        message: e instanceof Error ? e.message : String(e),
      })
    }
  }

  function toggleTitle(experienceId: string) {
    setApprovedTitles((s) => {
      const next = new Set(s)
      if (next.has(experienceId)) next.delete(experienceId)
      else next.add(experienceId)
      return next
    })
  }

  async function handleSaveExample() {
    if (!ev?.cover_letter) return
    await onSaveProfile(
      addExample(profile, {
        role_title: ev.cover_letter.role_title ?? job.title,
        company: ev.cover_letter.company_name ?? job.company,
        text: letterToText(ev.cover_letter),
      }),
    )
    setSavedExample(true)
  }

  return (
    <section style={{ padding: 16 }}>
      <button
        onClick={onBack}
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
        ← Back to matches
      </button>

      <h2 style={{ margin: 0 }}>{job.title}</h2>
      <div style={{ fontSize: 12, color: '#666', marginBottom: 16 }}>
        {job.company} · {job.location}
      </div>

      {!ev && (
        <p style={{ color: '#666' }}>
          This job hasn't been evaluated yet. Go back and click Evaluate.
        </p>
      )}

      {ev && ev.status !== 'passed' && (
        <div
          style={{
            padding: 12,
            background: '#fff3cd',
            border: '1px solid #ffeeba',
            borderRadius: 4,
            marginBottom: 12,
          }}
        >
          <strong>{ev.status}</strong>
          {ev.analyzer_score != null && (
            <> · analyzer score {ev.analyzer_score.toFixed(2)}</>
          )}
          {ev.analyzer_reasoning && (
            <p style={{ margin: '8px 0 0', fontSize: 13 }}>
              {ev.analyzer_reasoning}
            </p>
          )}
          {ev.key_gaps && ev.key_gaps.length > 0 && (
            <div style={{ marginTop: 8, fontSize: 12 }}>
              <strong>Key gaps:</strong> {ev.key_gaps.join(', ')}
            </div>
          )}
        </div>
      )}

      {ev && ev.status === 'passed' && (
        <>
          <div style={{ marginBottom: 12, fontSize: 12, color: '#666' }}>
            <strong style={{ color: '#0a8500' }}>PASSED</strong>
            {ev.analyzer_score != null && (
              <> · score {ev.analyzer_score.toFixed(2)}</>
            )}
            {ev.stage_alignment && <> · {ev.stage_alignment}</>}
            <> · ${(ev.total_cost_usd ?? 0).toFixed(4)} spent</>
          </div>

          <div style={{ marginBottom: 16 }}>
            <button
              onClick={handleExport}
              disabled={exportState.kind === 'exporting'}
              style={{
                padding: '6px 14px',
                background: '#0a66c2',
                color: 'white',
                border: 'none',
                borderRadius: 4,
                cursor:
                  exportState.kind === 'exporting' ? 'wait' : 'pointer',
                fontSize: 13,
              }}
            >
              {exportState.kind === 'exporting'
                ? 'Exporting…'
                : 'Export .docx'}
            </button>
            {exportState.kind === 'done' && (
              <span
                style={{
                  marginLeft: 12,
                  fontSize: 12,
                  color: '#0a8500',
                }}
              >
                Saved to ~/Downloads/{exportState.folder}/
                {exportState.usedOriginal
                  ? ' (your original .docx, lightly tailored)'
                  : ' (generated template — original .docx not found)'}
                {settings.onePage && exportState.estimatedPages != null && (
                  <OnePageNote
                    dropped={exportState.dropped}
                    estimatedPages={exportState.estimatedPages}
                  />
                )}
              </span>
            )}
            {exportState.kind === 'error' && (
              <span
                style={{
                  marginLeft: 12,
                  fontSize: 12,
                  color: 'crimson',
                }}
              >
                {exportState.message}
              </span>
            )}
          </div>

          {profile.summary && ev.tailor_summary && (
            <>
              <h3 style={{ fontSize: 14, marginBottom: 8 }}>Summary</h3>
              <div
                style={{
                  border: '1px solid #e0e0e0',
                  borderRadius: 4,
                  padding: 12,
                  marginBottom: 12,
                }}
              >
                <small style={{ color: '#888', fontSize: 10, letterSpacing: 0.5 }}>
                  ORIGINAL
                </small>
                <p style={{ margin: '4px 0 8px', color: '#666' }}>
                  {profile.summary}
                </p>
                <small style={{ color: '#0a66c2', fontSize: 10, letterSpacing: 0.5 }}>
                  TAILORED FOR THIS JD
                </small>
                <p style={{ margin: '4px 0', fontWeight: 500 }}>
                  {ev.tailor_summary}
                </p>
              </div>
            </>
          )}

          {ev.tailored_bullets && ev.tailored_bullets.length > 0 && (
            <>
              <h3 style={{ fontSize: 14, marginBottom: 8 }}>
                Tailored bullets
              </h3>
              {ev.tailored_bullets.map((b) => (
                <BulletDiff
                  key={`${b.experience_id}:${b.bullet_id}`}
                  bullet={b}
                />
              ))}
            </>
          )}

          {ev.title_edits && ev.title_edits.length > 0 && (
            <>
              <h3 style={{ fontSize: 14, marginBottom: 4, marginTop: 16 }}>
                Suggested job titles
              </h3>
              <p style={{ fontSize: 11, color: '#666', margin: '0 0 8px' }}>
                Only ticked titles are used. Make sure each still matches what
                your employer would confirm.
              </p>
              {ev.title_edits.map((t) => (
                <label
                  key={t.experience_id}
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'flex-start',
                    border: '1px solid #e0e0e0',
                    borderRadius: 4,
                    padding: 12,
                    marginBottom: 12,
                    fontSize: 13,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={approvedTitles.has(t.experience_id)}
                    onChange={() => toggleTitle(t.experience_id)}
                  />
                  <span>
                    <span style={{ color: '#666' }}>{t.original_title}</span>
                    {' → '}
                    <strong>{t.tailored_title}</strong>
                    <br />
                    <small style={{ color: '#888', fontStyle: 'italic' }}>
                      Why: {t.justification}
                    </small>
                  </span>
                </label>
              ))}
            </>
          )}

          {ev.cover_letter && (
            <>
              <h3 style={{ fontSize: 14, marginBottom: 8, marginTop: 16 }}>
                Cover letter
              </h3>
              <CoverLetterPreview letter={ev.cover_letter} />
              <button
                onClick={handleSaveExample}
                disabled={savedExample}
                style={{
                  marginTop: 8,
                  padding: '4px 10px',
                  border: '1px solid #0a66c2',
                  background: 'white',
                  color: '#0a66c2',
                  borderRadius: 4,
                  cursor: savedExample ? 'default' : 'pointer',
                  fontSize: 12,
                }}
              >
                {savedExample ? 'Saved as example' : 'Save as example'}
              </button>
            </>
          )}

          {((ev.tailor_warnings && ev.tailor_warnings.length > 0) ||
            (ev.cover_letter_warnings &&
              ev.cover_letter_warnings.length > 0)) && (
            <>
              <h3 style={{ fontSize: 14, marginTop: 16, color: '#8b6914' }}>
                Warnings
              </h3>
              <ul style={{ paddingLeft: 20, color: '#8b6914', fontSize: 12 }}>
                {ev.tailor_warnings?.map((w, i) => (
                  <li key={`t${i}`}>{w}</li>
                ))}
                {ev.cover_letter_warnings?.map((w, i) => (
                  <li key={`c${i}`}>{w}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}