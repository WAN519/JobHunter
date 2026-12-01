import { useCallback, useEffect, useState } from 'react'
import type { EvaluationResult, ScrapedJD } from '../../shared/types'

export interface JobRow extends ScrapedJD {
  evaluation?: EvaluationResult
}

const JD_PREFIX = 'jd:'
const RESULT_PREFIX = 'result:'

export function useStoredJobs() {
  const [jobs, setJobs] = useState<JobRow[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setLoading(true)
    const all = await chrome.storage.local.get(null)

    const results = new Map<string, EvaluationResult>()
    for (const [key, value] of Object.entries(all)) {
      if (key.startsWith(RESULT_PREFIX)) {
        results.set(key.slice(RESULT_PREFIX.length), value as EvaluationResult)
      }
    }

    const rows: JobRow[] = []
    for (const [key, value] of Object.entries(all)) {
      if (key.startsWith(JD_PREFIX)) {
        const jd = value as ScrapedJD
        rows.push({ ...jd, evaluation: results.get(jd.jobId) })
      }
    }
    // Newest scraped first
    rows.sort((a, b) => (b.scrapedAt ?? '').localeCompare(a.scrapedAt ?? ''))
    setJobs(rows)
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
    const handler = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return
      if (
        Object.keys(changes).some(
          (k) => k.startsWith(JD_PREFIX) || k.startsWith(RESULT_PREFIX),
        )
      ) {
        void refresh()
      }
    }
    chrome.storage.onChanged.addListener(handler)
    return () => chrome.storage.onChanged.removeListener(handler)
  }, [refresh])

  const saveEvaluation = useCallback(
    async (jobId: string, evaluation: EvaluationResult) => {
      await chrome.storage.local.set({ [`${RESULT_PREFIX}${jobId}`]: evaluation })
      await refresh()
    },
    [refresh],
  )

  const removeJob = useCallback(
    async (jobId: string) => {
      // Drop the job + its result and listing. Keep seen:<id> so batch
      // discovery won't re-surface a job the user deliberately removed.
      await chrome.storage.local.remove([
        `${JD_PREFIX}${jobId}`,
        `${RESULT_PREFIX}${jobId}`,
        `listing:${jobId}`,
      ])
      await refresh()
    },
    [refresh],
  )

  return { jobs, loading, refresh, saveEvaluation, removeJob }
}