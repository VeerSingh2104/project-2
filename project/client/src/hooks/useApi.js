import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'

// Loads `path` on mount and whenever it changes. `reload()` refetches,
// e.g. after a create/edit. Pass null to skip loading.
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

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return {
    data: result.data,
    error: result.error,
    loading: Boolean(key) && result.key !== key,
    reload,
  }
}
