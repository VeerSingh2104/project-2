import { ArrowDownToLine, ArrowRight, ArrowRightLeft, ArrowUpFromLine, SlidersHorizontal } from 'lucide-react'
import { BinLabel, Skeleton, Table } from './ui'

// Stock in is blue and stock out is orange, as in the dashboard chart;
// transfers and adjustments are neutral (they don't change the business's
// total the same way). Words carry the meaning, colour only reinforces it.
const KINDS = {
  receipt: { label: 'Receipt', icon: ArrowDownToLine, className: 'text-in-ink' },
  issue: { label: 'Issue', icon: ArrowUpFromLine, className: 'text-out-ink' },
  transfer: { label: 'Transfer', icon: ArrowRightLeft, className: 'text-base-content/80' },
  adjustment: { label: 'Adjustment', icon: SlidersHorizontal, className: 'text-base-content/80' },
}

const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const signed = (n) => (n > 0 ? `+${n}` : `−${-n}`)

// The ledger for one item. The API returns it oldest first with a running
// total; shown newest first so the latest activity is at the top.
export default function MovementHistory({ movements, loading }) {
  if (loading)
    return (
      <div className="rounded-box border border-base-300 bg-base-100 p-4 shadow-panel">
        <Skeleton rows={3} label="Loading movements…" />
      </div>
    )
  const rows = [...movements].reverse()
  return (
    <Table
      head={['When', 'Movement', 'Where', 'Change', 'On hand after', 'By', 'Reason and note']}
      empty={rows.length === 0 && 'No movements yet. Record the first receipt above.'}
    >
      {rows.map((m) => {
        const kind = KINDS[m.kind]
        const Icon = kind.icon
        return (
          <tr key={m.id} className="hover:bg-base-200/50">
            <td className="num whitespace-nowrap text-base-content/65">{fmt.format(new Date(m.createdAt))}</td>
            <td className={`whitespace-nowrap font-medium ${kind.className}`}>
              <span className="inline-flex items-center gap-1.5">
                <Icon className="size-4" aria-hidden="true" />
                {kind.label}
              </span>
            </td>
            <td className="whitespace-nowrap">
              <span className="inline-flex items-center gap-1.5">
                <BinLabel code={m.location.code} />
                {m.toLocation && (
                  <>
                    <ArrowRight className="size-3.5 text-base-content/50" aria-label="to" />
                    <BinLabel code={m.toLocation.code} />
                  </>
                )}
              </span>
            </td>
            <td
              className={`num font-semibold whitespace-nowrap ${
                m.kind === 'transfer' ? 'text-base-content/65' : m.netChange > 0 ? 'text-in-ink' : 'text-out-ink'
              }`}
            >
              {m.kind === 'transfer' ? `${m.quantity} moved` : signed(m.netChange)}
            </td>
            <td className="num font-semibold">{m.totalAfter}</td>
            <td className="whitespace-nowrap">{m.recordedBy?.name}</td>
            <td className="min-w-48 text-base-content/75">
              {m.reason && <span className="block font-medium text-base-content">{m.reason}</span>}
              {m.note && <span className="block">{m.note}</span>}
            </td>
          </tr>
        )
      })}
    </Table>
  )
}
