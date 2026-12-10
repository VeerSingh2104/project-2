import { useState } from 'react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { AnimatePresence } from 'motion/react'
import { toast } from 'sonner'
import { MapPinned, Plus, Save, ShieldCheck, UserPlus, UserRound } from 'lucide-react'
import { Badge, BinLabel, Button, ErrorBanner, Field, Input, Modal, PageHeader, Select, Table } from '../components/ui'

const initialsOf = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

// Manager-only: people and which locations each staff member is responsible for.
export default function StaffPage() {
  const { data, error, loading, reload } = useApi('/users')
  const [creating, setCreating] = useState(false)
  const [assigning, setAssigning] = useState(null)
  const users = data?.users || []

  const done = (setter, message) => () => {
    setter(null)
    toast.success(message)
    reload()
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Staff" subtitle="People, their roles, and the locations each person works at.">
        <Button icon={UserPlus} onClick={() => setCreating(true)}>
          New user
        </Button>
      </PageHeader>
      <ErrorBanner error={error} />
      <Table head={['Name', 'Email', 'Role', 'Assigned locations', '']} empty={!loading && users.length === 0 && 'No users.'} loading={loading && !data}>
        {users.map((u) => (
          <tr key={u.id}>
            <td>
              <span className="flex items-center gap-3">
                {/* Initials in a circle, like the account menu. A plain grid
                    centres them: DaisyUI's avatar only centres a <div> child. */}
                <span
                  aria-hidden="true"
                  className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                    u.role === 'manager' ? 'bg-rack text-white ring-2 ring-warning/70' : 'bg-base-300 text-base-content'
                  }`}
                >
                  {initialsOf(u.name)}
                </span>
                <span className="font-medium">{u.name}</span>
              </span>
            </td>
            <td className="text-base-content/75">{u.email}</td>
            <td>
              <Badge tone={u.role === 'manager' ? 'primary' : 'slate'} icon={u.role === 'manager' ? ShieldCheck : UserRound}>
                <span className="capitalize">{u.role}</span>
              </Badge>
            </td>
            <td>
              {u.role === 'manager' ? (
                <span className="text-base-content/60">All locations</span>
              ) : u.assignedLocations.length ? (
                <span className="flex flex-wrap gap-1">
                  {u.assignedLocations.map((l) => (
                    <BinLabel key={l.id ?? l.code} code={l.code} />
                  ))}
                </span>
              ) : (
                <span className="text-warning-ink">None, so this person can't record movements</span>
              )}
            </td>
            <td className="text-right">
              {u.role === 'staff' && (
                <Button variant="ghost" icon={MapPinned} onClick={() => setAssigning(u)}>
                  Assign locations
                </Button>
              )}
            </td>
          </tr>
        ))}
      </Table>

      <AnimatePresence>
        {creating && <NewUserModal key="new" onClose={() => setCreating(false)} onSaved={done(setCreating, 'User created')} />}
        {assigning && (
          <AssignModal
            key="assign"
            user={assigning}
            onClose={() => setAssigning(null)}
            onSaved={done(setAssigning, `Locations updated for ${assigning.name}`)}
          />
        )}
      </AnimatePresence>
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
          <label key={loc.id} className="flex cursor-pointer items-center gap-3 rounded-field px-2 py-2 transition-colors hover:bg-base-200">
            <input type="checkbox" className="checkbox checkbox-primary checkbox-sm" checked={selected.has(loc.id)} onChange={() => toggle(loc.id)} />
            <BinLabel code={loc.code} />
            {loc.name}
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-4">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button icon={Save} onClick={save}>
          Save
        </Button>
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
          <Input required value={form.name} onChange={set('name')} autoComplete="off" />
        </Field>
        <Field label="Email" error={fieldError('email')}>
          <Input type="email" required value={form.email} onChange={set('email')} autoComplete="off" spellCheck={false} />
        </Field>
        <Field label="Role">
          <Select value={form.role} onChange={set('role')}>
            <option value="staff">Staff</option>
            <option value="manager">Manager</option>
          </Select>
        </Field>
        <Field label="Initial password (min 8 characters)" error={fieldError('password')}>
          <Input type="password" required minLength={8} value={form.password} onChange={set('password')} autoComplete="new-password" />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={Plus}>
            Create user
          </Button>
        </div>
      </form>
    </Modal>
  )
}
