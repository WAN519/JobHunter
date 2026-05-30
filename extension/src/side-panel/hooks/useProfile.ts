import { useCallback, useEffect, useState } from 'react'
import type { Profile } from '../../shared/types'

type State =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'loaded'; profile: Profile }

export function useProfile() {
  const [state, setState] = useState<State>({ kind: 'loading' })

  const reload = useCallback(async () => {
    const stored = await chrome.storage.local.get('profile')
    const p = stored.profile as Profile | undefined
    setState(p ? { kind: 'loaded', profile: p } : { kind: 'missing' })
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const save = useCallback(
    async (profile: Profile) => {
      await chrome.storage.local.set({ profile })
      setState({ kind: 'loaded', profile })
    },
    [],
  )

  const clear = useCallback(async () => {
    await chrome.storage.local.remove('profile')
    setState({ kind: 'missing' })
  }, [])

  return { state, save, clear, reload }
}