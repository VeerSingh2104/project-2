import { useState } from 'react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { Button, ErrorBanner, Field, Input, Select } from './ui'

const KIND_LABELS = {
  receipt: 'Receipt (stock in)',
  issue: 'Issue (stock out)',
  transfer: 'Transfer',
  adjustment: 'Adjustment',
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
      <p className="text-sm text-amber-700">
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
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Movement kind">
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={form.kind === k}
            onClick={() => setForm((prev) => ({ ...prev, kind: k }))}
            className={`rounded border px-3 py-1.5 text-sm ${
              form.kind === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white hover:bg-slate-100'
            }`}
          >
            {KIND_LABELS[k]}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={isTransfer ? 'From' : 'Location'} error={fieldError('location')}>
          <Select required value={form.location} onChange={set('location')}>
            {actable.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} · {l.name}
              </option>
            ))}
          </Select>
          <span className="mt-1 block text-xs text-slate-500">
            {onHandAtSource} {item.unit} on hand here
          </span>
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
        <Button type="submit" disabled={saving}>
          {saving ? 'Recording…' : 'Record movement'}
        </Button>
      </div>
    </form>
  )
}
