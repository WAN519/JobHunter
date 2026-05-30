import { useState } from 'react'
import { evaluate } from '../../shared/api'
import type { EvaluationResult, Profile } from '../../shared/types'
import type { JobRow } from '../hooks/useStoredJobs'

interface Props {
  jobs: JobRow[]
  profile: Profile
  onSelect: (jobId: string) => void
  saveEvaluation: (
    jobId: string,
    evaluation: EvaluationResult,
  ) => Promise<void>
}

function scoreColor(score?: number | null): string {
  if (score == null) return '#888'
  if (score >= 0.7) return '#0a8500'
  if (score >= 0.5) return '#b8860b'
  return '#c41e3a'
}

export function MatchesList({ jobs, profile, onSelect, saveEvaluation }: Props) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [errorByJob, setErrorByJob] = useState<Record<string, string>>({})

  async function handleEvaluate(job: JobRow) {
    setBusyId(job.jobId)
    setErrorByJob((s) => ({ ...s, [job.jobId]: '' }))
    try {
      const result = await evaluate(job.description, profile)
      await saveEvaluation(job.jobId, result)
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

  return (
    <section style={{ padding: 16 }}>
      <h2 style={{ marginTop: 0 }}>Matches</h2>

      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {jobs.map((job) => {
          const ev = job.evaluation
          const isBusy = busyId === job.jobId
          const err = errorByJob[job.jobId]

          return (
            <li
              key={job.jobId}
              style={{
                border: '1px solid #e0e0e0',
                borderRadius: 4,
                padding: 12,
                marginBottom: 8,
              }}
            >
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