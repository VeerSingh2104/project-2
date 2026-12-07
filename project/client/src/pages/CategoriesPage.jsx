import { useState } from 'react'
import { api } from '../api/client'
import { useApi } from '../hooks/useApi'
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
    if (ok) setNewName('')
  }

  async function handleRename(e) {
    e.preventDefault()
    const ok = await run(() => api(`/categories/${editing.id}`, { method: 'PATCH', body: { name: editing.name } }))
    if (ok) setEditing(null)
  }

  const handleDelete = (c) => {
    if (confirm(`Delete category "${c.name}"?`)) run(() => api(`/categories/${c.id}`, { method: 'DELETE' }))
  }

  return (
    <div className="max-w-xl space-y-4">
      <PageHeader title="Categories" />
      <form onSubmit={handleCreate} className="flex items-end gap-2">
        <div className="flex-1">
          <Input placeholder="New category name" value={newName} onChange={(e) => setNewName(e.target.value)} required />
        </div>
        <Button type="submit">Add</Button>
      </form>

      <ErrorBanner error={actionError || error} />

      <Table head={['Name', '']} empty={!loading && categories.length === 0 && 'No categories yet.'}>
        {categories.map((c) => (
          <tr key={c.id}>
            <td className="px-4 py-2">
              {editing?.id === c.id ? (
                <form onSubmit={handleRename} className="flex gap-2">
                  <Input autoFocus value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                  <Button type="submit">Save</Button>
                  <Button variant="secondary" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                c.name
              )}
            </td>
            <td className="space-x-2 px-4 py-2 text-right whitespace-nowrap">
              {editing?.id !== c.id && (
                <>
                  <Button variant="secondary" onClick={() => setEditing({ id: c.id, name: c.name })}>
                    Rename
                  </Button>
                  <Button variant="danger" onClick={() => handleDelete(c)}>
                    Delete
                  </Button>
                </>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <p className="text-xs text-slate-500">Categories used by any item (including archived ones) can be renamed but not deleted.</p>
    </div>
  )
}
