import { useState } from 'react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { AnimatePresence } from 'motion/react'
import { toast } from 'sonner'
import { Check, HardHat, MapPin, Pencil, Plus, Save, Store, Warehouse } from 'lucide-react'
import { Badge, Button, ErrorBanner, Field, Input, Modal, PageHeader, Select, Table } from '../components/ui'

const TYPES = ['warehouse', 'retail', 'site']
const TYPE_ICONS = { warehouse: Warehouse, retail: Store, site: HardHat }
const initialsOf = (name) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

export default function LocationsPage() {
  const { isManager } = useAuth()
  const { data, error, loading, reload } = useApi('/locations')
  const [editing, setEditing] = useState(null) // null | {} (new) | location
  const locations = data?.locations || []

  const head = ['Code', 'Name', 'Type', 'Address', isManager ? 'Staff assigned' : 'Your access']
  if (isManager) head.push('')

  return (
    <div className="space-y-4">
      <PageHeader title="Locations" subtitle="Warehouses, shops and sites where stock is held">
        {isManager && (
          <Button icon={Plus} onClick={() => setEditing({})}>
            New location
          </Button>
        )}
      </PageHeader>
      <ErrorBanner error={error} />
      <Table head={head} empty={!loading && locations.length === 0 && 'No locations yet.'}>
        {locations.map((loc) => {
          const TypeIcon = TYPE_ICONS[loc.type] || MapPin
          return (
            <tr key={loc.id} className="hover:bg-base-200/60">
              <td>
                <span className="badge badge-ghost font-mono text-xs">{loc.code}</span>
              </td>
              <td className="font-medium">{loc.name}</td>
              <td>
                <span className="inline-flex items-center gap-2 capitalize">
                  <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary">
                    <TypeIcon className="size-4" />
                  </span>
                  {loc.type}
                </span>
              </td>
              <td className="text-base-content/70">{loc.address || '—'}</td>
              <td>
                {isManager ? (
                  loc.staff.length ? (
                    <div className="avatar-group -space-x-2" title={loc.staff.map((s) => s.name).join(', ')}>
                      {loc.staff.slice(0, 4).map((s) => (
                        <div key={s.id ?? s.name} className="avatar avatar-placeholder">
                          <div className="w-7 rounded-full bg-secondary text-secondary-content">
                            <span className="text-[10px] font-semibold">{initialsOf(s.name)}</span>
                          </div>
                        </div>
                      ))}
                      {loc.staff.length > 4 && (
                        <div className="avatar avatar-placeholder">
                          <div className="w-7 rounded-full bg-neutral text-neutral-content">
                            <span className="text-[10px]">+{loc.staff.length - 4}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-base-content/40">None</span>
                  )
                ) : loc.assignedToMe ? (
                  <Badge tone="green" icon={Check}>
                    Assigned
                  </Badge>
                ) : (
                  <span className="text-base-content/40">View only</span>
                )}
              </td>
              {isManager && (
                <td className="text-right">
                  <Button variant="ghost" icon={Pencil} onClick={() => setEditing(loc)}>
                    Edit
                  </Button>
                </td>
              )}
            </tr>
          )
        })}
      </Table>
      {isManager && <p className="text-xs text-base-content/60">Assign staff to locations from the Staff page.</p>}

      <AnimatePresence>
        {editing && (
          <LocationModal
            location={editing.id ? editing : null}
            onClose={() => setEditing(null)}
            onSaved={() => {
              toast.success(editing.id ? `${editing.code} updated` : 'Location created')
              setEditing(null)
              reload()
            }}
          />
        )}
      </AnimatePresence>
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
          <Button type="submit" icon={Save}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  )
}
