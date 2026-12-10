import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, ArrowRight, Lock, MessageSquare, Pencil, Plus, Send } from 'lucide-react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { Card, ErrorBanner, Loading } from './ui'

const NOTE_MAX = 1000

// Markers are neutral: the verb says what happened. Only notes, the one
// thing people write by hand, get the solid graphite marker.
const TYPES = {
  created: { icon: Plus, tone: 'bg-base-100 text-base-content border border-base-300', verb: 'created this item' },
  updated: { icon: Pencil, tone: 'bg-base-100 text-base-content border border-base-300', verb: 'edited' },
  archived: { icon: Archive, tone: 'bg-base-100 text-base-content border border-base-300', verb: 'archived this item' },
  restored: { icon: ArchiveRestore, tone: 'bg-base-100 text-base-content border border-base-300', verb: 'restored this item' },
  note: { icon: MessageSquare, tone: 'bg-primary text-primary-content', verb: 'left a note' },
}

const FIELD_LABELS = {
  name: 'Name',
  description: 'Description',
  unit: 'Unit',
  reorderLevel: 'Reorder level',
  category: 'Category',
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'changes', label: 'Changes', match: (e) => e.type !== 'note' },
  { key: 'notes', label: 'Notes', match: (e) => e.type === 'note' },
]

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const show = (v) => (v === null || v === undefined || v === '' ? '(empty)' : String(v))

// Goal 9: one timeline per item (creation, every field change with old and
// new value and who made it, archive/restore, and notes), newest first.
// Read-only by design: there is no edit or delete anywhere, for anyone.
// Stays live: a note or edit by someone else refetches via the sync bus.
export default function ItemTimeline({ itemId }) {
  const { data, error, loading, reload } = useApi(`/items/${itemId}/timeline`)
  const [filter, setFilter] = useState('all')
  const events = [...(data?.events || [])].reverse()
  const active = FILTERS.find((f) => f.key === filter)
  const visible = active.match ? events.filter(active.match) : events
  const noteCount = events.filter((e) => e.type === 'note').length

  return (
    <Card
      title="History and notes"
      actions={
        <span className="flex items-center gap-1.5 text-xs text-base-content/60" title="Entries can't be edited or deleted, by anyone">
          <Lock className="size-3.5" aria-hidden="true" />
          Permanent record
        </span>
      }
    >
      <NoteComposer itemId={itemId} onAdded={reload} />

      <div className="flex items-center justify-between gap-2">
        <div role="tablist" className="tabs tabs-box tabs-sm w-fit">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              className={`tab ${filter === f.key ? 'tab-active' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              {f.key === 'notes' && noteCount > 0 && <span className="num ml-1">({noteCount})</span>}
            </button>
          ))}
        </div>
        {data && (
          <span className="num text-xs text-base-content/60">
            {events.length} entr{events.length === 1 ? 'y' : 'ies'}
          </span>
        )}
      </div>

      <ErrorBanner error={error} />
      {loading && !data ? (
        <Loading />
      ) : visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-base-content/60">
          {filter === 'notes' ? 'No notes yet. Add the first one above.' : 'Nothing here yet.'}
        </p>
      ) : (
        <ol className="relative ml-4 border-l border-base-300 pl-6">
          {/* initial={false}: what's already there just shows; only an entry
              that arrives while you watch (your note, someone's edit) fades in. */}
          <AnimatePresence initial={false}>
            {visible.map((e) => (
              <TimelineEntry key={e.id} event={e} />
            ))}
          </AnimatePresence>
        </ol>
      )}
    </Card>
  )
}

function TimelineEntry({ event }) {
  const { icon: Icon, tone, verb } = TYPES[event.type] || TYPES.updated
  const changed = event.changes?.length
  return (
    <motion.li
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="relative pb-6 last:pb-1"
    >
      <span className={`absolute top-0 -left-[2.4rem] grid size-7 place-items-center rounded-full ring-4 ring-base-100 ${tone}`}>
        <Icon className="size-3.5" aria-hidden="true" />
      </span>

      <p className="text-sm">
        <span className="font-semibold">{event.actor?.name ?? 'Unknown user'}</span>{' '}
        {event.actor?.role && <span className="mr-1 text-base-content/60 capitalize">({event.actor.role})</span>}
        <span className="text-base-content/70">
          {verb}
          {event.type === 'updated' && ` ${changed} field${changed === 1 ? '' : 's'}`}
        </span>
      </p>
      <time className="num text-xs text-base-content/60" dateTime={event.at}>
        {when.format(new Date(event.at))}
      </time>

      {event.type === 'updated' && (
        <ul className="mt-2 space-y-1.5 rounded-box bg-base-200 p-3 text-sm">
          {event.changes.map((c) => (
            <li key={c.field} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="w-28 shrink-0 text-base-content/65">
                {FIELD_LABELS[c.field] || c.field}
              </span>
              <span className="max-w-full truncate text-base-content/60 line-through decoration-base-content/40" title={show(c.from)}>
                {show(c.from)}
              </span>
              <ArrowRight className="size-3.5 shrink-0 self-center text-base-content/50" aria-label="changed to" />
              <span className="max-w-full truncate font-semibold" title={show(c.to)}>
                {show(c.to)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {event.type === 'note' && (
        <blockquote className="mt-2 max-w-prose border-l-2 border-base-content/30 py-1 pl-3 text-sm whitespace-pre-wrap">
          {event.note}
        </blockquote>
      )}
    </motion.li>
  )
}

function NoteComposer({ itemId, onAdded }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const trimmed = text.trim()

  async function submit(e) {
    e?.preventDefault()
    if (!trimmed || saving) return
    setError(null)
    setSaving(true)
    try {
      await api(`/items/${itemId}/notes`, { method: 'POST', body: { text: trimmed } })
      setText('')
      toast.success('Note added')
      onAdded()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <ErrorBanner error={error} />
      <textarea
        rows={2}
        maxLength={NOTE_MAX}
        value={text}
        onChange={(e) => setText(e.target.value)}
        // Ctrl/Cmd + Enter sends, like most chat and comment boxes.
        onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && submit(e)}
        placeholder="Leave a note about this item, e.g. a damaged batch, a supplier change…"
        aria-label="New note"
        className="textarea w-full"
      />
      <div className="flex items-center justify-between gap-2 text-xs text-base-content/60">
        <span>
          Notes are permanent and can't be edited or deleted.{' '}
          <span className={`num ${text.length > NOTE_MAX * 0.9 ? 'text-warning-ink' : ''}`}>
            {text.length}/{NOTE_MAX}
          </span>
        </span>
        <button type="submit" disabled={!trimmed || saving} className="btn btn-primary btn-sm shadow-none">
          {saving ? <span className="loading loading-spinner loading-xs" /> : <Send className="size-4" aria-hidden="true" />}
          Add note
        </button>
      </div>
    </form>
  )
}
