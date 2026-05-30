import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_SETTINGS,
  type JobHunterSettings,
  loadSettings,
  saveSettings,
} from '../../shared/settings'

export function useSettings() {
  const [settings, setSettings] = useState<JobHunterSettings>(DEFAULT_SETTINGS)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setLoading(true)
    setSettings(await loadSettings())
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const save = useCallback(async (next: JobHunterSettings) => {
    await saveSettings(next)
    setSettings(next)
  }, [])

  return { settings, loading, save, refresh }
}