import { useEffect, useState } from 'react'
import { parseSearchUrls } from '../../shared/batch'
import { extractText } from '../../shared/api'
import {
  addExample,
  parseLetter,
  removeExample,
} from '../../shared/coverLetterExamples'
import type {
  BatchRunResult,
  ExtensionMessage,
  Profile,
} from '../../shared/types'
import { useSettings } from '../hooks/useSettings'

interface Props {
  onBack: () => void
  profile: Profile
  onSaveProfile: (profile: Profile) => Promise<void>
  onReplaceResume: () => void
}

export function Settings({
  onBack,
  profile,
  onSaveProfile,
  onReplaceResume,
}: Props) {
  const { settings, save } = useSettings()
  const [urlsText, setUrlsText] = useState('')
  const [interval, setIntervalMin] = useState(settings.batchIntervalMinutes)
  const [maxJobs, setMaxJobs] = useState(settings.maxJobsPerBatch)
  const [dwellMs, setDwellMs] = useState(settings.tabDwellMs)
  const [allowTitleEdits, setAllowTitleEdits] = useState(
    settings.allowTitleEdits,
  )
  const [onePage, setOnePage] = useState(settings.onePage)
  const [exRole, setExRole] = useState('')
  const [exCompany, setExCompany] = useState('')
  const [exText, setExText] = useState('')
  const [exUpload, setExUpload] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [runState, setRunState] = useState<
    | { kind: 'idle' }
    | { kind: 'started' }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' })
  const [lastBatch, setLastBatch] = useState<Record<string, unknown> | null>(
    null,
  )

  // Show the most recent batch result, live (the run finishes in the
  // background service worker and writes last_batch to storage).
  useEffect(() => {
    void chrome.storage.local
      .get('last_batch')
      .then((s) => setLastBatch((s.last_batch as Record<string, unknown>) ?? null))
    const handler = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area === 'local' && changes.last_batch) {
        setLastBatch(
          (changes.last_batch.newValue as Record<string, unknown>) ?? null,
        )
      }
    }
    chrome.storage.onChanged.addListener(handler)
    return () => chrome.storage.onChanged.removeListener(handler)
  }, [])

  // Hydrate form from settings once they load.
  useEffect(() => {
    setUrlsText(settings.searchUrls.join('\n'))
    setIntervalMin(settings.batchIntervalMinutes)
    setMaxJobs(settings.maxJobsPerBatch)
    setDwellMs(settings.tabDwellMs)
    setAllowTitleEdits(settings.allowTitleEdits)
    setOnePage(settings.onePage)
  }, [settings])

  async function handleSave() {
    await save({
      searchUrls: parseSearchUrls(urlsText),
      batchIntervalMinutes: interval,
      maxJobsPerBatch: maxJobs,
      tabDwellMs: dwellMs,
      allowTitleEdits,
      onePage,
    })
    setSavedAt(new Date().toLocaleTimeString())
  }

  async function handleAddExample() {
    await onSaveProfile(
      addExample(profile, {
        role_title: exRole.trim(),
        company: exCompany.trim() || null,
        text: exText.trim(),
      }),
    )
    setExRole('')
    setExCompany('')
    setExText('')
  }

  async function handleLetterFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-selecting the same file
    if (!file) return
    setExUpload('Reading…')
    try {
      const parsed = parseLetter(await extractText(file))
      setExRole(parsed.role_title)
      setExCompany(parsed.company ?? '')
      setExText(parsed.text)
      setExUpload('Check the fields below, then Add example.')
    } catch (err) {
      setExUpload(err instanceof Error ? err.message : String(err))
    }
  }

  const examples = profile.cover_letter_examples ?? []

  async function handleResetDiscovery() {
    // Clear the dedup (seen:) + transient listing: state so batch re-discovers
    // every job. Keeps jd:/result: so existing Matches aren't wiped.
    const all = await chrome.storage.local.get(null)
    const keys = Object.keys(all).filter(
      (k) => k.startsWith('seen:') || k.startsWith('listing:'),
    )
    if (keys.length > 0) await chrome.storage.local.remove(keys)
    setSavedAt(`reset ${keys.length} discovery keys`)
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

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 12,
          marginBottom: 16,
          padding: 10,
          background: '#f5f7fa',
          border: '1px solid #e0e0e0',
          borderRadius: 4,
        }}
      >
        <span>
          Resume: <strong>{profile.basic.name}</strong>
        </span>
        <button
          onClick={onReplaceResume}
          style={{
            padding: '4px 10px',
            border: '1px solid #0a66c2',
            background: 'white',
            color: '#0a66c2',
            borderRadius: 4,
            cursor: 'pointer',
            fontSize: 12,
          }}
        >
          Replace resume
        </button>
      </div>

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

      <label
        style={{
          display: 'flex',
          gap: 6,
          alignItems: 'flex-start',
          marginTop: 12,
          fontSize: 12,
        }}
      >
        <input
          type="checkbox"
          checked={allowTitleEdits}
          onChange={(e) => setAllowTitleEdits(e.target.checked)}
        />
        <span>
          <strong>Suggest JD-worded job titles</strong>
          <br />
          <span style={{ color: '#666' }}>
            Same function and level only (e.g. "QA Engineer" to "Software QA
            Engineer"). Each suggestion needs your approval before export.
            Titles that don't match HR records can fail a background check.
          </span>
        </span>
      </label>

      <label
        style={{
          display: 'flex',
          gap: 6,
          alignItems: 'flex-start',
          marginTop: 8,
          fontSize: 12,
        }}
      >
        <input
          type="checkbox"
          checked={onePage}
          onChange={(e) => setOnePage(e.target.checked)}
        />
        <span>
          <strong>One-page resume</strong>
          <br />
          <span style={{ color: '#666' }}>
            Tightens margins, then removes the bullets least relevant to each
            JD until the resume fits one page. Needs an uploaded .docx; your
            original file is never changed.
          </span>
        </span>
      </label>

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
        <button
          onClick={handleResetDiscovery}
          title="Clear seen/listing history so batch re-discovers every job"
          style={{
            padding: '6px 14px',
            border: '1px solid #999',
            background: 'white',
            color: '#666',
            borderRadius: 4,
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          Reset discovery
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

      {lastBatch && (
        <div
          style={{
            marginTop: 16,
            padding: 10,
            background: '#f5f7fa',
            border: '1px solid #e0e0e0',
            borderRadius: 4,
            fontSize: 12,
            color: '#333',
          }}
        >
          <strong>Last batch</strong>{' '}
          <span style={{ color: '#666' }}>
            {typeof lastBatch.at === 'string'
              ? new Date(lastBatch.at).toLocaleString()
              : ''}
          </span>
          <div style={{ marginTop: 4 }}>
            JDs opened: <b>{String(lastBatch.newJdsOpened ?? 0)}</b> · evaluated:{' '}
            <b>{String(lastBatch.jobsEvaluated ?? 0)}</b> · passing:{' '}
            <b style={{ color: '#0a8500' }}>
              {String(lastBatch.jobsPassed ?? 0)}
            </b>
          </div>
          {Array.isArray(lastBatch.errors) && lastBatch.errors.length > 0 && (
            <div style={{ marginTop: 4, color: '#8b6914' }}>
              {(lastBatch.errors as string[]).length} issue(s):{' '}
              {(lastBatch.errors as string[]).slice(0, 3).join('; ')}
            </div>
          )}
        </div>
      )}

      <h3 style={{ fontSize: 14, marginTop: 24, marginBottom: 4 }}>
        Cover letter examples
      </h3>
      <p style={{ fontSize: 11, color: '#666', margin: '0 0 8px' }}>
        Letters you've approved. New letters copy their structure and tone,
        never their facts.
      </p>
      {examples.map((ex, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 12,
            padding: '4px 0',
            borderBottom: '1px solid #eee',
          }}
        >
          <span>
            {ex.role_title}
            {ex.company ? ` · ${ex.company}` : ''}
          </span>
          <button
            onClick={() => void onSaveProfile(removeExample(profile, i))}
            style={{
              background: 'none',
              border: 'none',
              color: 'crimson',
              cursor: 'pointer',
              fontSize: 11,
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
        <label
          style={{
            padding: '4px 10px',
            border: '1px solid #0a66c2',
            color: '#0a66c2',
            borderRadius: 4,
            cursor: 'pointer',
            fontSize: 12,
          }}
        >
          Upload letter (.docx)
          <input
            type="file"
            accept=".docx"
            onChange={handleLetterFile}
            style={{ display: 'none' }}
          />
        </label>
        {exUpload && (
          <span style={{ fontSize: 11, color: '#666' }}>{exUpload}</span>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <input
          value={exRole}
          onChange={(e) => setExRole(e.target.value)}
          placeholder="Role title"
          style={{ flex: 1, padding: 4, fontSize: 12 }}
        />
        <input
          value={exCompany}
          onChange={(e) => setExCompany(e.target.value)}
          placeholder="Company (optional)"
          style={{ flex: 1, padding: 4, fontSize: 12 }}
        />
      </div>
      <textarea
        value={exText}
        onChange={(e) => setExText(e.target.value)}
        placeholder="Upload a letter above, or paste the body from the opener through the closer"
        style={{
          width: '100%',
          minHeight: 100,
          fontSize: 12,
          padding: 8,
          marginTop: 8,
          boxSizing: 'border-box',
        }}
      />
      <button
        onClick={handleAddExample}
        disabled={!exRole.trim() || !exText.trim()}
        style={{
          marginTop: 8,
          padding: '6px 14px',
          border: '1px solid #0a66c2',
          background: 'white',
          color: '#0a66c2',
          borderRadius: 4,
          cursor: 'pointer',
          fontSize: 13,
        }}
      >
        Add example
      </button>
    </section>
  )
}