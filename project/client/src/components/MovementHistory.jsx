import { Badge, Table } from './ui'

const KIND_TONES = { receipt: 'green', issue: 'slate', transfer: 'slate', adjustment: 'amber' }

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
        <tr key={m.id}>
          <td className="px-4 py-2 whitespace-nowrap text-slate-600">{fmt.format(new Date(m.createdAt))}</td>
          <td className="px-4 py-2">
            <Badge tone={KIND_TONES[m.kind]}>{m.kind}</Badge>
          </td>
          <td className="px-4 py-2 whitespace-nowrap">
            {m.location.code}
            {m.toLocation && <> → {m.toLocation.code}</>}
          </td>
          <td className="px-4 py-2 font-mono">
            {m.kind === 'transfer' ? `${m.quantity} moved` : signed(m.netChange)}
          </td>
          <td className="px-4 py-2 font-mono">{m.totalAfter}</td>
          <td className="px-4 py-2">{m.recordedBy?.name}</td>
          <td className="px-4 py-2 text-slate-600">
            {m.reason && <span className="font-medium text-slate-800">{m.reason}</span>}
            {m.reason && m.note && ' · '}
            {m.note}
          </td>
        </tr>
      ))}
    </Table>
  )
}
