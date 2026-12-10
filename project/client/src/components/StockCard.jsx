import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { AnimatedNumber } from './motion'
import { ease } from './motionPresets'
import { BinLabel } from './ui'

// A page of the ledger for one item at one location: what the product is,
// shown rather than described. Used on the sign-in and landing pages.
// With `animated`, the entries are written in one after another and the
// on-hand figure follows them, the way the real ledger adds up.
const LINES = [
  { when: 'Mon 09:10', what: 'Received from supplier', change: 40, after: 40, by: 'Rahul' },
  { when: 'Tue 14:25', what: 'Issued to SITE-150', change: -12, after: 28, by: 'Rahul' },
  { when: 'Wed 11:02', what: 'Sent to SHOP-S18', change: -10, after: 18, by: 'Rahul' },
  { when: 'Thu 16:40', what: 'Counted: 1 box damaged', change: -1, after: 17, by: 'Meera' },
]
const STEP = 0.45 // seconds between entries
export const LEDGER_DONE = 0.3 + LINES.length * STEP // when the last entry has landed

export default function StockCard({ className = '', animated = false, delay = 0 }) {
  const row = (i) =>
    animated
      ? {
          initial: { opacity: 0, x: -10 },
          animate: { opacity: 1, x: 0 },
          transition: { duration: 0.45, ease, delay: delay + 0.3 + i * STEP },
        }
      : {}
  return (
    <figure className={`overflow-hidden rounded-box border border-base-300 bg-base-100 text-base-content shadow-lift ${className}`}>
      <figcaption className="flex items-center justify-between gap-3 border-b border-base-300 bg-base-200/40 px-4 py-3">
        <span className="min-w-0">
          <span className="block truncate font-semibold">Wood screws 8 x 25 mm</span>
          <span className="font-code text-sm text-base-content/60" translate="no">
            SCR-8X25
          </span>
        </span>
        <span className="text-right">
          <BinLabel code="WH-N63" />
          <span className="mt-1 block text-xs text-base-content/60">
            On hand{' '}
            <span className="num font-display text-base text-base-content">
              {animated ? <Ticker delay={delay} /> : 17}
            </span>{' '}
            box
          </span>
        </span>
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
          {LINES.map((l, i) => (
            <motion.tr key={l.when} className="border-t border-base-300/70" {...row(i)}>
              <td className="num px-4 py-2 whitespace-nowrap text-base-content/60">{l.when}</td>
              <td className="px-2 py-2">
                {l.what}
                <span className="block text-xs text-base-content/55">by {l.by}</span>
              </td>
              <td className={`num px-2 py-2 text-right font-semibold ${l.change > 0 ? 'text-in-ink' : 'text-out-ink'}`}>
                {l.change > 0 ? `+${l.change}` : `−${-l.change}`}
              </td>
              <td className="num px-4 py-2 text-right font-semibold">{l.after}</td>
            </motion.tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-base-300 px-4 py-2.5 text-sm text-base-content/60">
        Entries can&rsquo;t be edited or deleted. On hand is always their sum.
      </p>
    </figure>
  )
}

// The header's on-hand figure, stepping through each entry's running total
// as that entry appears.
function Ticker({ delay }) {
  const reduce = useReducedMotion()
  const [value, setValue] = useState(reduce ? 17 : 0)
  useEffect(() => {
    if (reduce) return
    const timers = LINES.map((l, i) => setTimeout(() => setValue(l.after), (delay + 0.3 + i * STEP) * 1000 + 150))
    return () => timers.forEach(clearTimeout)
  }, [delay, reduce])
  return <AnimatedNumber value={value} />
}
