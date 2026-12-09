import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { AnimatePresence } from 'motion/react'
import { AnimatedNumber, Stagger, StaggerItem } from '../components/motion'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRightLeft,
  History,
  MapPin,
  Pencil,
  TriangleAlert,
  Warehouse,
} from 'lucide-react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import ItemFormModal from '../components/ItemFormModal'
import ItemTimeline from '../components/ItemTimeline'
import RecordMovementForm from '../components/RecordMovementForm'
import MovementHistory from '../components/MovementHistory'
import { Badge, Button, Card, ErrorBanner, Loading, PageHeader } from '../components/ui'

export default function ItemDetailPage() {
  const { id } = useParams()
  const { isManager } = useAuth()
  const { data, error, loading, reload } = useApi(`/items/${id}`)
  const [editing, setEditing] = useState(false)
  const [actionError, setActionError] = useState(null)

  if (loading && !data) return <Loading />
  if (error) {
    // A bad or stale link (deleted test data, a typo in the URL) gets a plain
    // "not found" and a way back, not a raw "Invalid id".
    const missing = error.status === 404 || error.status === 400
    return (
      <div className="space-y-4">
        <Link to="/items" className="btn btn-ghost btn-sm -ml-2 gap-1 text-base-content/60">
          <ArrowLeft className="size-4" />
          Items
        </Link>
        <ErrorBanner error={missing ? new Error('This item does not exist. The link may be wrong or out of date.') : error} />
      </div>
    )
  }
  const { item } = data

  async function toggleArchive() {
    const action = item.archived ? 'restore' : 'archive'
    if (action === 'archive' && !confirm(`Archive ${item.sku}? It will be hidden from lists and no new movements can be recorded. History is kept.`)) {
      return
    }
    setActionError(null)
    try {
      await api(`/items/${item.id}/${action}`, { method: 'POST' })
      toast.success(action === 'archive' ? `${item.sku} archived` : `${item.sku} restored`)
      reload()
    } catch (err) {
      setActionError(err)
    }
  }

  return (
    <div className="space-y-4">
      <Link to="/items" className="btn btn-ghost btn-sm -ml-2 gap-1 text-base-content/60">
        <ArrowLeft className="size-4" />
        Items
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {item.name}
            <span className="badge badge-ghost font-mono text-sm">{item.sku}</span>
            {item.archived && (
              <Badge tone="amber" icon={Archive}>
                Archived
              </Badge>
            )}
          </span>
        }
        subtitle={item.description || undefined}
      >
        {isManager && (
          <>
            {!item.archived && (
              <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
            <Button
              variant={item.archived ? 'secondary' : 'danger'}
              icon={item.archived ? ArchiveRestore : Archive}
              onClick={toggleArchive}
            >
              {item.archived ? 'Restore' : 'Archive'}
            </Button>
          </>
        )}
      </PageHeader>
      <ErrorBanner error={actionError} />

      <StockSection item={item} />

      {/* Keyed on updatedAt: an edit, archive or restore on this page reloads it
          even without the live feed. */}
      <ItemTimeline key={item.updatedAt} itemId={item.id} />

      <AnimatePresence>
        {editing && (
          <ItemFormModal
            item={item}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false)
              toast.success('Item saved')
              reload()
            }}
          />
        )}
      </AnimatePresence>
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
      <div className="stats stats-vertical w-full border border-base-300 bg-base-100 shadow-sm sm:stats-horizontal">
        <div className="stat">
          <div className="stat-figure text-primary">
            <Warehouse className="size-7" />
          </div>
          <div className="stat-title">Total on hand</div>
          <div className={`stat-value num ${low ? 'text-error' : ''}`}>
            <AnimatedNumber value={total} />
          </div>
          <div className="stat-desc">{item.unit}</div>
        </div>
        <div className="stat">
          <div className={`stat-figure ${low ? 'text-error' : 'text-base-content/30'}`}>
            <TriangleAlert className="size-7" />
          </div>
          <div className="stat-title">Reorder level</div>
          <div className="stat-value num">
            <AnimatedNumber value={item.reorderLevel} />
          </div>
          <div className={`stat-desc ${low ? 'font-medium text-error' : ''}`}>
            {low ? 'At or below: time to reorder' : 'Stock is above this'}
          </div>
        </div>
        <div className="stat">
          <div className="stat-title">Category</div>
          <div className="stat-value text-2xl">{item.category.name}</div>
          <div className="stat-desc">Unit: {item.unit}</div>
        </div>
      </div>

      <Card title="Stock by location" icon={MapPin}>
        <ErrorBanner error={stock.error} />
        <Stagger key={byLocation.length} className="grid grid-cols-2 gap-3 sm:grid-cols-4" step={0.05}>
          {byLocation.map((row) => (
            <StaggerItem
              key={row.location.id}
              whileHover={{ y: -3 }}
              className={`rounded-box border px-4 py-3 ${row.quantity > 0 ? 'border-primary/20 bg-primary/5' : 'border-base-300 bg-base-200/40'}`}
            >
              <div className="flex items-center gap-2 text-xs text-base-content/60">
                <span className="font-mono font-semibold">{row.location.code}</span>
                <span className="truncate">{row.location.name}</span>
              </div>
              <div className={`num mt-1 text-2xl font-semibold ${row.quantity > 0 ? '' : 'text-base-content/30'}`}>
                <AnimatedNumber value={row.quantity} />
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </Card>

      <Card title="Record a movement" icon={ArrowRightLeft}>
        {item.archived ? (
          <p className="text-sm text-base-content/60">This item is archived. Restore it to record new movements.</p>
        ) : locations.data && stock.data ? (
          <RecordMovementForm item={item} locations={locations.data.locations} stock={byLocation} onRecorded={refresh} />
        ) : (
          <Loading />
        )}
      </Card>

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <History className="size-5 text-primary" />
          Movement history
        </h2>
        <ErrorBanner error={history.error} />
        <MovementHistory movements={history.data?.movements || []} />
      </section>
    </>
  )
}
