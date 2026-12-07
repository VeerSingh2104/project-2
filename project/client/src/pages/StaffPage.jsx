import { useState } from 'react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { Badge, Button, ErrorBanner, Field, Input, Modal, PageHeader, Select, Table } from '../components/ui'

// Manager-only: people and which locations each staff member is responsible for.
export default function StaffPage() {
  const { data, error, loading, reload } = useApi('/users')
  const [creating, setCreating] = useState(false)
  const [assigning, setAssigning] = useState(null)
  const users = data?.users || []

  const done = (setter) => () => {
    setter(null)
    reload()
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Staff">
        <Button onClick={() => setCreating(true)}>New user</Button>
      </PageHeader>
      <ErrorBanner error={error} />
      <Table head={['Name', 'Email', 'Role', 'Assigned locations', '']} empty={!loading && users.length === 0 && 'No users.'}>
        {users.map((u) => (
          <tr key={u.id}>
            <td className="px-4 py-2">{u.name}</td>
            <td className="px-4 py-2 text-slate-600">{u.email}</td>
            <td className="px-4 py-2">
              <Badge tone={u.role === 'manager' ? 'green' : 'slate'}>{u.role}</Badge>
            </td>
            <td className="px-4 py-2">
              {u.role === 'manager' ? (
                <span className="text-slate-400">All locations</span>
              ) : u.assignedLocations.length ? (
                u.assignedLocations.map((l) => l.code).join(', ')
              ) : (
                <span className="text-amber-700">None, so this person can't record movements</span>
              )}
            </td>
            <td className="px-4 py-2 text-right">
              {u.role === 'staff' && (
                <Button variant="secondary" onClick={() => setAssigning(u)}>
                  Assign locations
                </Button>
              )}
            </td>
          </tr>
        ))}
      </Table>

      {creating && <NewUserModal onClose={() => setCreating(false)} onSaved={done(setCreating)} />}
      {assigning && <AssignModal user={assigning} onClose={() => setAssigning(null)} onSaved={done(setAssigning)} />}
    </div>
  )
}

function AssignModal({ user, onClose, onSaved }) {
  const { data } = useApi('/locations')
  const [selected, setSelected] = useState(() => new Set(user.assignedLocations.map((l) => l.id)))
  const [error, setError] = useState(null)

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  async function save() {
    try {
      await api(`/users/${user.id}/locations`, { method: 'PUT', body: { locationIds: [...selected] } })
      onSaved()
    } catch (err) {
      setError(err)
    }
  }

  return (
    <Modal title={`Locations for ${user.name}`} onClose={onClose}>
      <ErrorBanner error={error} />
      <div className="max-h-80 space-y-1 overflow-y-auto">
        {(data?.locations || []).map((loc) => (
          <label key={loc.id} className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-slate-50">
            <input type="checkbox" checked={selected.has(loc.id)} onChange={() => toggle(loc.id)} />
            <span className="font-mono text-xs text-slate-500">{loc.code}</span>
            {loc.name}
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-4">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save}>Save</Button>
      </div>
    </Modal>
  )
}

function NewUserModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', email: '', role: 'staff', password: '' })
  const [error, setError] = useState(null)
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value })
  const fieldError = (f) => error?.details?.find((d) => d.field === f)?.message

  async function handleSubmit(e) {
    e.preventDefault()
    try {
      await api('/users', { method: 'POST', body: form })
      onSaved()
    } catch (err) {
      setError(err)
    }
  }

  return (
    <Modal title="New user" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <ErrorBanner error={error} />
        <Field label="Name" error={fieldError('name')}>
          <Input required value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Email" error={fieldError('email')}>
          <Input type="email" required value={form.email} onChange={set('email')} />
        </Field>
        <Field label="Role">
          <Select value={form.role} onChange={set('role')}>
            <option value="staff">staff</option>
            <option value="manager">manager</option>
          </Select>
        </Field>
        <Field label="Initial password (min 8 characters)" error={fieldError('password')}>
          <Input type="password" required minLength={8} value={form.password} onChange={set('password')} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Create</Button>
        </div>
      </form>
    </Modal>
  )
}
