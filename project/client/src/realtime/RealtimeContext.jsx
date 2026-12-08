import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { io } from 'socket.io-client'
import { toast } from 'sonner'
import { api, BASE_URL, tokenStore } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { publishSync } from './syncBus'

const RealtimeContext = createContext(null)

const MAX_STORED = 50
const POPUP_BATCH_MS = 350
const MAX_SEPARATE_POPUPS = 3
const storageKey = (userId) => `inventory.notifications.${userId}`

function loadStored(userId) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(userId))) || []
  } catch {
    return []
  }
}

/**
 * Owns the live connection while someone is signed in:
 *  - connects with the same token as the API (re-read on every reconnect);
 *  - forwards each change to the sync bus, so affected data refetches;
 *  - turns notifications into popups (batched when many arrive at once) and
 *    keeps the last 50 in a per-user list for the notification bell;
 *  - after any disconnect, resyncs everything on reconnect, so nothing missed
 *    while offline stays stale.
 * Status: 'connecting' | 'live' | 'reconnecting' | 'offline'.
 */
export function RealtimeProvider({ children }) {
  const { user, refreshUser } = useAuth()
  const navigate = useNavigate()
  const userId = user?.id
  const [status, setStatus] = useState('connecting')
  // Per-user history, restored on sign-in. Swapped during render when the
  // signed-in user changes (React's "adjust state on prop change" pattern).
  const [store, setStore] = useState(() => ({ owner: userId, list: userId ? loadStored(userId) : [] }))
  if (store.owner !== userId) setStore({ owner: userId, list: userId ? loadStored(userId) : [] })
  const notifications = store.list
  const setNotifications = useCallback((update) => setStore((s) => ({ ...s, list: update(s.list) })), [])
  const popupQueue = useRef([])
  const popupTimer = useRef(null)

  useEffect(() => {
    if (userId) localStorage.setItem(storageKey(userId), JSON.stringify(notifications.slice(0, MAX_STORED)))
  }, [userId, notifications])

  const flushPopups = useCallback(() => {
    const batch = popupQueue.current
    popupQueue.current = []
    if (batch.length === 0) return
    const show = (n) =>
      (toast[n.level] || toast)(n.title, {
        description: n.body,
        action: n.link ? { label: 'View', onClick: () => navigate(n.link) } : undefined,
      })
    const important = batch.filter((n) => n.important)
    const rest = batch.filter((n) => !n.important)
    important.forEach(show)
    if (rest.length <= MAX_SEPARATE_POPUPS) rest.forEach(show)
    else toast.info(`${rest.length} updates`, { description: `Latest: ${rest.at(-1).title}. Open the bell to see them all.` })
  }, [navigate])

  useEffect(() => {
    if (!userId) return
    const socket = io(BASE_URL || undefined, {
      auth: (cb) => cb({ token: tokenStore.get() }),
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    })
    let everConnected = false
    let retryTimer

    socket.on('connect', () => {
      setStatus('live')
      // Anything could have changed while we were away: refetch it all.
      if (everConnected) {
        publishSync('*')
        refreshUser().catch(() => {})
      }
      everConnected = true
    })

    socket.on('disconnect', (reason) => {
      setStatus(navigator.onLine ? 'reconnecting' : 'offline')
      // The server dropped us on purpose (password, role or account change).
      // Reconnect with whatever token we now hold; the handshake decides.
      if (reason === 'io server disconnect') retryTimer = setTimeout(() => socket.connect(), 1000)
    })

    socket.on('connect_error', (err) => {
      setStatus(navigator.onLine ? 'reconnecting' : 'offline')
      if (err.data?.status === 401) {
        // Ask the API: if this token is really dead, api() signs us out with a
        // message; if it is fine (just replaced), try the socket again.
        api('/auth/me')
          .then(() => {
            retryTimer = setTimeout(() => socket.connect(), 2000)
          })
          .catch(() => {})
      }
    })

    socket.on('change', (event) => {
      publishSync(event.collection)
      if (event.collection === 'me') refreshUser().catch(() => {})
      if (event.collection === '*') return

      const fromMe = event.actorId && event.actorId === userId
      const fresh = (event.notifications || [])
        .filter((n) => n.important || !fromMe)
        .map((n, i) => ({ ...n, id: `${event.at}-${event.docId}-${i}`, at: event.at || new Date().toISOString(), read: false }))
      if (fresh.length === 0) return

      setNotifications((prev) => [...fresh.toReversed(), ...prev].slice(0, MAX_STORED))
      popupQueue.current.push(...fresh)
      clearTimeout(popupTimer.current)
      popupTimer.current = setTimeout(flushPopups, POPUP_BATCH_MS)
    })

    const goOffline = () => setStatus('offline')
    const goOnline = () => !socket.connected && socket.connect()
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)

    return () => {
      clearTimeout(retryTimer)
      clearTimeout(popupTimer.current)
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
      socket.disconnect()
      setStatus('connecting')
    }
  }, [userId, refreshUser, flushPopups, setNotifications])

  const markAllRead = useCallback(() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true }))), [setNotifications])
  const markRead = useCallback(
    (id) => setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n))),
    [setNotifications]
  )
  const clearAll = useCallback(() => setNotifications(() => []), [setNotifications])

  const value = {
    status,
    notifications,
    unread: notifications.filter((n) => !n.read).length,
    markRead,
    markAllRead,
    clearAll,
  }
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRealtime() {
  const ctx = useContext(RealtimeContext)
  if (!ctx) throw new Error('useRealtime must be used inside <RealtimeProvider>')
  return ctx
}
