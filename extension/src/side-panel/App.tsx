import { useEffect, useState } from 'react'
import { getHealth } from '../shared/api'

type HealthState =
  | { status: 'checking' }
  | { status: 'ok' }
  | { status: 'error'; message: string }

export default function App() {
  const [health, setHealth] = useState<HealthState>({ status: 'checking' })

  useEffect(() => {
    getHealth()
      .then(() => setHealth({ status: 'ok' }))
      .catch((e: unknown) =>
        setHealth({
          status: 'error',
          message: e instanceof Error ? e.message : String(e),
        }),
      )
  }, [])

  return (
    <main
      style={{
        padding: 16,
        fontFamily: 'system-ui, sans-serif',
        fontSize: 14,
        lineHeight: 1.5,
      }}
    >
      <h1 style={{ margin: 0, fontSize: 18 }}>JobHunter</h1>
      <p style={{ color: '#666', marginTop: 4 }}>
        AI job-search agent — scaffold ready.
      </p>

      <section style={{ marginTop: 16 }}>
        <strong>Backend:</strong>{' '}
        {health.status === 'checking' && <span>checking…</span>}
        {health.status === 'ok' && (
          <span style={{ color: 'green' }}>connected</span>
        )}
        {health.status === 'error' && (
          <span style={{ color: 'crimson' }} title={health.message}>
            unreachable
          </span>
        )}
      </section>

      <section style={{ marginTop: 24, color: '#888', fontSize: 12 }}>
        <p>Pipelines wire up in upcoming tasks:</p>
        <ul style={{ paddingLeft: 20 }}>
          <li>#8 — LinkedIn content scripts</li>
          <li>#9 — batch scraping via chrome.alarms</li>
          <li>#10 — review UI (matches list, diff, preview)</li>
        </ul>
      </section>
    </main>
  )
}