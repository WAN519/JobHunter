import { useState } from 'react'
import { evaluate } from '../../shared/api'
import { exportEvaluation } from '../../shared/docx'
import type { EvaluationResult, Profile } from '../../shared/types'
import { useSettings } from '../hooks/useSettings'
import type { JobRow } from '../hooks/useStoredJobs'

interface Props {
  jobs: JobRow[]
  profile: Profile
  onSelect: (jobId: string) => void
  saveEvaluation: (
    jobId: string,
    evaluation: EvaluationResult,
  ) => Promise<void>
  removeJob: (jobId: string) => Promise<void>
}

function scoreColor(score?: number | null): string {
  if (score == null) return '#888'
  if (score >= 0.7) return '#0a8500'
  if (score >= 0.5) return '#b8860b'
  return '#c41e3a'
}

export function MatchesList({
  jobs,
  profile,
  onSelect,
  saveEvaluation,
  removeJob,
}: Props) {
  const { settings } = useSettings()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [errorByJob, setErrorByJob] = useState<Record<string, string>>({})

  async function handleEvaluate(job: JobRow, force = false) {
    setBusyId(job.jobId)
    setErrorByJob((s) => ({ ...s, [job.jobId]: '' }))
    try {
      const result = await evaluate(job.description, profile, force, false, {
        allowTitleEdits: settings.allowTitleEdits,
        onePage: settings.onePage,
      })
      await saveEvaluation(job.jobId, result)
      // Auto-download on a pass: no separate Export click. Re-running the same
      // job overwrites its previous resume/cover_letter (see exportEvaluation).
      // Title edits are never auto-applied — they need approval in JobDetail.
      if (result.status === 'passed') {
        await exportEvaluation(profile, job, result, {
          onePage: settings.onePage,
        })
      }
    } catch (e) {
      setErrorByJob((s) => ({
        ...s,
        [job.jobId]: e instanceof Error ? e.message : String(e),
      }))
    } finally {
      setBusyId(null)
    }
  }

  if (jobs.length === 0) {
    return (
      <section style={{ padding: 16, color: '#666' }}>
        <h2 style={{ marginTop: 0 }}>No jobs yet</h2>
        <p>
          Browse LinkedIn job pages (<code>linkedin.com/jobs/view/...</code>)
          and they'll show up here.
        </p>
      </section>
    )
  }

  // Passing jobs first (highest analyzer score on top), then everything else
  // in the order useStoredJobs provides (newest scraped first). This surfaces
  // what batch discovery found without the user hunting through the list.
  const rank = (j: JobRow) => (j.evaluation?.status === 'passed' ? 1 : 0)
  const sorted = [...jobs].sort((a, b) => {
    const r = rank(b) - rank(a)
    if (r !== 0) return r
    return (b.evaluation?.analyzer_score ?? 0) - (a.evaluation?.analyzer_score ?? 0)
  })
  const passingCount = jobs.filter((j) => j.evaluation?.status === 'passed').length

  return (
    <section style={{ padding: 16 }}>
      <h2 style={{ marginTop: 0 }}>
        Matches
        {passingCount > 0 && (
          <span style={{ fontSize: 13, color: '#0a8500', fontWeight: 600 }}>
            {' '}
            · {passingCount} passing
          </span>
        )}
      </h2>

      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {sorted.map((job) => {
          const ev = job.evaluation
          const isBusy = busyId === job.jobId
          const err = errorByJob[job.jobId]

          return (
            <li
              key={job.jobId}
              style={{
                position: 'relative',
                border: '1px solid #e0e0e0',
                borderRadius: 4,
                padding: 12,
                paddingRight: 32,
                marginBottom: 8,
              }}
            >
              <button
                onClick={() => removeJob(job.jobId)}
                disabled={isBusy}
                title="Remove this job"
                aria-label="Remove this job"
                style={{
                  position: 'absolute',
                  top: 6,
                  right: 6,
                  width: 20,
                  height: 20,
                  lineHeight: '18px',
                  textAlign: 'center',
                  padding: 0,
                  border: 'none',
                  borderRadius: 4,
                  background: 'transparent',
                  color: '#999',
                  fontSize: 16,
                  cursor: isBusy ? 'wait' : 'pointer',
                }}
              >
                ×
              </button>
              <div style={{ fontWeight: 600 }}>{job.title}</div>
              <div style={{ fontSize: 12, color: '#666' }}>
                {job.company} · {job.location}
              </div>

              {ev ? (
                <div style={{ marginTop: 8 }}>
                  <span
                    style={{
                      fontSize: 11,
                      color: scoreColor(ev.analyzer_score),
                      fontWeight: 600,
                    }}
                  >
                    {ev.status.toUpperCase()}
                    {ev.analyzer_score != null && (
                      <> · score {ev.analyzer_score.toFixed(2)}</>
                    )}
                  </span>
                  <button
                    onClick={() => onSelect(job.jobId)}
                    style={{
                      marginLeft: 12,
                      fontSize: 12,
                      padding: '4px 10px',
                      cursor: 'pointer',
                    }}
                  >
                    View details
                  </button>
                  {(() => {
                    // Batch discovery passes jobs analyzer-only (no tailored
                    // content yet). Offer a clear one-click generate for those;
                    // a plain re-evaluate for already-tailored ones. Both run
                    // the full pipeline and auto-download on pass.
                    const needsGenerate =
                      ev.status === 'passed' &&
                      !(ev.tailored_bullets && ev.tailored_bullets.length > 0)
                    return (
                      <button
                        onClick={() => handleEvaluate(job)}
                        disabled={isBusy}
                        title={
                          needsGenerate
                            ? 'Generate tailored resume + cover letter and download'
                            : undefined
                        }
                        style={{
                          marginLeft: 8,
                          fontSize: 12,
                          padding: '4px 10px',
                          cursor: isBusy ? 'wait' : 'pointer',
                          ...(needsGenerate
                            ? {
                                background: '#0a66c2',
                                color: 'white',
                                border: 'none',
                                borderRadius: 4,
                              }
                            : {}),
                        }}
                      >
                        {isBusy
                          ? 'Working…'
                          : needsGenerate
                            ? 'Generate resume'
                            : 'Re-evaluate'}
                      </button>
                    )
                  })()}
                  {ev.status !== 'passed' && (
                    <button
                      onClick={() => handleEvaluate(job, true)}
                      disabled={isBusy}
                      title="Generate resume + cover letter anyway, bypassing the match-score gate"
                      style={{
                        marginLeft: 8,
                        fontSize: 12,
                        padding: '4px 10px',
                        cursor: isBusy ? 'wait' : 'pointer',
                      }}
                    >
                      {isBusy ? 'Tailoring…' : 'Tailor anyway'}
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ marginTop: 8 }}>
                  <button
                    onClick={() => handleEvaluate(job)}
                    disabled={isBusy}
                    style={{
                      fontSize: 12,
                      padding: '4px 10px',
                      cursor: isBusy ? 'wait' : 'pointer',
                    }}
                  >
                    {isBusy ? 'Evaluating…' : 'Evaluate'}
                  </button>
                </div>
              )}

              {err && (
                <p style={{ color: 'crimson', fontSize: 11, marginTop: 8 }}>
                  {err}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}