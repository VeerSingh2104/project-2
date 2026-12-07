import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import ItemFormModal from '../components/ItemFormModal'
import { Badge, Button, ErrorBanner, PageHeader } from '../components/ui'

export default function ItemDetailPage() {
  const { id } = useParams()
  const { isManager } = useAuth()
  const { data, error, loading, reload } = useApi(`/items/${id}`)
  const [editing, setEditing] = useState(false)
  const [actionError, setActionError] = useState(null)

  if (loading && !data) return <p className="text-slate-500">Loading…</p>
  if (error) return <ErrorBanner error={error} />
  const { item } = data

  async function toggleArchive() {
    const action = item.archived ? 'restore' : 'archive'
    if (action === 'archive' && !confirm(`Archive ${item.sku}? It will be hidden from lists and no new movements can be recorded. History is kept.`)) {
      return
    }
    setActionError(null)
    try {
      await api(`/items/${item.id}/${action}`, { method: 'POST' })
      reload()
    } catch (err) {
      setActionError(err)
    }
  }

  return (
    <div className="space-y-4">
      <Link to="/items" className="text-sm text-blue-700 hover:underline">
        ← Items
      </Link>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {item.name}
            {item.archived && <Badge tone="amber">Archived</Badge>}
          </span>
        }
      >
        {isManager && (
          <>
            {!item.archived && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            <Button variant={item.archived ? 'secondary' : 'danger'} onClick={toggleArchive}>
              {item.archived ? 'Restore' : 'Archive'}
            </Button>
          </>
        )}
      </PageHeader>
      <ErrorBanner error={actionError} />

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm sm:grid-cols-4">
        <Detail label="SKU" value={<span className="font-mono">{item.sku}</span>} />
        <Detail label="Category" value={item.category.name} />
        <Detail label="Unit" value={item.unit} />
        <Detail label="Reorder level" value={item.reorderLevel} />
        <div className="col-span-full">
          <Detail label="Description" value={item.description || '—'} />
        </div>
      </dl>

      <section className="rounded-lg border border-dashed border-slate-300 p-5 text-sm text-slate-500">
        Stock by location and movement history arrive in module 3; the timeline in module 5.
      </section>

      {editing && (
        <ItemFormModal
          item={item}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            reload()
          }}
        />
      )}
    </div>
  )
}

function Detail({ label, value }) {
  return (
    <div>
      <dt className="text-xs uppercase text-slate-500">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  )
}
