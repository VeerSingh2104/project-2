import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Bell, BellOff, CheckCheck, CircleAlert, CircleCheck, Info, Trash2, TriangleAlert } from 'lucide-react'
import { useRealtime } from '../realtime/RealtimeContext'

const LEVELS = {
  success: { icon: CircleCheck, className: 'bg-success/15 text-success' },
  info: { icon: Info, className: 'bg-info/15 text-info' },
  warning: { icon: TriangleAlert, className: 'bg-warning/20 text-warning-content' },
  error: { icon: CircleAlert, className: 'bg-error/15 text-error' },
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
function ago(iso, now) {
  const s = Math.round((new Date(iso).getTime() - now) / 1000)
  if (Math.abs(s) < 45) return 'just now'
  const m = Math.round(s / 60)
  if (Math.abs(m) < 60) return rtf.format(m, 'minute')
  const h = Math.round(m / 60)
  if (Math.abs(h) < 24) return rtf.format(h, 'hour')
  return rtf.format(Math.round(h / 24), 'day')
}

// Re-render every 30 s so "2 minutes ago" stays true.
function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])
  return now
}

export default function NotificationBell() {
  const { notifications, unread, markRead, markAllRead, clearAll } = useRealtime()
  const navigate = useNavigate()
  const now = useNow()

  const open = (n) => {
    markRead(n.id)
    document.activeElement?.blur() // close the dropdown
    if (n.link) navigate(n.link)
  }

  return (
    <div className="dropdown dropdown-end">
      <div
        tabIndex={0}
        role="button"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="btn btn-circle btn-ghost btn-sm relative"
      >
        <motion.span
          key={unread} // re-run the shake whenever the count changes
          animate={unread ? { rotate: [0, -16, 14, -10, 8, 0] } : {}}
          transition={{ duration: 0.6 }}
        >
          <Bell className="size-5" />
        </motion.span>
        <AnimatePresence>
          {unread > 0 && (
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 25 }}
              className="badge badge-error badge-xs absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[10px] font-bold"
            >
              {unread > 9 ? '9+' : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div
        tabIndex={0}
        className="dropdown-content z-40 mt-2 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-base-300 px-4 py-3">
          <span className="font-semibold">Notifications</span>
          <span className="flex gap-1">
            <button className="btn btn-ghost btn-xs" onClick={markAllRead} disabled={!unread}>
              <CheckCheck className="size-3.5" />
              Mark all read
            </button>
            <button className="btn btn-ghost btn-xs" onClick={clearAll} disabled={!notifications.length} aria-label="Clear all">
              <Trash2 className="size-3.5" />
            </button>
          </span>
        </div>

        {notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-sm text-base-content/50">
            <BellOff className="size-7" />
            No notifications yet. Changes made by others appear here live.
          </div>
        ) : (
          <ul className="max-h-[26rem] divide-y divide-base-200 overflow-y-auto">
            <AnimatePresence initial={false}>
              {notifications.map((n) => {
                const { icon: Icon, className } = LEVELS[n.level] || LEVELS.info
                return (
                  <motion.li
                    key={n.id}
                    layout
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                  >
                    <button
                      onClick={() => open(n)}
                      className={`flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-base-200 ${n.read ? '' : 'bg-primary/5'}`}
                    >
                      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${className}`}>
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{n.title}</span>
                          {!n.read && <span className="size-2 rounded-full bg-primary" aria-label="unread" />}
                        </span>
                        <span className="line-clamp-2 block text-xs text-base-content/70">{n.body}</span>
                        <span className="mt-0.5 block text-[11px] text-base-content/45">{ago(n.at, now)}</span>
                      </span>
                    </button>
                  </motion.li>
                )
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </div>
  )
}
