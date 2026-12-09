import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, ArrowRight, History, Lock, MessageSquare, Pencil, Send, Sparkles } from 'lucide-react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { Card, ErrorBanner, Loading } from './ui'

const NOTE_MAX = 1000

const TYPES = {
  created: { icon: Sparkles, tone: 'bg-primary text-primary-content', verb: 'created this item' },
  updated: { icon: Pencil, tone: 'bg-info text-info-content', verb: 'edited' },
  archived: { icon: Archive, tone: 'bg-warning text-warning-content', verb: 'archived this item' },
  restored: { icon: ArchiveRestore, tone: 'bg-success text-success-content', verb: 'restored this item' },
  note: { icon: MessageSquare, tone: 'bg-secondary text-secondary-content', verb: 'left a note' },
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
      title="History & notes"
      icon={History}
      actions={
        <span className="flex items-center gap-1.5 text-xs text-base-content/50" title="Entries can't be edited or deleted, by anyone">
          <Lock className="size-3.5" />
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
              className={`tab relative ${filter === f.key ? 'text-primary-content' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {filter === f.key && (
                <motion.span
                  layoutId={`timeline-filter-${itemId}`}
                  className="absolute inset-0 rounded-field bg-primary"
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                />
              )}
              <span className="relative">
                {f.label}
                {f.key === 'notes' && noteCount > 0 && ` (${noteCount})`}
              </span>
            </button>
          ))}
        </div>
        <span className="text-xs text-base-content/50">
          {events.length} entr{events.length === 1 ? 'y' : 'ies'}
        </span>
      </div>

      <ErrorBanner error={error} />
      {loading && !data ? (
        <Loading />
      ) : visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-base-content/50">
          {filter === 'notes' ? 'No notes yet. Add the first one above.' : 'Nothing here yet.'}
        </p>
      ) : (
        <ol className="relative ml-4 border-l-2 border-base-300 pl-6">
          <AnimatePresence initial={false}>
            {visible.map((e, i) => (
              <TimelineEntry key={e.id} event={e} delay={data && i < 12 ? i * 0.04 : 0} />
            ))}
          </AnimatePresence>
        </ol>
      )}
    </Card>
  )
}

function TimelineEntry({ event, delay }) {
  const { icon: Icon, tone, verb } = TYPES[event.type] || TYPES.updated
  const changed = event.changes?.length
  return (
    <motion.li
      layout
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.35, delay }}
      className="relative pb-6 last:pb-1"
    >
      <span className={`absolute top-0 -left-[2.4rem] grid size-8 place-items-center rounded-full shadow ring-4 ring-base-100 ${tone}`}>
        <Icon className="size-4" />
      </span>

      <p className="text-sm">
        <span className="font-semibold">{event.actor?.name ?? 'Unknown user'}</span>{' '}
        {event.actor?.role && <span className="badge badge-ghost badge-xs mr-1 align-middle capitalize">{event.actor.role}</span>}
        <span className="text-base-content/70">
          {verb}
          {event.type === 'updated' && ` ${changed} field${changed === 1 ? '' : 's'}`}
        </span>
      </p>
      <time className="text-xs text-base-content/50" dateTime={event.at}>
        {when.format(new Date(event.at))}
      </time>

      {event.type === 'updated' && (
        <ul className="mt-2 space-y-1.5 rounded-box border border-base-300 bg-base-200/40 p-3 text-sm">
          {event.changes.map((c) => (
            <li key={c.field} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="w-28 shrink-0 text-xs font-medium tracking-wide text-base-content/60 uppercase">
                {FIELD_LABELS[c.field] || c.field}
              </span>
              <span className="max-w-full truncate rounded bg-error/10 px-1.5 text-error line-through decoration-error/40" title={show(c.from)}>
                {show(c.from)}
              </span>
              <ArrowRight className="size-3.5 shrink-0 self-center text-base-content/40" />
              <span className="max-w-full truncate rounded bg-success/10 px-1.5 font-medium text-success" title={show(c.to)}>
                {show(c.to)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {event.type === 'note' && (
        <blockquote className="mt-2 rounded-box rounded-tl-none border border-secondary/20 bg-secondary/5 px-4 py-3 text-sm whitespace-pre-wrap">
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
      <div className="flex items-center justify-between gap-2 text-xs text-base-content/50">
        <span>
          Notes are permanent and can't be edited or deleted.{' '}
          <span className={text.length > NOTE_MAX * 0.9 ? 'text-warning-ink' : ''}>
            {text.length}/{NOTE_MAX}
          </span>
        </span>
        <button type="submit" disabled={!trimmed || saving} className="btn btn-primary btn-sm">
          {saving ? <span className="loading loading-spinner loading-xs" /> : <Send className="size-4" />}
          Add note
        </button>
      </div>
    </form>
  )
}
