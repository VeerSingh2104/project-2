import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import { onSync, pathDependsOn } from '../realtime/syncBus'

// Bursts of changes (a seed run, a busy shift) collapse into one refetch.
const SYNC_DEBOUNCE_MS = 250

// Loads `path` on mount and whenever it changes. `reload()` refetches,
// e.g. after a create/edit. Pass null to skip loading.
//
// It also stays in sync: when the realtime feed reports a change to data this
// path depends on (see realtime/syncBus.js), it refetches by itself.
//
// Each response is stored with the request key it answered, so `loading` is
// simply "the latest result isn't for the current key yet". Stale data stays
// visible while a refetch is in flight, which avoids flicker on reload.
export function useApi(path) {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState({ key: null, data: null, error: null })
  const key = path ? `${path}#${version}` : null

  useEffect(() => {
    if (!key) return
    let cancelled = false
    api(path)
      .then((data) => !cancelled && setResult({ key, data, error: null }))
      .catch((error) => !cancelled && setResult((prev) => ({ key, data: prev.data, error })))
    // Ignore responses that arrive after the path changed or the page unmounted.
    return () => {
      cancelled = true
    }
  }, [key, path])

  useEffect(() => {
    if (!path) return
    let timer
    const unsubscribe = onSync((collection) => {
      if (!pathDependsOn(path, collection)) return
      clearTimeout(timer)
      timer = setTimeout(() => setVersion((v) => v + 1), SYNC_DEBOUNCE_MS)
    })
    return () => {
      unsubscribe()
      clearTimeout(timer)
    }
  }, [path])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return {
    data: result.data,
    error: result.error,
    // A background sync refetch keeps showing the current data, so it does
    // not count as loading; only a first load or a path change does.
    loading: Boolean(key) && result.key?.split('#')[0] !== path,
    reload,
  }
}
