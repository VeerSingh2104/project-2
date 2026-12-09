import { Link } from 'react-router-dom'
import { ArrowLeftRight, ChartColumn, Clock, Layers, MapPin, Package, PackageSearch, TriangleAlert } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { AnimatedNumber, Stagger, StaggerItem } from '../components/motion'
import { Card, ErrorBanner, Loading, PageHeader } from '../components/ui'
import WeeklyVolumeChart from '../components/WeeklyVolumeChart'

const num = new Intl.NumberFormat('en')

// Goal 8: the landing view. Every number comes from one request, so they all
// describe the same moment; the sync bus refetches it when stock or the
// catalogue changes, so it stays live without polling.
export default function DashboardPage() {
  const { user } = useAuth()
  const { data, error, loading } = useApi('/dashboard')
  const waiting = user.role === 'staff' && user.assignedLocations.length === 0

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hello, ${user.name.split(' ')[0]}`}
        subtitle={
          user.role === 'manager'
            ? 'Stock across every location, as of now.'
            : 'Stock across every location. You can record movements at your assigned locations.'
        }
      />

      {waiting && (
        <div role="status" className="alert alert-warning alert-soft">
          <Clock className="size-5" />
          <div>
            <p className="font-semibold">Waiting for a location</p>
            <p className="text-sm">
              You can browse items and stock now. A manager needs to assign you to a location before you can record
              receipts, issues or transfers.
            </p>
          </div>
        </div>
      )}

      <ErrorBanner error={error} />
      {loading && !data && <Loading label="Loading the dashboard…" />}
      {data && <Dashboard data={data} />}
    </div>
  )
}

export function Dashboard({ data }) {
  const { totals, byCategory, byLocation, weekly, timeZone } = data
  const low = totals.lowStockItems
  const dismissed = low - totals.openAlerts

  const tiles = [
    {
      label: 'Active items',
      value: totals.activeItems,
      icon: Package,
      note: 'Archived items not counted',
      to: '/items',
    },
    {
      label: 'At or below reorder level',
      value: low,
      icon: TriangleAlert,
      tone: low > 0 ? 'warning' : null,
      note: low === 0 ? 'Nothing to reorder' : dismissed > 0 ? `${totals.openAlerts} open, ${dismissed} dismissed` : 'All open alerts',
      to: '/items?lowStock=true',
    },
    {
      label: 'Movements today',
      value: totals.movementsToday,
      icon: ArrowLeftRight,
      note: 'Since midnight',
    },
    {
      label: 'Items moved this week',
      value: totals.itemsMovedThisWeek,
      icon: PackageSearch,
      note: 'Distinct items since Monday',
    },
  ]

  return (
    <>
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" step={0.06}>
        {tiles.map((t) => (
          <StaggerItem key={t.label}>
            <StatTile {...t} />
          </StaggerItem>
        ))}
      </Stagger>

      <Card title="Receipts and issues, last 8 weeks" icon={ChartColumn}>
        <WeeklyVolumeChart weeks={weekly} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="On hand by category" icon={Layers}>
          <Breakdown
            rows={byCategory.map((c) => ({ id: c.id, name: c.name, items: c.items, units: c.units }))}
            linkFor={(id) => `/items?category=${id}`}
            empty="No categories yet."
          />
        </Card>
        <Card title="On hand by location" icon={MapPin}>
          <Breakdown
            rows={byLocation.map((l) => ({ id: l.id, name: l.name, code: l.code, items: l.items, units: l.units }))}
            linkFor={(id) => `/items?location=${id}`}
            empty="No locations yet."
          />
        </Card>
      </div>

      <p className="text-xs text-base-content/50">
        Days and weeks follow {timeZone.replace('_', ' ')} time. Stock of archived items still counts in the breakdowns,
        since it is still on the shelf.
      </p>
    </>
  )
}

function StatTile({ label, value, icon: Icon, note, to, tone }) {
  const body = (
    <div className="card-body gap-1 p-5">
      <div className="flex items-center justify-between text-sm text-base-content/70">
        <span>{label}</span>
        <Icon className={`size-4 ${tone === 'warning' ? 'text-warning-ink' : 'text-primary'}`} />
      </div>
      <AnimatedNumber value={value} className="text-3xl font-bold tabular-nums" />
      <span className={`text-xs ${tone === 'warning' ? 'text-warning-ink' : 'text-base-content/60'}`}>{note}</span>
    </div>
  )
  const className = `card h-full border bg-base-100 shadow-sm ${tone === 'warning' ? 'border-warning/40' : 'border-base-300'}`
  return to ? (
    <Link to={to} className={`${className} transition hover:border-primary/40 hover:shadow-md`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

// One row per category or location. Quantities are listed per unit, never
// added across units (5 boxes and 5 kg are not "10"). The bar shows how many
// distinct items are in stock there, the one figure that does add up.
function Breakdown({ rows, linkFor, empty }) {
  if (!rows.length) return <p className="text-sm text-base-content/60">{empty}</p>
  const most = Math.max(1, ...rows.map((r) => r.items))
  return (
    <ul className="divide-y divide-base-200">
      {rows.map((r) => (
        <li key={r.id}>
          <Link to={linkFor(r.id)} className="group -mx-2 block rounded-lg px-2 py-2.5 hover:bg-base-200/60">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium group-hover:text-primary">
                {r.code && <span className="mr-2 font-mono text-xs text-base-content/60">{r.code}</span>}
                {r.name}
              </span>
              <span className="shrink-0 text-xs text-base-content/60">
                {r.items === 0 ? 'Nothing in stock' : `${r.items} ${r.items === 1 ? 'item' : 'items'} in stock`}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-base-200" aria-hidden>
              <div className="h-full rounded-full bg-primary/50" style={{ width: `${(r.items / most) * 100}%` }} />
            </div>
            {r.units.length > 0 && (
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm tabular-nums">
                {r.units.map((u) => (
                  <span key={u.unit}>
                    {num.format(u.quantity)} <span className="text-base-content/60">{u.unit}</span>
                  </span>
                ))}
              </p>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}
