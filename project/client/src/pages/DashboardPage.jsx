import { Link } from 'react-router-dom'
import { ArrowUpRight, Boxes, Clock, PackageSearch, Repeat2, TriangleAlert } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { AnimatedNumber, GrowBar, Stagger, StaggerItem } from '../components/motion'
import { BinLabel, Card, ErrorBanner, PageHeader, Skeleton } from '../components/ui'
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
        title="Stock position"
        subtitle={
          user.role === 'manager'
            ? 'Every location, as of now.'
            : 'Every location, as of now. You record movements at the locations you are assigned to.'
        }
      />

      {waiting && (
        <div role="status" className="alert alert-warning alert-soft">
          <Clock className="size-5" aria-hidden="true" />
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
      {loading && !data && <DashboardSkeleton />}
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
      note: 'Archived items not counted',
      to: '/items',
      icon: Boxes,
    },
    {
      label: 'At or below reorder level',
      value: low,
      tone: low > 0 ? 'warning' : null,
      note: low === 0 ? 'Nothing to reorder' : dismissed > 0 ? `${totals.openAlerts} open, ${dismissed} dismissed` : 'All open alerts',
      to: '/items?lowStock=true',
      icon: TriangleAlert,
    },
    {
      label: 'Movements today',
      value: totals.movementsToday,
      note: 'Since midnight',
      icon: Repeat2,
    },
    {
      label: 'Items moved this week',
      value: totals.itemsMovedThisWeek,
      note: 'Distinct items since Monday',
      icon: PackageSearch,
    },
  ]

  return (
    <>
      {/* The tally board: four figures that arrive one after another and
          count up to their value. */}
      <Stagger as="section" aria-label="Headline numbers" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" gap={0.07}>
        {tiles.map((t) => (
          <StaggerItem key={t.label}>
            <Tally {...t} />
          </StaggerItem>
        ))}
      </Stagger>

      <Card title="Receipts and issues" subtitle="Quantity in and out, last 8 weeks">
        <WeeklyVolumeChart weeks={weekly} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="On hand by category" subtitle="Bar: items in stock">
          <Breakdown
            rows={byCategory.map((c) => ({ id: c.id, name: c.name, items: c.items, units: c.units }))}
            linkFor={(id) => `/items?category=${id}`}
            empty="No categories yet."
          />
        </Card>
        <Card title="On hand by location" subtitle="Bar: items in stock">
          <Breakdown
            rows={byLocation.map((l) => ({ id: l.id, name: l.name, code: l.code, items: l.items, units: l.units }))}
            linkFor={(id) => `/items?location=${id}`}
            empty="No locations yet."
          />
        </Card>
      </div>

      <p className="text-sm text-base-content/60">
        Days and weeks follow {timeZone.replace('_', ' ')} time. Stock of archived items still counts in the breakdowns,
        since it is still on the shelf.
      </p>
    </>
  )
}

function Tally({ label, value, note, to, tone, icon: Icon }) {
  const caution = tone === 'warning'
  const body = (
    <>
      {/* Hazard tape marks the one figure that needs action. */}
      {caution && <span className="hazard-tape absolute inset-x-0 top-0 h-1.5" aria-hidden="true" />}
      <span className="flex items-start justify-between gap-3">
        <AnimatedNumber value={value} countUp className="num font-display block text-5xl" />
        <span
          className={`grid size-10 shrink-0 place-items-center rounded-lg ${
            caution ? 'bg-warning text-warning-content' : 'bg-base-200 text-base-content/70'
          }`}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </span>
      <span className="mt-3 flex items-center gap-1 font-semibold">
        {label}
        {to && (
          <ArrowUpRight
            className="size-4 -translate-x-1 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-60"
            aria-hidden="true"
          />
        )}
      </span>
      <span className={`block text-sm ${caution ? 'font-medium text-warning-ink' : 'text-base-content/60'}`}>{note}</span>
    </>
  )
  const cell = 'group relative block h-full overflow-hidden rounded-box border border-base-300 bg-base-100 px-5 pt-5 pb-4 shadow-panel'
  return to ? (
    <Link to={to} className={`${cell} transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-base-content/20 hover:shadow-lift`}>
      {body}
    </Link>
  ) : (
    <div className={cell}>{body}</div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading the dashboard…">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-box border border-base-300 bg-base-100 p-5 shadow-panel">
            <div className="skeleton-bar h-11 w-20" />
            <div className="skeleton-bar mt-4 h-4 w-36" />
            <div className="skeleton-bar mt-2 h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="rounded-box border border-base-300 bg-base-100 p-5 shadow-panel">
        <div className="skeleton-bar h-56 w-full" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-box border border-base-300 bg-base-100 p-5 shadow-panel">
            <Skeleton rows={5} />
          </div>
        ))}
      </div>
    </div>
  )
}

// One row per category or location. Quantities are listed per unit, never
// added across units (5 boxes and 5 kg are not "10"). The bar shows how many
// distinct items are in stock there, the one figure that does add up.
function Breakdown({ rows, linkFor, empty }) {
  if (!rows.length) return <p className="text-sm text-base-content/60">{empty}</p>
  const most = Math.max(1, ...rows.map((r) => r.items))
  return (
    <ul className="divide-y divide-base-300">
      {rows.map((r, i) => (
        <li key={r.id}>
          <Link to={linkFor(r.id)} className="group -mx-2 block rounded-[4px] px-2 py-3 hover:bg-base-200/60">
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 font-medium group-hover:underline">
                {r.code && <BinLabel code={r.code} />}
                <span className="truncate">{r.name}</span>
              </span>
              <span className="num shrink-0 text-sm text-base-content/60">
                {r.items === 0 ? 'Nothing in stock' : `${r.items} ${r.items === 1 ? 'item' : 'items'} in stock`}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-base-200" aria-hidden="true">
              <GrowBar percent={(r.items / most) * 100} delay={0.15 + i * 0.05} className="h-full rounded-full bg-base-content/70" />
            </div>
            {r.units.length > 0 && (
              <p className="num mt-1.5 flex flex-wrap gap-x-4">
                {r.units.map((u) => (
                  <span key={u.unit}>
                    <span className="font-semibold">{num.format(u.quantity)}</span> <span className="text-base-content/60">{u.unit}</span>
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
