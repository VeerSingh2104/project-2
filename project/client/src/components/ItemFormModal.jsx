import { useState } from 'react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { Save } from 'lucide-react'
import { Button, ErrorBanner, Field, Input, Modal, Select, TextArea } from './ui'

// Mirrors the server's list; the server is the one that enforces it.
const UNITS = ['each', 'box', 'pack', 'pair', 'kg', 'g', 'l', 'ml', 'm']

// Create (no `item`) or edit (with `item`). SKU is only editable on create,
// matching the server rule that SKUs are immutable.
export default function ItemFormModal({ item, onClose, onSaved }) {
  const isEdit = Boolean(item)
  const { data } = useApi('/categories')
  // Until the list arrives, offer the item's own category, so an edit's
  // required <select> already holds a valid value. Without it, Save clicked
  // before the list loaded failed the browser's check silently.
  const categories = data?.categories || (item ? [item.category] : [])

  const [form, setForm] = useState({
    sku: item?.sku || '',
    name: item?.name || '',
    description: item?.description || '',
    unit: item?.unit || 'each',
    reorderLevel: item?.reorderLevel ?? 0,
    category: item?.category.id || '',
  })
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }))
  const fieldError = (field) => error?.details?.find((d) => d.field === field)?.message

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const { sku, ...rest } = form
    const body = { ...rest, reorderLevel: Number(form.reorderLevel) }
    try {
      const result = isEdit
        ? await api(`/items/${item.id}`, { method: 'PATCH', body })
        : await api('/items', { method: 'POST', body: { ...body, sku } })
      onSaved(result.item)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Modal title={isEdit ? `Edit ${item.sku}` : 'New item'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <ErrorBanner error={error} />
        {!isEdit && (
          <Field label="SKU" error={fieldError('sku')}>
            <Input
              required
              value={form.sku}
              onChange={set('sku')}
              placeholder="e.g. SCR-4X40…"
              autoComplete="off"
              spellCheck={false}
              className="font-code"
            />
          </Field>
        )}
        <Field label="Name" error={fieldError('name')}>
          <Input required value={form.name} onChange={set('name')} autoComplete="off" />
        </Field>
        <Field label="Description" error={fieldError('description')}>
          <TextArea value={form.description} onChange={set('description')} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Category" error={fieldError('category')}>
            <Select required value={form.category} onChange={set('category')}>
              <option value="">Choose…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit" error={fieldError('unit')}>
            <Select value={form.unit} onChange={set('unit')}>
              {UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </Select>
          </Field>
          <Field label="Reorder level" error={fieldError('reorderLevel')}>
            <Input type="number" inputMode="numeric" min="0" step="1" required value={form.reorderLevel} onChange={set('reorderLevel')} />
          </Field>
        </div>
        {data && categories.length === 0 && (
          <p className="text-xs text-warning-ink">No categories yet. Create one on the Categories page first.</p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={Save} loading={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
