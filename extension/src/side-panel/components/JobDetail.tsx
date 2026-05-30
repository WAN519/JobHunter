import type { JobRow } from '../hooks/useStoredJobs'
import { BulletDiff } from './BulletDiff'
import { CoverLetterPreview } from './CoverLetterPreview'

interface Props {
  job: JobRow
  onBack: () => void
}

export function JobDetail({ job, onBack }: Props) {
  const ev = job.evaluation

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
          <div style={{ marginBottom: 16, fontSize: 12, color: '#666' }}>
            <strong style={{ color: '#0a8500' }}>PASSED</strong>
            {ev.analyzer_score != null && (
              <> · score {ev.analyzer_score.toFixed(2)}</>
            )}
            {ev.stage_alignment && <> · {ev.stage_alignment}</>}
            <> · ${(ev.total_cost_usd ?? 0).toFixed(4)} spent</>
          </div>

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

          {ev.cover_letter && (
            <>
              <h3 style={{ fontSize: 14, marginBottom: 8, marginTop: 16 }}>
                Cover letter
              </h3>
              <CoverLetterPreview letter={ev.cover_letter} />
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