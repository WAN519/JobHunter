import { useEffect, useState } from 'react'
import { parseSearchUrls } from '../../shared/batch'
import type { BatchRunResult, ExtensionMessage } from '../../shared/types'
import { useSettings } from '../hooks/useSettings'

interface Props {
  onBack: () => void
}

export function Settings({ onBack }: Props) {
  const { settings, save } = useSettings()
  const [urlsText, setUrlsText] = useState('')
  const [interval, setIntervalMin] = useState(settings.batchIntervalMinutes)
  const [maxJobs, setMaxJobs] = useState(settings.maxJobsPerBatch)
  const [dwellMs, setDwellMs] = useState(settings.tabDwellMs)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [runState, setRunState] = useState<
    | { kind: 'idle' }
    | { kind: 'started' }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' })

  // Hydrate form from settings once they load.
  useEffect(() => {
    setUrlsText(settings.searchUrls.join('\n'))
    setIntervalMin(settings.batchIntervalMinutes)
    setMaxJobs(settings.maxJobsPerBatch)
    setDwellMs(settings.tabDwellMs)
  }, [settings])

  async function handleSave() {
    await save({
      searchUrls: parseSearchUrls(urlsText),
      batchIntervalMinutes: interval,
      maxJobsPerBatch: maxJobs,
      tabDwellMs: dwellMs,
    })
    setSavedAt(new Date().toLocaleTimeString())
  }

  async function handleRunNow() {
    setRunState({ kind: 'started' })
    const msg: ExtensionMessage = { type: 'BATCH_RUN_NOW' }
    try {
      const resp = (await chrome.runtime.sendMessage(msg)) as {
        ok: boolean
        result?: BatchRunResult
      }
      if (!resp?.ok) throw new Error('service worker returned not-ok')
    } catch (e) {
      setRunState({
        kind: 'error',
        message: e instanceof Error ? e.message : String(e),
      })
    }
  }

  const accepted = parseSearchUrls(urlsText)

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

      <h2 style={{ marginTop: 0 }}>Settings</h2>

      <label style={{ display: 'block', fontSize: 12, fontWeight: 600 }}>
        LinkedIn search URLs
      </label>
      <p style={{ fontSize: 11, color: '#666', margin: '4px 0' }}>
        One per line. Only <code>linkedin.com/jobs/*</code> URLs are kept.
      </p>
      <textarea
        value={urlsText}
        onChange={(e) => setUrlsText(e.target.value)}
        placeholder="https://www.linkedin.com/jobs/search/?keywords=AI%20Engineer&location=Seattle"
        style={{
          width: '100%',
          minHeight: 100,
          fontFamily: 'ui-monospace, monospace',
          fontSize: 11,
          padding: 8,
          boxSizing: 'border-box',
        }}
      />
      <p style={{ fontSize: 11, color: '#666', margin: '4px 0' }}>
        {accepted.length} valid URL{accepted.length === 1 ? '' : 's'}
      </p>

      <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
        <label style={{ flex: 1, fontSize: 12, fontWeight: 600 }}>
          Schedule (minutes)
          <input
            type="number"
            min={5}
            value={interval}
            onChange={(e) => setIntervalMin(Number(e.target.value))}
            style={{
              display: 'block',
              width: '100%',
              padding: 4,
              fontSize: 12,
              marginTop: 4,
              boxSizing: 'border-box',
            }}
          />
        </label>
        <label style={{ flex: 1, fontSize: 12, fontWeight: 600 }}>
          Max jobs / batch
          <input
            type="number"
            min={1}
            value={maxJobs}
            onChange={(e) => setMaxJobs(Number(e.target.value))}
            style={{
              display: 'block',
              width: '100%',
              padding: 4,
              fontSize: 12,
              marginTop: 4,
              boxSizing: 'border-box',
            }}
          />
        </label>
        <label style={{ flex: 1, fontSize: 12, fontWeight: 600 }}>
          Tab dwell (ms)
          <input
            type="number"
            min={1000}
            value={dwellMs}
            onChange={(e) => setDwellMs(Number(e.target.value))}
            style={{
              display: 'block',
              width: '100%',
              padding: 4,
              fontSize: 12,
              marginTop: 4,
              boxSizing: 'border-box',
            }}
          />
        </label>
      </div>

      <div style={{ marginTop: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
        <button
          onClick={handleSave}
          style={{
            padding: '6px 14px',
            background: '#0a66c2',
            color: 'white',
            border: 'none',
            borderRadius: 4,
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          Save
        </button>
        <button
          onClick={handleRunNow}
          disabled={runState.kind === 'started' || accepted.length === 0}
          style={{
            padding: '6px 14px',
            border: '1px solid #0a66c2',
            background: 'white',
            color: '#0a66c2',
            borderRadius: 4,
            cursor:
              runState.kind === 'started' ? 'wait' : 'pointer',
            fontSize: 13,
          }}
        >
          {runState.kind === 'started' ? 'Running…' : 'Run batch now'}
        </button>
        {savedAt && (
          <span style={{ fontSize: 11, color: '#0a8500' }}>
            saved {savedAt}
          </span>
        )}
        {runState.kind === 'started' && (
          <span style={{ fontSize: 11, color: '#666' }}>
            started in background — results appear in Matches as tabs finish.
          </span>
        )}
        {runState.kind === 'error' && (
          <span style={{ fontSize: 11, color: 'crimson' }}>
            {runState.message}
          </span>
        )}
      </div>
    </section>
  )
}