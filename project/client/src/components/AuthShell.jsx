import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowLeft, ArrowRightLeft, Boxes, History, ShieldCheck } from 'lucide-react'
import { Stagger, StaggerItem } from './motion'
import ThemeToggle from './ThemeToggle'

const FEATURES = [
  { icon: ArrowRightLeft, text: 'Receipts, issues and transfers, recorded atomically' },
  { icon: History, text: 'Append-only ledger: every change has a who and a when' },
  { icon: ShieldCheck, text: 'Stock can never go below zero at any location' },
]

// Shared frame for the sign-in and sign-up pages: a branded panel with
// drifting colour on the left (large screens), the form card on the right.
export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-neutral p-12 text-neutral-content lg:flex lg:flex-col lg:justify-between">
        <motion.div
          className="pointer-events-none absolute -top-32 -right-32 size-96 rounded-full bg-primary/40 blur-3xl"
          animate={{ x: [0, -60, 20, 0], y: [0, 50, -30, 0], scale: [1, 1.15, 0.95, 1] }}
          transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="pointer-events-none absolute -bottom-40 -left-20 size-96 rounded-full bg-secondary/30 blur-3xl"
          animate={{ x: [0, 70, -20, 0], y: [0, -40, 30, 0], scale: [1, 0.9, 1.2, 1] }}
          transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="pointer-events-none absolute top-1/2 left-1/3 size-72 rounded-full bg-accent/20 blur-3xl"
          animate={{ x: [0, 40, -50, 0], y: [0, -60, 20, 0] }}
          transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut' }}
        />
        <Link to="/" className="relative flex w-fit items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-primary text-primary-content shadow-lg">
            <Boxes className="size-6" />
          </div>
          <span className="text-lg font-bold">Stock Control</span>
        </Link>
        <Stagger className="relative space-y-6" delay={0.15} step={0.1}>
          <StaggerItem as="h2" className="text-4xl leading-tight font-bold">
            Know what you have,
            <br />
            and where it is.
          </StaggerItem>
          <ul className="space-y-3">
            {FEATURES.map(({ icon: Icon, text }) => (
              <StaggerItem as="li" key={text} className="flex items-center gap-3 text-neutral-content/80">
                <span className="grid size-8 place-items-center rounded-lg bg-white/10">
                  <Icon className="size-4" />
                </span>
                {text}
              </StaggerItem>
            ))}
          </ul>
        </Stagger>
        <p className="relative text-xs text-neutral-content/40">Inventory &amp; stock control</p>
      </div>

      <div className="relative flex flex-col items-center justify-center bg-base-200 px-4 py-12">
        <Link to="/" className="btn btn-ghost btn-sm absolute top-4 left-4 gap-1 text-base-content/60">
          <ArrowLeft className="size-4" />
          Home
        </Link>
        <ThemeToggle className="absolute top-4 right-4" />
        <motion.div
          className="card w-full max-w-md border border-base-300 bg-base-100 shadow-xl"
          initial={{ opacity: 0, y: 30, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24, delay: 0.1 }}
        >
          <div className="card-body gap-4">
            <div className="mb-2">
              <div className="mb-4 grid size-11 place-items-center rounded-xl bg-primary text-primary-content lg:hidden">
                <Boxes className="size-6" />
              </div>
              <h1 className="text-2xl font-bold">{title}</h1>
              <p className="text-sm text-base-content/60">{subtitle}</p>
            </div>
            {children}
          </div>
        </motion.div>
        {footer && <div className="mt-6 text-sm text-base-content/60">{footer}</div>}
      </div>
    </div>
  )
}
