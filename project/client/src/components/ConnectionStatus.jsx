import { AnimatePresence, motion } from 'motion/react'
import { useRealtime } from '../realtime/RealtimeContext'

const STATES = {
  live: { label: 'Live', dot: 'bg-success', ping: true, tip: 'Connected: changes appear as they happen' },
  connecting: { label: 'Connecting', dot: 'bg-warning', tip: 'Connecting to live updates…' },
  reconnecting: { label: 'Reconnecting', dot: 'bg-warning', tip: 'Connection lost; retrying. Everything resyncs on reconnect.' },
  offline: { label: 'Offline', dot: 'bg-error', tip: 'You are offline. Everything resyncs when you are back.' },
}

// Small pill showing whether live updates are flowing.
export default function ConnectionStatus() {
  const { status } = useRealtime()
  const s = STATES[status] || STATES.connecting
  return (
    <div className="tooltip tooltip-bottom" data-tip={s.tip}>
      <span className="flex items-center gap-2 rounded-full border border-base-300 bg-base-100 px-2.5 py-1 text-xs font-medium">
        <span className="relative flex size-2">
          {s.ping && <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-70 ${s.dot}`} />}
          <span className={`relative inline-flex size-2 rounded-full ${s.dot}`} />
        </span>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={s.label}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="hidden sm:inline"
          >
            {s.label}
          </motion.span>
        </AnimatePresence>
      </span>
    </div>
  )
}
