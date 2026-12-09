import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { BellOff, BellRing, Info, PackageX, TriangleAlert } from 'lucide-react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { Badge, Button, ErrorBanner, PageHeader, Pagination, Table } from '../components/ui'

const TABS = [
  { key: 'active', label: 'Active', icon: TriangleAlert },
  { key: 'dismissed', label: 'Dismissed', icon: BellOff },
]

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// Goal 10: every item whose total on hand is at or below its reorder level.
// Everyone sees the list; managers can dismiss an alert, and it comes back by
// itself after stock rises above the level and falls back again (the server
// decides that; this page only shows what the API says). Stays live through
// the sync bus: a movement anywhere refetches it.
export default function AlertsPage() {
  const { isManager } = useAuth()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') === 'dismissed' ? 'dismissed' : 'active'
  const page = Number(params.get('page')) || 1
  const { data, error, loading, reload } = useApi(`/alerts?status=${status}&page=${page}`)
  const [busy, setBusy] = useState(null)
  const [actionError, setActionError] = useState(null)

  const go = (next) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v && v !== 'active' && v !== '1')))

  async function act(alert, action) {
    setActionError(null)
    setBusy(alert.item.id)
    try {
      await api(`/alerts/${alert.item.id}/${action}`, { method: 'POST' })
      reload()
      if (action === 'dismiss') {
        toast.success(`Alert dismissed for ${alert.item.sku}`, {
          description: 'It will come back if stock rises above the reorder level and falls again.',
          action: { label: 'Undo', onClick: () => act(alert, 'reopen') },
        })
      } else {
        toast.success(`Alert for ${alert.item.sku} is active again`)
      }
    } catch (err) {
      // 409: stock changed meanwhile (e.g. a receipt lifted it above the level).
      setActionError(err)
      reload()
    } finally {
      setBusy(null)
    }
  }

  const counts = data?.counts
  const alerts = data?.alerts || []
  const head = ['Item', 'Category', 'On hand', 'Short by']
  if (status === 'dismissed') head.push('Dismissed')
  if (isManager) head.push('')

  return (
    <div className="space-y-4">
      <PageHeader
        title="Low-stock alerts"
        subtitle="Items whose total on hand, across every location, is at or below their reorder level. Most urgent first."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="tabs tabs-box tabs-sm w-fit">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={status === t.key}
              className={`tab relative gap-1.5 ${status === t.key ? 'text-primary-content' : ''}`}
              onClick={() => go({ status: t.key })}
            >
              {status === t.key && (
                <motion.span
                  layoutId="alerts-tab"
                  className="absolute inset-0 rounded-field bg-primary"
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                />
              )}
              <t.icon className="relative size-3.5" />
              <span className="relative">
                {t.label}
                {counts && <span className="num"> ({counts[t.key]})</span>}
              </span>
            </button>
          ))}
        </div>
        <p className="flex items-center gap-1.5 text-xs text-base-content/55">
          <Info className="size-3.5 shrink-0" />
          {status === 'dismissed'
            ? 'A dismissed alert comes back by itself once stock rises above the reorder level and then falls back.'
            : isManager
              ? 'Dismiss an alert to hide it until the item is restocked above its reorder level and runs low again.'
              : 'Only managers can dismiss alerts.'}
        </p>
      </div>

      <ErrorBanner error={error || actionError} />

      <Table
        head={head}
        empty={
          data && alerts.length === 0
            ? status === 'active'
              ? 'Nothing is low. Every item is above its reorder level.'
              : 'No dismissed alerts.'
            : null
        }
      >
        {alerts.map((a) => (
          <AlertRow
            key={a.item.id}
            alert={a}
            status={status}
            isManager={isManager}
            busy={busy === a.item.id}
            onDismiss={() => act(a, 'dismiss')}
            onReopen={() => act(a, 'reopen')}
          />
        ))}
      </Table>
      {loading && !data && <p className="text-center text-sm text-base-content/50">Loading…</p>}

      {data && data.totalPages > 1 && <Pagination data={data} noun="alert" onPage={(p) => go({ status, page: String(p) })} />}
    </div>
  )
}

function AlertRow({ alert, status, isManager, busy, onDismiss, onReopen }) {
  const { item, onHand, reorderLevel, shortfall, dismissed } = alert
  const out = onHand <= 0
  // Share of the reorder level still on the shelf; empty when out of stock.
  const fill = reorderLevel > 0 ? Math.min(100, Math.round((onHand / reorderLevel) * 100)) : 0

  return (
    <tr className="hover:bg-base-200/40">
      <td>
        <Link to={`/items/${item.id}`} className="link-hover font-medium">
          {item.name}
        </Link>
        <div className="font-mono text-xs text-base-content/50">{item.sku}</div>
      </td>
      <td className="text-sm">{item.category?.name ?? '—'}</td>
      <td className="min-w-44">
        <div className="flex items-baseline gap-1.5">
          <span className={`num font-semibold ${out ? 'text-error' : 'text-warning-ink'}`}>{onHand}</span>
          <span className="text-xs text-base-content/50">
            / {reorderLevel} {item.unit}
          </span>
          {out && (
            <Badge tone="red" icon={PackageX}>
              Out of stock
            </Badge>
          )}
        </div>
        <progress
          className={`progress mt-1 h-1.5 w-full ${out ? 'progress-error' : 'progress-warning'}`}
          value={fill}
          max="100"
          aria-label={`${onHand} of reorder level ${reorderLevel}`}
        />
      </td>
      <td className="text-sm">
        <span className="num font-medium">+{shortfall}</span>{' '}
        <span className="text-xs text-base-content/50">to clear</span>
      </td>
      {status === 'dismissed' && (
        <td className="text-xs text-base-content/60">
          {dismissed?.by?.name ?? 'Unknown'}
          <div className="text-base-content/45">{dismissed && when.format(new Date(dismissed.at))}</div>
        </td>
      )}
      {isManager && (
        <td className="text-right">
          {status === 'active' ? (
            <Button variant="secondary" icon={BellOff} loading={busy} onClick={onDismiss}>
              Dismiss
            </Button>
          ) : (
            <Button variant="ghost" icon={BellRing} loading={busy} onClick={onReopen}>
              Show again
            </Button>
          )}
        </td>
      )}
    </tr>
  )
}
