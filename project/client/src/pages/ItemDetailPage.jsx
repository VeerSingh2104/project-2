import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import ItemFormModal from '../components/ItemFormModal'
import RecordMovementForm from '../components/RecordMovementForm'
import MovementHistory from '../components/MovementHistory'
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

      <StockSection item={item} />

      <section className="rounded-lg border border-dashed border-slate-300 p-5 text-sm text-slate-500">
        The item timeline (field changes and notes) arrives in module 5.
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

// Stock on hand, the record-movement form and the ledger, all reloaded
// together after a movement is recorded.
function StockSection({ item }) {
  const stock = useApi(`/items/${item.id}/stock`)
  const history = useApi(`/items/${item.id}/movements`)
  const locations = useApi('/locations')

  const refresh = () => {
    stock.reload()
    history.reload()
  }
  const byLocation = stock.data?.byLocation || []
  const total = stock.data?.total ?? 0
  const low = stock.data && total <= item.reorderLevel

  return (
    <>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-semibold">Stock on hand</h2>
          <span className="text-sm">
            Total <span className="font-mono text-lg font-semibold">{total}</span> {item.unit}{' '}
            {low && <Badge tone="red">At or below reorder level ({item.reorderLevel})</Badge>}
          </span>
        </div>
        <ErrorBanner error={stock.error} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {byLocation.map((row) => (
            <div key={row.location.id} className="rounded border border-slate-200 px-3 py-2">
              <div className="text-xs text-slate-500">
                {row.location.code} · {row.location.name}
              </div>
              <div className="font-mono text-lg">{row.quantity}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-3 font-semibold">Record a movement</h2>
        {item.archived ? (
          <p className="text-sm text-slate-500">This item is archived. Restore it to record new movements.</p>
        ) : locations.data && stock.data ? (
          <RecordMovementForm item={item} locations={locations.data.locations} stock={byLocation} onRecorded={refresh} />
        ) : (
          <p className="text-sm text-slate-500">Loading…</p>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Movement history</h2>
        <ErrorBanner error={history.error} />
        <MovementHistory movements={history.data?.movements || []} />
      </section>
    </>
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
