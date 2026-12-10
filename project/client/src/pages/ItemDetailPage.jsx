import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { AnimatePresence } from 'motion/react'
import { AnimatedNumber } from '../components/motion'
import { Archive, ArchiveRestore, ArrowLeft, Pencil } from 'lucide-react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import ItemFormModal from '../components/ItemFormModal'
import ItemTimeline from '../components/ItemTimeline'
import RecordMovementForm from '../components/RecordMovementForm'
import MovementHistory from '../components/MovementHistory'
import { Badge, BinLabel, Button, Card, ErrorBanner, Loading, PageHeader, Skeleton } from '../components/ui'
import { GrowBar } from '../components/motion'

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
        <BackToItems />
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
      <BackToItems />
      <PageHeader title={item.name} subtitle={item.description || undefined}>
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
      <dl className="-mt-1 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div>
          <dt className="text-base-content/60">SKU</dt>
          <dd className="font-code text-base" translate="no">
            {item.sku}
          </dd>
        </div>
        <div>
          <dt className="text-base-content/60">Category</dt>
          <dd className="text-base font-medium">{item.category.name}</dd>
        </div>
        <div>
          <dt className="text-base-content/60">Unit</dt>
          <dd className="text-base font-medium">{item.unit}</dd>
        </div>
        {item.archived && (
          <div className="self-end">
            <Badge tone="slate" icon={Archive}>
              Archived
            </Badge>
          </div>
        )}
      </dl>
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
      <section aria-label="Stock" className="relative overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-panel">
        {/* Hazard tape only when there is something to do about it. */}
        {low && <span className="hazard-tape absolute inset-x-0 top-0 h-1.5" aria-hidden="true" />}
        <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[minmax(0,15rem)_1fr]">
          <div>
            <p className="font-medium">On hand, all locations</p>
            {/* Nothing until the stock arrives: a "0" first would be wrong, and
                would then roll up to the real figure as if stock had moved. */}
            {stock.data ? (
              <>
                <p className="mt-1 flex items-baseline gap-2">
                  <AnimatedNumber value={total} countUp className="num font-display text-7xl" />
                  <span className="text-lg text-base-content/60">{item.unit}</span>
                </p>
                <p className={`mt-2 text-sm ${low ? 'font-medium text-warning-ink' : 'text-base-content/60'}`}>
                  {low
                    ? `At or below the reorder level of ${item.reorderLevel}. Time to reorder.`
                    : `Reorder level ${item.reorderLevel}. Stock is above it.`}
                </p>
              </>
            ) : (
              !stock.error && (
                <div className="mt-3 space-y-3" role="status" aria-label="Loading stock…">
                  <div className="skeleton-bar h-16 w-28" />
                  <div className="skeleton-bar h-4 w-48" />
                </div>
              )
            )}
          </div>
          <div className="min-w-0">
            <ErrorBanner error={stock.error} />
            {!stock.data && !stock.error && <Skeleton rows={4} label="Loading stock by location…" />}
            <ul className="divide-y divide-base-300 border-base-300 not-empty:border-y">
              {byLocation.map((row, i) => (
                <li key={row.location.id} className="py-2.5">
                  <div className="flex items-center gap-3">
                    <BinLabel code={row.location.code} />
                    <span className="min-w-0 flex-1 truncate text-base-content/80">{row.location.name}</span>
                    <AnimatedNumber
                      value={row.quantity}
                      className={`num font-display text-2xl ${row.quantity > 0 ? '' : 'text-base-content/35'}`}
                    />
                  </div>
                  {/* This location's share of the total. */}
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-base-200" aria-hidden="true">
                    <GrowBar
                      percent={total > 0 ? (row.quantity / total) * 100 : 0}
                      delay={0.1 + i * 0.05}
                      className="h-full rounded-full bg-[var(--viz-1)]"
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <Card title="Record a movement">
        {item.archived ? (
          <p className="text-sm text-base-content/60">This item is archived. Restore it to record new movements.</p>
        ) : locations.data && stock.data ? (
          <RecordMovementForm item={item} locations={locations.data.locations} stock={byLocation} onRecorded={refresh} />
        ) : (
          <Loading />
        )}
      </Card>

      <section className="space-y-2">
        <h2 className="font-display text-xl">Movement history</h2>
        <ErrorBanner error={history.error} />
        <MovementHistory movements={history.data?.movements || []} loading={!history.data && !history.error} />
      </section>
    </>
  )
}

function BackToItems() {
  return (
    <Link to="/items" className="-ml-1 inline-flex items-center gap-1 text-sm font-medium text-base-content/70 hover:text-base-content">
      <ArrowLeft className="size-4" aria-hidden="true" />
      All items
    </Link>
  )
}
