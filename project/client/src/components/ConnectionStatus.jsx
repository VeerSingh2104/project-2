import { useRealtime } from '../realtime/RealtimeContext'

const STATES = {
  live: { label: 'Live', dot: 'bg-success', tip: 'Connected: changes appear as they happen' },
  connecting: { label: 'Connecting', dot: 'bg-warning', tip: 'Connecting to live updates…' },
  reconnecting: { label: 'Reconnecting', dot: 'bg-warning', tip: 'Connection lost; retrying. Everything resyncs on reconnect.' },
  offline: { label: 'Offline', dot: 'bg-error', tip: 'You are offline. Everything resyncs when you are back.' },
}

// Whether live updates are flowing. A steady dot: a pulsing one would pull
// the eye all day for something that's only news when it changes.
export default function ConnectionStatus() {
  const { status } = useRealtime()
  const s = STATES[status] || STATES.connecting
  return (
    <div className="tooltip tooltip-bottom" data-tip={s.tip}>
      <span className="flex items-center gap-2 px-1 py-1 text-sm text-base-content/70" role="status" aria-label={s.tip}>
        <span className={`inline-flex size-2 rounded-full ${s.dot}`} aria-hidden="true" />
        <span className="hidden sm:inline">{s.label}</span>
      </span>
    </div>
  )
}
