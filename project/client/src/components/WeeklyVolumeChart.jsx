import { useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { ChartColumn, Table2 } from 'lucide-react'
import { ease } from './motionPresets'

// Receipt and issue volume per week, as grouped bars. Two series from the
// validated reference palette (blue, orange: adjacent CVD ΔE 26.6). Orange is
// under 3:1 against white, so identity never rests on colour alone: a legend
// names both series with their totals, every bar has a tooltip, and the same
// numbers are one click away as a table.
const SERIES = [
  // Colours come from the theme (index.css), stepped for light and dark.
  { key: 'received', count: 'receipts', label: 'Received', noun: 'receipt', color: 'var(--viz-1)' },
  { key: 'issued', count: 'issues', label: 'Issued', noun: 'issue', color: 'var(--viz-2)' },
]

// Drawn in real pixels at the container's width (not a scaled viewBox), so
// axis text stays at its true size, matching the page, at any width.
const H = 240
const M = { top: 12, right: 8, bottom: 28, left: 44 }
const PLOT_H = H - M.top - M.bottom

function useWidth(fallback) {
  const ref = useRef(null)
  const [width, setWidth] = useState(fallback)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

const day = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const num = new Intl.NumberFormat('en')
const parse = (iso) => new Date(`${iso}T00:00:00Z`)
const weekLabel = (iso) => day.format(parse(iso))
const weekRange = (iso) => {
  const end = parse(iso)
  end.setUTCDate(end.getUTCDate() + 6)
  return `${weekLabel(iso)} – ${day.format(end)}`
}
const plural = (n, noun) => `${num.format(n)} ${noun}${n === 1 ? '' : 's'}`

// A round axis maximum (1, 2, 5 × 10^n) with four even steps under it.
function niceMax(value) {
  if (value <= 0) return 4
  const step = value / 4
  const pow = 10 ** Math.floor(Math.log10(step))
  const nice = [1, 2, 2.5, 5, 10].find((m) => m * pow >= step) * pow
  return nice * 4
}

// A bar with rounded top corners and a flat base on the axis.
function barPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

export default function WeeklyVolumeChart({ weeks }) {
  const [view, setView] = useState('chart')
  const [boxRef, W] = useWidth(640)
  const PLOT_W = W - M.left - M.right
  const [active, setActive] = useState(null)

  const max = niceMax(Math.max(...weeks.flatMap((w) => [w.received, w.issued])))
  const y = (v) => M.top + PLOT_H - (v / max) * PLOT_H
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i)
  const slot = PLOT_W / weeks.length
  const barW = Math.min(22, (slot * 0.62) / 2)
  const gap = 2
  const totals = Object.fromEntries(SERIES.map((s) => [s.key, weeks.reduce((sum, w) => sum + w[s.key], 0)]))
  const shown = active === null ? null : weeks[active]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-4 text-sm" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <span className="size-3 rounded-sm" style={{ background: s.color }} aria-hidden />
              <span>{s.label}</span>
              <span className="num text-base-content/65">{num.format(totals[s.key])} in 8 weeks</span>
            </li>
          ))}
        </ul>
        <div role="tablist" aria-label="Show as" className="join">
          <button
            role="tab"
            aria-selected={view === 'chart'}
            className={`btn join-item btn-xs ${view === 'chart' ? 'btn-active' : 'btn-ghost'}`}
            onClick={() => setView('chart')}
          >
            <ChartColumn className="size-3.5" aria-hidden="true" /> Chart
          </button>
          <button
            role="tab"
            aria-selected={view === 'table'}
            className={`btn join-item btn-xs ${view === 'table' ? 'btn-active' : 'btn-ghost'}`}
            onClick={() => setView('table')}
          >
            <Table2 className="size-3.5" aria-hidden="true" /> Table
          </button>
        </div>
      </div>

      {view === 'chart' ? (
        <div className="relative" ref={boxRef}>
          <svg
            width={W}
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            className="block"
            role="img"
            aria-label={`Received and issued quantity per week for the last ${weeks.length} weeks`}
            onMouseLeave={() => setActive(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={M.left}
                  x2={W - M.right}
                  y1={y(t)}
                  y2={y(t)}
                  className={t === 0 ? 'stroke-base-content/30' : 'stroke-base-content/10'}
                />
                <text x={M.left - 8} y={y(t) + 4} textAnchor="end" className="fill-base-content/60 text-[11px]">
                  {num.format(t)}
                </text>
              </g>
            ))}

            {weeks.map((w, i) => {
              const x0 = M.left + slot * i
              const mid = x0 + slot / 2
              const isLast = i === weeks.length - 1
              // Narrow screens: label every other week, counting back from this one.
              const labelled = slot >= 48 || (weeks.length - 1 - i) % 2 === 0
              return (
                <g
                  key={w.weekStart}
                  tabIndex={0}
                  role="button"
                  aria-label={`${weekRange(w.weekStart)}: received ${w.received}, issued ${w.issued}`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  // The focus ring is drawn on the week's rectangle (index.css),
                  // since an outline on an SVG <g> isn't drawn reliably.
                  className="chart-week outline-none"
                >
                  {/* The hit target is the whole week, not just the bars. */}
                  <rect
                    x={x0}
                    y={M.top}
                    width={slot}
                    height={PLOT_H}
                    className={active === i ? 'fill-base-content/5' : 'fill-transparent'}
                  />
                  {SERIES.map((s, k) => {
                    const v = w[s.key]
                    if (!v) return null
                    const x = k === 0 ? mid - gap / 2 - barW : mid + gap / 2
                    // Bars grow up from the axis, week by week, when the chart appears.
                    return (
                      <motion.path
                        key={s.key}
                        d={barPath(x, y(v), barW, y(0) - y(v))}
                        style={{ fill: s.color, transformBox: 'fill-box', transformOrigin: 'bottom' }}
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        transition={{ duration: 0.7, ease, delay: 0.2 + i * 0.05 + k * 0.03 }}
                      />
                    )
                  })}
                  {labelled && (
                    <text
                      x={mid}
                      y={H - 8}
                      textAnchor="middle"
                      className={`text-[11px] ${isLast ? 'fill-base-content font-semibold' : 'fill-base-content/60'}`}
                    >
                      {isLast ? 'This week' : weekLabel(w.weekStart)}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>

          {shown && (
            <motion.div
              key={active}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              role="status"
              className="pointer-events-none absolute top-2 z-10 w-52 rounded-box border border-base-300 bg-base-100 p-3 text-sm shadow-lift"
              style={
                active < weeks.length / 2
                  ? { left: `${((M.left + slot * (active + 1)) / W) * 100}%` }
                  : { right: `${((W - M.left - slot * active) / W) * 100}%` }
              }
            >
              <p className="mb-1.5 font-semibold">Week of {weekRange(shown.weekStart)}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                  <span className="flex-1">{s.label}</span>
                  <span className="font-semibold num">{num.format(shown[s.key])}</span>
                </p>
              ))}
              <p className="mt-1.5 text-xs text-base-content/60">
                {plural(shown.receipts, 'receipt')}, {plural(shown.issues, 'issue')}
              </p>
            </motion.div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="table table-sm">
            <thead>
              <tr>
                <th>Week of</th>
                <th className="text-right">Received</th>
                <th className="text-right">Receipts</th>
                <th className="text-right">Issued</th>
                <th className="text-right">Issues</th>
              </tr>
            </thead>
            <tbody>
              {[...weeks].reverse().map((w) => (
                <tr key={w.weekStart}>
                  <td>{weekRange(w.weekStart)}</td>
                  <td className="text-right num">{num.format(w.received)}</td>
                  <td className="text-right num text-base-content/60">{num.format(w.receipts)}</td>
                  <td className="text-right num">{num.format(w.issued)}</td>
                  <td className="text-right num text-base-content/60">{num.format(w.issues)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-base-content/60">
        Quantities as recorded, added across units. Transfers and adjustments are not counted. Weeks start on Monday.
      </p>
    </div>
  )
}
