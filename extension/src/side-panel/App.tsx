import { useEffect, useState } from 'react'
import { getHealth } from '../shared/api'
import { JobDetail } from './components/JobDetail'
import { MatchesList } from './components/MatchesList'
import { Onboarding } from './components/Onboarding'
import { Settings } from './components/Settings'
import { useProfile } from './hooks/useProfile'
import { useStoredJobs } from './hooks/useStoredJobs'

type View =
  | { kind: 'matches' }
  | { kind: 'detail'; jobId: string }
  | { kind: 'settings' }
  | { kind: 'replace-resume' }
type HealthState =
  | { status: 'checking' }
  | { status: 'ok' }
  | { status: 'error' }

function BackendBadge({ state }: { state: HealthState }) {
  const color =
    state.status === 'ok'
      ? '#0a8500'
      : state.status === 'error'
        ? '#c41e3a'
        : '#888'
  const label =
    state.status === 'ok'
      ? 'backend online'
      : state.status === 'error'
        ? 'backend offline'
        : 'connecting'
  return (
    <span
      style={{
        display: 'inline-block',
        fontSize: 10,
        color,
        letterSpacing: 0.5,
      }}
    >
      ● {label}
    </span>
  )
}

export default function App() {
  const [health, setHealth] = useState<HealthState>({ status: 'checking' })
  const profileHook = useProfile()
  const { jobs, saveEvaluation, removeJob } = useStoredJobs()
  const [view, setView] = useState<View>({ kind: 'matches' })

  useEffect(() => {
    getHealth()
      .then(() => setHealth({ status: 'ok' }))
      .catch(() => setHealth({ status: 'error' }))
  }, [])

  return (
    <main
      style={{
        fontFamily: 'system-ui, sans-serif',
        fontSize: 14,
        color: '#1d1d1d',
        minHeight: '100vh',
      }}
    >
      <header
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid #e0e0e0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <strong style={{ fontSize: 16 }}>JobHunter</strong>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            onClick={() =>
              setView((v) =>
                v.kind === 'settings' ? { kind: 'matches' } : { kind: 'settings' },
              )
            }
            style={{
              background: 'none',
              border: 'none',
              color: '#0a66c2',
              cursor: 'pointer',
              padding: 0,
              fontSize: 12,
            }}
          >
            Settings
          </button>
          <BackendBadge state={health} />
        </div>
      </header>

      {profileHook.state.kind === 'loading' && (
        <p style={{ padding: 16, color: '#666' }}>Loading profile…</p>
      )}

      {profileHook.state.kind === 'missing' && (
        <Onboarding onComplete={profileHook.save} />
      )}

      {profileHook.state.kind === 'loaded' && view.kind === 'settings' && (
        <Settings
          onBack={() => setView({ kind: 'matches' })}
          profile={profileHook.state.profile}
          onSaveProfile={profileHook.save}
          onReplaceResume={() => setView({ kind: 'replace-resume' })}
        />
      )}

      {profileHook.state.kind === 'loaded' &&
        view.kind === 'replace-resume' &&
        (() => {
          const previous = profileHook.state.profile
          return (
            <Onboarding
              onCancel={() => setView({ kind: 'settings' })}
              onComplete={async (next) => {
                // Approved letters aren't part of the resume; carry them over.
                await profileHook.save({
                  ...next,
                  cover_letter_examples: previous.cover_letter_examples,
                })
                setView({ kind: 'settings' })
              }}
            />
          )
        })()}

      {profileHook.state.kind === 'loaded' && view.kind === 'matches' && (
        <MatchesList
          jobs={jobs}
          profile={profileHook.state.profile}
          onSelect={(jobId) => setView({ kind: 'detail', jobId })}
          saveEvaluation={saveEvaluation}
          removeJob={removeJob}
        />
      )}

      {profileHook.state.kind === 'loaded' &&
        view.kind === 'detail' &&
        (() => {
          const job = jobs.find((j) => j.jobId === view.jobId)
          if (!job) {
            return (
              <p style={{ padding: 16 }}>
                Job no longer in storage.{' '}
                <button onClick={() => setView({ kind: 'matches' })}>
                  Back
                </button>
              </p>
            )
          }
          return (
            <JobDetail
              job={job}
              profile={profileHook.state.profile}
              onBack={() => setView({ kind: 'matches' })}
              onSaveProfile={profileHook.save}
            />
          )
        })()}
    </main>
  )
}