import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellOff, CheckCheck, CircleAlert, CircleCheck, Info, Trash2, TriangleAlert } from 'lucide-react'
import { useRealtime } from '../realtime/RealtimeContext'

// The icon shape carries the level; only warnings (low stock) wear the
// safety yellow, as everywhere else in the app.
const LEVELS = {
  success: { icon: CircleCheck, className: 'text-success' },
  info: { icon: Info, className: 'text-base-content/70' },
  warning: { icon: TriangleAlert, className: 'text-warning-ink' },
  error: { icon: CircleAlert, className: 'text-error' },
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
        className="btn btn-square btn-ghost btn-sm relative"
      >
        <Bell className="size-5" aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="num absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-[3px] bg-primary px-1 text-[10px] font-bold text-primary-content"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </div>

      <div
        tabIndex={0}
        className="dropdown-content z-40 mt-2 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-base-300 px-4 py-3">
          <span className="font-display text-lg">Notifications</span>
          <span className="flex gap-1">
            <button className="btn btn-ghost btn-xs" onClick={markAllRead} disabled={!unread}>
              <CheckCheck className="size-3.5" aria-hidden="true" />
              Mark all read
            </button>
            <button className="btn btn-ghost btn-xs" onClick={clearAll} disabled={!notifications.length} aria-label="Clear all">
              <Trash2 className="size-3.5" aria-hidden="true" />
            </button>
          </span>
        </div>

        {notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-base-content/60">
            <BellOff className="size-6" aria-hidden="true" />
            No notifications yet. Changes made by others appear here live.
          </div>
        ) : (
          <ul className="max-h-[26rem] divide-y divide-base-300 overflow-y-auto overscroll-contain">
            {notifications.map((n) => {
              const { icon: Icon, className } = LEVELS[n.level] || LEVELS.info
              return (
                <li key={n.id}>
                    <button
                      onClick={() => open(n)}
                      className={`flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-base-200 ${n.read ? '' : 'border-l-2 border-base-content bg-base-200/60'}`}
                    >
                      <Icon className={`mt-0.5 size-4 shrink-0 ${className}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{n.title}</span>
                          {!n.read && <span className="sr-only">(unread)</span>}
                        </span>
                        <span className="line-clamp-2 block text-xs text-base-content/70">{n.body}</span>
                        <span className="mt-0.5 block text-xs text-base-content/60">{ago(n.at, now)}</span>
                      </span>
                    </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
