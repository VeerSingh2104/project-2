import { Link } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { AnimatedNumber } from '../components/motion'
import { BinLabel, Card, ErrorBanner, Loading, PageHeader } from '../components/ui'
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
      note: 'Archived items not counted',
      to: '/items',
    },
    {
      label: 'At or below reorder level',
      value: low,
      tone: low > 0 ? 'warning' : null,
      note: low === 0 ? 'Nothing to reorder' : dismissed > 0 ? `${totals.openAlerts} open, ${dismissed} dismissed` : 'All open alerts',
      to: '/items?lowStock=true',
    },
    {
      label: 'Movements today',
      value: totals.movementsToday,
      note: 'Since midnight',
    },
    {
      label: 'Items moved this week',
      value: totals.itemsMovedThisWeek,
      note: 'Distinct items since Monday',
    },
  ]

  return (
    <>
      {/* The tally board: four figures on one panel, divided by rules like a
          whiteboard by the loading bay. */}
      <section aria-label="Headline numbers" className="grid overflow-hidden rounded-box border border-base-300 bg-base-100 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t) => (
          <Tally key={t.label} {...t} />
        ))}
      </section>

      <Card title="Receipts and issues, last 8 weeks">
        <WeeklyVolumeChart weeks={weekly} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="On hand by category">
          <Breakdown
            rows={byCategory.map((c) => ({ id: c.id, name: c.name, items: c.items, units: c.units }))}
            linkFor={(id) => `/items?category=${id}`}
            empty="No categories yet."
          />
        </Card>
        <Card title="On hand by location">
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

function Tally({ label, value, note, to, tone }) {
  const caution = tone === 'warning'
  const body = (
    <>
      {/* Safety yellow marks the one figure that needs action. */}
      {caution && <span className="absolute inset-x-0 top-0 h-1 bg-warning" aria-hidden="true" />}
      <AnimatedNumber value={value} className="num font-display block text-5xl" />
      <span className="mt-2 block font-medium">{label}</span>
      <span className={`block text-sm ${caution ? 'text-warning-ink' : 'text-base-content/60'}`}>{note}</span>
    </>
  )
  const cell =
    'relative border-base-300 px-5 pt-5 pb-4 not-first:border-t sm:not-first:border-t-0 sm:nth-[n+3]:border-t xl:nth-[n+3]:border-t-0 sm:even:border-l xl:not-first:border-l'
  return to ? (
    <Link to={to} className={`${cell} transition-colors hover:bg-base-200/60`}>
      {body}
    </Link>
  ) : (
    <div className={cell}>{body}</div>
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
      {rows.map((r) => (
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
            <div className="mt-2 h-1.5 overflow-hidden rounded-[1px] bg-base-200" aria-hidden="true">
              <div className="h-full bg-base-content/40" style={{ width: `${(r.items / most) * 100}%` }} />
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
