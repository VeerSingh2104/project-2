import { useState } from 'react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
import { toast } from 'sonner'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Button, ErrorBanner, Input, PageHeader, Table } from '../components/ui'

// Manager-only: maintain the short list of categories items can belong to.
export default function CategoriesPage() {
  const { data, error, loading, reload } = useApi('/categories')
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState(null) // { id, name }
  const [actionError, setActionError] = useState(null)
  const categories = data?.categories || []

  async function run(action) {
    setActionError(null)
    try {
      await action()
      reload()
      return true
    } catch (err) {
      setActionError(err)
      return false
    }
  }

  async function handleCreate(e) {
    e.preventDefault()
    const ok = await run(() => api('/categories', { method: 'POST', body: { name: newName } }))
    if (ok) {
      toast.success(`Category "${newName.trim()}" added`)
      setNewName('')
    }
  }

  async function handleRename(e) {
    e.preventDefault()
    const ok = await run(() => api(`/categories/${editing.id}`, { method: 'PATCH', body: { name: editing.name } }))
    if (ok) {
      toast.success('Category renamed')
      setEditing(null)
    }
  }

  const handleDelete = (c) => {
    if (!confirm(`Delete category "${c.name}"?`)) return
    run(() => api(`/categories/${c.id}`, { method: 'DELETE' })).then((ok) => ok && toast.success(`Category "${c.name}" deleted`))
  }

  return (
    <div className="max-w-xl space-y-4">
      <PageHeader title="Categories" subtitle="Group items so they are easier to find." />
      <form onSubmit={handleCreate} className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            placeholder="New category name…"
            aria-label="New category name"
            autoComplete="off"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            required
          />
        </div>
        <Button type="submit" size="md" icon={Plus}>
          Add
        </Button>
      </form>

      <ErrorBanner error={actionError || error} />

      <Table head={['Name', '']} empty={!loading && categories.length === 0 && 'No categories yet.'} loading={loading && !data}>
        {categories.map((c) => (
          <tr key={c.id}>
            <td>
              {editing?.id === c.id ? (
                <form onSubmit={handleRename} className="flex gap-2">
                  <Input
                    autoFocus
                    aria-label={`New name for ${c.name}`}
                    autoComplete="off"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  />
                  <Button type="submit" icon={Check} aria-label="Save" />
                  <Button variant="ghost" icon={X} aria-label="Cancel" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <span className="font-medium">{c.name}</span>
              )}
            </td>
            <td className="space-x-2 text-right whitespace-nowrap">
              {editing?.id !== c.id && (
                <>
                  <Button variant="ghost" icon={Pencil} onClick={() => setEditing({ id: c.id, name: c.name })}>
                    Rename
                  </Button>
                  <Button variant="danger" icon={Trash2} onClick={() => handleDelete(c)}>
                    Delete
                  </Button>
                </>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <p className="text-xs text-base-content/60">Categories used by any item (including archived ones) can be renamed but not deleted.</p>
    </div>
  )
}
