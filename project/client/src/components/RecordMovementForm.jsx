import { useState } from 'react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { toast } from 'sonner'
import { motion } from 'motion/react'
import { ArrowDownToLine, ArrowRightLeft, ArrowUpFromLine, Check, SlidersHorizontal } from 'lucide-react'
import { Button, ErrorBanner, Field, Input, Select } from './ui'

const KIND_LABELS = {
  receipt: 'Receipt (stock in)',
  issue: 'Issue (stock out)',
  transfer: 'Transfer',
  adjustment: 'Adjustment',
}
const KIND_ICONS = {
  receipt: ArrowDownToLine,
  issue: ArrowUpFromLine,
  transfer: ArrowRightLeft,
  adjustment: SlidersHorizontal,
}

// Records one movement against an item. The choices offered mirror the server
// rules (staff: no adjustments, only assigned locations as the source), but the
// server is what enforces them.
export default function RecordMovementForm({ item, locations, stock, onRecorded }) {
  const { isManager } = useAuth()
  const kinds = isManager ? Object.keys(KIND_LABELS) : ['receipt', 'issue', 'transfer']
  const actable = locations.filter((l) => l.assignedToMe)

  const [form, setForm] = useState({
    kind: 'receipt',
    location: actable[0]?.id || '',
    toLocation: '',
    quantity: '',
    reason: '',
    note: '',
  })
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const set = (f) => (e) => setForm((prev) => ({ ...prev, [f]: e.target.value }))
  const fieldError = (f) => error?.details?.find?.((d) => d.field === f)?.message

  if (actable.length === 0) {
    return (
      <p className="alert alert-warning alert-soft text-sm">
        You aren&apos;t assigned to any location yet, so you can&apos;t record movements. Ask a manager to assign you.
      </p>
    )
  }

  const onHandAtSource = stock.find((r) => r.location.id === form.location)?.quantity ?? 0
  const isTransfer = form.kind === 'transfer'
  const isAdjustment = form.kind === 'adjustment'

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    const body = {
      kind: form.kind,
      quantity: Number(form.quantity),
      location: form.location,
      ...(isTransfer && { toLocation: form.toLocation }),
      ...(isAdjustment && { reason: form.reason }),
      ...(form.note.trim() && { note: form.note }),
    }
    try {
      await api(`/items/${item.id}/movements`, { method: 'POST', body })
      setForm((prev) => ({ ...prev, quantity: '', reason: '', note: '' }))
      toast.success(`${KIND_LABELS[form.kind].split(' (')[0]} recorded`)
      onRecorded()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <ErrorBanner error={error} />
      <div className="tabs tabs-box w-fit flex-wrap" role="radiogroup" aria-label="Movement kind">
        {kinds.map((k) => {
          const Icon = KIND_ICONS[k]
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={form.kind === k}
              onClick={() => setForm((prev) => ({ ...prev, kind: k }))}
              className={`tab relative gap-2 transition-colors ${form.kind === k ? 'text-primary-content' : ''}`}
            >
              {form.kind === k && (
                <motion.span
                  layoutId="movement-kind-pill"
                  className="absolute inset-0 rounded-field bg-primary shadow-md shadow-primary/30"
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                />
              )}
              <Icon className="relative size-4" />
              <span className="relative">{KIND_LABELS[k]}</span>
            </button>
          )
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label={isTransfer ? 'From' : 'Location'}
          error={fieldError('location')}
          hint={`${onHandAtSource} ${item.unit} on hand here`}
        >
          <Select required value={form.location} onChange={set('location')}>
            {actable.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} · {l.name}
              </option>
            ))}
          </Select>
        </Field>

        {isTransfer && (
          <Field label="To" error={fieldError('toLocation')}>
            <Select required value={form.toLocation} onChange={set('toLocation')}>
              <option value="">Choose…</option>
              {locations
                .filter((l) => l.id !== form.location)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} · {l.name}
                  </option>
                ))}
            </Select>
          </Field>
        )}

        <Field label={isAdjustment ? 'Change (+ or −)' : `Quantity (${item.unit})`} error={fieldError('quantity')}>
          <Input
            type="number"
            step="1"
            min={isAdjustment ? undefined : 1}
            required
            value={form.quantity}
            onChange={set('quantity')}
            placeholder={isAdjustment ? 'e.g. -3' : ''}
          />
        </Field>
      </div>

      {isAdjustment && (
        <Field label="Reason (required)" error={fieldError('reason')}>
          <Input required value={form.reason} onChange={set('reason')} placeholder="e.g. Damaged in storage, recount" />
        </Field>
      )}
      <Field label="Note (optional)" error={fieldError('note')}>
        <Input value={form.note} onChange={set('note')} placeholder="e.g. PO or order reference" />
      </Field>

      <div className="flex justify-end">
        <Button type="submit" size="md" icon={Check} loading={saving}>
          {saving ? 'Recording…' : 'Record movement'}
        </Button>
      </div>
    </form>
  )
}
