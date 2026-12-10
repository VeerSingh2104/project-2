import { BinLabel } from './ui'

// A static page of the ledger for one item at one location: what the product
// is, shown rather than described. Used on the sign-in and landing pages.
const LINES = [
  { when: 'Mon 09:10', what: 'Received from supplier', change: 40, after: 40, by: 'Rahul' },
  { when: 'Tue 14:25', what: 'Issued to SITE-150', change: -12, after: 28, by: 'Rahul' },
  { when: 'Wed 11:02', what: 'Sent to SHOP-S18', change: -10, after: 18, by: 'Rahul' },
  { when: 'Thu 16:40', what: 'Counted: 1 box damaged', change: -1, after: 17, by: 'Meera' },
]

export default function StockCard({ className = '' }) {
  return (
    <figure className={`rounded-box border border-base-300 bg-base-100 text-base-content ${className}`}>
      <figcaption className="flex items-center justify-between gap-3 border-b border-base-300 px-4 py-3">
        <span className="min-w-0">
          <span className="block truncate font-semibold">Wood screws 8 x 25 mm</span>
          <span className="font-code text-sm text-base-content/60" translate="no">
            SCR-8X25
          </span>
        </span>
        <BinLabel code="WH-N63" />
      </figcaption>
      <table className="w-full text-sm">
        <thead className="text-left text-base-content/60">
          <tr>
            <th className="px-4 pt-2.5 pb-1 font-medium">When</th>
            <th className="px-2 pt-2.5 pb-1 font-medium">Entry</th>
            <th className="px-2 pt-2.5 pb-1 text-right font-medium">Change</th>
            <th className="px-4 pt-2.5 pb-1 text-right font-medium">On hand</th>
          </tr>
        </thead>
        <tbody>
          {LINES.map((l) => (
            <tr key={l.when} className="border-t border-base-300/70">
              <td className="num px-4 py-2 whitespace-nowrap text-base-content/60">{l.when}</td>
              <td className="px-2 py-2">
                {l.what}
                <span className="block text-xs text-base-content/55">by {l.by}</span>
              </td>
              <td className={`num px-2 py-2 text-right font-semibold ${l.change > 0 ? 'text-in-ink' : 'text-out-ink'}`}>
                {l.change > 0 ? `+${l.change}` : `−${-l.change}`}
              </td>
              <td className="num px-4 py-2 text-right font-semibold">{l.after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-base-300 px-4 py-2.5 text-sm text-base-content/60">
        Entries can&rsquo;t be edited or deleted. On hand is always their sum.
      </p>
    </figure>
  )
}
