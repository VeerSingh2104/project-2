import { useState } from 'react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { Badge, Button, ErrorBanner, Field, Input, Modal, PageHeader, Select, Table } from '../components/ui'

const TYPES = ['warehouse', 'retail', 'site']

export default function LocationsPage() {
  const { isManager } = useAuth()
  const { data, error, loading, reload } = useApi('/locations')
  const [editing, setEditing] = useState(null) // null | {} (new) | location
  const locations = data?.locations || []

  const head = ['Code', 'Name', 'Type', 'Address', isManager ? 'Staff assigned' : 'Your access']
  if (isManager) head.push('')

  return (
    <div className="space-y-4">
      <PageHeader title="Locations">{isManager && <Button onClick={() => setEditing({})}>New location</Button>}</PageHeader>
      <ErrorBanner error={error} />
      <Table head={head} empty={!loading && locations.length === 0 && 'No locations yet.'}>
        {locations.map((loc) => (
          <tr key={loc.id}>
            <td className="px-4 py-2 font-mono text-xs">{loc.code}</td>
            <td className="px-4 py-2">{loc.name}</td>
            <td className="px-4 py-2 capitalize">{loc.type}</td>
            <td className="px-4 py-2 text-slate-600">{loc.address || '—'}</td>
            <td className="px-4 py-2">
              {isManager ? (
                loc.staff.length ? (
                  loc.staff.map((s) => s.name).join(', ')
                ) : (
                  <span className="text-slate-400">None</span>
                )
              ) : loc.assignedToMe ? (
                <Badge tone="green">Assigned</Badge>
              ) : (
                <span className="text-slate-400">View only</span>
              )}
            </td>
            {isManager && (
              <td className="px-4 py-2 text-right">
                <Button variant="secondary" onClick={() => setEditing(loc)}>
                  Edit
                </Button>
              </td>
            )}
          </tr>
        ))}
      </Table>
      {isManager && <p className="text-xs text-slate-500">Assign staff to locations from the Staff page.</p>}

      {editing && (
        <LocationModal
          location={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
    </div>
  )
}

function LocationModal({ location, onClose, onSaved }) {
  const [form, setForm] = useState({
    code: location?.code || '',
    name: location?.name || '',
    type: location?.type || 'warehouse',
    address: location?.address || '',
  })
  const [error, setError] = useState(null)
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value })
  const fieldError = (f) => error?.details?.find((d) => d.field === f)?.message

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    try {
      if (location) {
        // Code is fixed once created, so it isn't sent on edit.
        const { name, type, address } = form
        await api(`/locations/${location.id}`, { method: 'PATCH', body: { name, type, address } })
      } else {
        await api('/locations', { method: 'POST', body: form })
      }
      onSaved()
    } catch (err) {
      setError(err)
    }
  }

  return (
    <Modal title={location ? `Edit ${location.code}` : 'New location'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <ErrorBanner error={error} />
        {!location && (
          <Field label="Code (fixed once created)" error={fieldError('code')}>
            <Input required value={form.code} onChange={set('code')} placeholder="e.g. WH1" />
          </Field>
        )}
        <Field label="Name" error={fieldError('name')}>
          <Input required value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Type">
          <Select value={form.type} onChange={set('type')}>
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        <Field label="Address" error={fieldError('address')}>
          <Input value={form.address} onChange={set('address')} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Save</Button>
        </div>
      </form>
    </Modal>
  )
}
