import { ArrowDownToLine, ArrowRight, ArrowRightLeft, ArrowUpFromLine, SlidersHorizontal } from 'lucide-react'
import { Badge, Table } from './ui'

const KINDS = {
  receipt: { tone: 'green', icon: ArrowDownToLine },
  issue: { tone: 'blue', icon: ArrowUpFromLine },
  transfer: { tone: 'primary', icon: ArrowRightLeft },
  adjustment: { tone: 'amber', icon: SlidersHorizontal },
}

const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const signed = (n) => (n > 0 ? `+${n}` : String(n))

// The ledger for one item. The API returns it oldest first with a running
// total; shown newest first so the latest activity is at the top.
export default function MovementHistory({ movements }) {
  const rows = [...movements].reverse()
  return (
    <Table
      head={['When', 'Kind', 'Where', 'Change', 'Total after', 'By', 'Reason / note']}
      empty={rows.length === 0 && 'No movements recorded yet.'}
    >
      {rows.map((m) => (
        <tr key={m.id} className="hover:bg-base-200/60">
          <td className="whitespace-nowrap text-base-content/60">{fmt.format(new Date(m.createdAt))}</td>
          <td>
            <Badge tone={KINDS[m.kind].tone} icon={KINDS[m.kind].icon}>
              {m.kind}
            </Badge>
          </td>
          <td className="whitespace-nowrap font-mono text-xs">
            <span className="inline-flex items-center gap-1">
              {m.location.code}
              {m.toLocation && (
                <>
                  <ArrowRight className="size-3 text-base-content/40" /> {m.toLocation.code}
                </>
              )}
            </span>
          </td>
          <td
            className={`num font-semibold ${
              m.kind === 'transfer' ? 'text-base-content/60' : m.netChange > 0 ? 'text-success' : 'text-error'
            }`}
          >
            {m.kind === 'transfer' ? `${m.quantity} moved` : signed(m.netChange)}
          </td>
          <td className="num">{m.totalAfter}</td>
          <td>{m.recordedBy?.name}</td>
          <td className="text-base-content/70">
            {m.reason && <span className="font-medium text-base-content">{m.reason}</span>}
            {m.reason && m.note && ' · '}
            {m.note}
          </td>
        </tr>
      ))}
    </Table>
  )
}
