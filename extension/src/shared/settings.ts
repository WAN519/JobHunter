// Persisted JobHunter settings. Reads/writes chrome.storage.local under
// the `settings` key. Defaults merge in to backfill missing fields after
// schema additions.

export interface JobHunterSettings {
  searchUrls: string[]
  batchIntervalMinutes: number
  maxJobsPerBatch: number
  tabDwellMs: number
}

export const DEFAULT_SETTINGS: JobHunterSettings = {
  searchUrls: [],
  batchIntervalMinutes: 360, // 6 hours
  maxJobsPerBatch: 20,
  tabDwellMs: 6000,
}

const SETTINGS_KEY = 'settings'

export async function loadSettings(): Promise<JobHunterSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY)
  const raw = stored[SETTINGS_KEY] as Partial<JobHunterSettings> | undefined
  return { ...DEFAULT_SETTINGS, ...(raw ?? {}) }
}

export async function saveSettings(
  settings: JobHunterSettings,
): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings })
}

export function mergeWithDefaults(
  partial: Partial<JobHunterSettings>,
): JobHunterSettings {
  return { ...DEFAULT_SETTINGS, ...partial }
}