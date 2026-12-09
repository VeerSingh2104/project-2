import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpFromLine,
  Boxes,
  Check,
  Copy,
  History,
  LayoutDashboard,
  LogIn,
  MapPin,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { ease } from '../components/motionPresets'
import ThemeToggle from '../components/ThemeToggle'

const FEATURES = [
  {
    icon: MapPin,
    title: 'Every location, one view',
    text: 'Warehouses, shops and sites side by side. See exactly how much is where, summed live from the ledger.',
  },
  {
    icon: ArrowRightLeft,
    title: 'Transfers that cannot half-happen',
    text: 'A transfer is one record with two effects, so stock never leaves one place without arriving at the other.',
  },
  {
    icon: ShieldCheck,
    title: 'Never below zero',
    text: 'Every issue and transfer is checked inside a transaction, even when two people act at the same moment.',
  },
  {
    icon: History,
    title: 'A history nobody can rewrite',
    text: 'Movements are append-only. Every change carries who did it, when, and why.',
  },
  {
    icon: Users,
    title: 'Roles that mean something',
    text: 'Managers run the catalogue; staff record stock only at the locations they are assigned to.',
  },
  {
    icon: Search,
    title: 'Find anything fast',
    text: 'Search by name or SKU, filter by category, location or low stock, and sort by what is on hand.',
  },
]

const STEPS = [
  { icon: ArrowDownToLine, title: 'Receive', text: 'Record deliveries into any warehouse or store as they arrive.' },
  { icon: ArrowRightLeft, title: 'Move', text: 'Transfer stock between locations and issue it to sites and customers.' },
  { icon: History, title: 'Track', text: 'Watch totals update and see the full trail behind every number.' },
]

const ROLES = [
  {
    icon: ShieldCheck,
    name: 'Manager',
    tone: 'from-primary to-secondary',
    points: [
      'Create and edit items, categories and locations',
      'Record any movement, including stock adjustments',
      'Assign staff to the locations they work at',
      'Archive items without losing their history',
    ],
  },
  {
    icon: UserRound,
    name: 'Staff',
    tone: 'from-secondary to-accent',
    points: [
      'Browse every item and its stock by location',
      'Record receipts, issues and transfers',
      'Only at the locations they are assigned to',
      'Sign up yourself; a manager assigns locations',
    ],
  },
]

const DEMO_ACCOUNTS = [
  { role: 'Manager', email: 'manager@demo.com', password: 'Manager123!' },
  { role: 'Staff', email: 'staff@demo.com', password: 'Staff123!' },
]

// Decorative sample feed for the hero card (not live data).
const FEED = [
  { kind: 'receipt', icon: ArrowDownToLine, tone: 'text-success bg-success/10', text: 'Interior emulsion 20 l', where: 'WH-N63', qty: '+24' },
  { kind: 'transfer', icon: ArrowRightLeft, tone: 'text-primary bg-primary/10', text: 'FR copper wire, 90 m', where: 'WH-GN → SITE-150', qty: '20' },
  { kind: 'issue', icon: ArrowUpFromLine, tone: 'text-info bg-info/10', text: 'Wall putty 5 kg', where: 'SITE-150', qty: '−24' },
  { kind: 'adjustment', icon: SlidersHorizontal, tone: 'text-warning bg-warning/10', text: 'Angle grinder 100 mm', where: 'WH-GN', qty: '−1' },
  { kind: 'receipt', icon: ArrowDownToLine, tone: 'text-success bg-success/10', text: 'CPVC pipe 20 mm', where: 'WH-GN', qty: '+60' },
  { kind: 'transfer', icon: ArrowRightLeft, tone: 'text-primary bg-primary/10', text: 'Claw hammer 500 g', where: 'WH-N63 → SHOP-S18', qty: '6' },
  { kind: 'issue', icon: ArrowUpFromLine, tone: 'text-info bg-info/10', text: 'LED bulb 9 W', where: 'SHOP-S18', qty: '−4' },
]

// Reveal-on-scroll wrapper.
function Reveal({ children, className, delay = 0, y = 24 }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.6, ease, delay }}
    >
      {children}
    </motion.div>
  )
}

function LiveFeed() {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 2200)
    return () => clearInterval(id)
  }, [])
  // Newest first; each row keyed by its position in the endless sequence.
  const rows = Array.from({ length: 4 }, (_, i) => {
    const n = tick + 3 - i
    return { n, ...FEED[n % FEED.length] }
  })

  return (
    <div className="card border border-base-300 bg-base-100/90 shadow-2xl shadow-primary/10 backdrop-blur">
      <div className="card-body gap-3 p-5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-success" />
            </span>
            Stock activity
          </span>
          <span className="badge badge-ghost badge-sm">Sample data</span>
        </div>
        <ul className="relative space-y-2">
          <AnimatePresence initial={false} mode="popLayout">
            {rows.map((r) => {
              const Icon = r.icon
              return (
                <motion.li
                  key={r.n}
                  layout
                  initial={{ opacity: 0, y: -16, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="flex items-center gap-3 rounded-box border border-base-300 bg-base-100 px-3 py-2.5"
                >
                  <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${r.tone}`}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{r.text}</span>
                    <span className="block truncate font-mono text-xs text-base-content/50">{r.where}</span>
                  </span>
                  <span className="num text-sm font-semibold">{r.qty}</span>
                </motion.li>
              )
            })}
          </AnimatePresence>
        </ul>
      </div>
    </div>
  )
}

function DemoAccounts() {
  const [copied, setCopied] = useState(null)
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      setTimeout(() => setCopied(null), 1500)
    } catch {
      /* clipboard blocked: the text is visible anyway */
    }
  }
  return (
    <div className="rounded-box border border-base-300 bg-base-100/70 p-4 backdrop-blur">
      <p className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-base-content/60 uppercase">
        <Sparkles className="size-3.5 text-primary" />
        Try the demo
      </p>
      <div className="space-y-1.5">
        {DEMO_ACCOUNTS.map((a) => (
          <div key={a.email} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="w-16 font-medium">{a.role}</span>
            {[a.email, a.password].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => copy(v)}
                className="inline-flex items-center gap-1 rounded-md bg-base-200 px-2 py-0.5 font-mono text-xs transition-colors hover:bg-primary/10"
                title="Copy"
              >
                {v}
                {copied === v ? <Check className="size-3 text-success" /> : <Copy className="size-3 opacity-40" />}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function LandingPage() {
  const { user } = useAuth()

  return (
    <div className="min-h-screen overflow-x-hidden">
      {/* Navigation */}
      <header className="sticky top-0 z-40 border-b border-base-300/60 bg-base-100/75 backdrop-blur-lg">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-primary to-secondary text-primary-content shadow-lg shadow-primary/30">
              <Boxes className="size-5" />
            </span>
            <span className="font-bold">Stock Control</span>
          </Link>
          <nav className="hidden items-center gap-1 text-sm md:flex">
            {[
              ['#features', 'Features'],
              ['#how', 'How it works'],
              ['#roles', 'Roles'],
            ].map(([href, label]) => (
              <a key={href} href={href} className="btn btn-ghost btn-sm font-normal">
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            {user ? (
              <Link to="/dashboard" className="btn btn-primary btn-sm">
                <LayoutDashboard className="size-4" />
                Open dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Sign in
                </Link>
                <Link to="/signup" className="btn btn-primary btn-sm shadow-md shadow-primary/30">
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative">
        <motion.div
          className="pointer-events-none absolute -top-40 left-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-primary/20 blur-3xl"
          animate={{ scale: [1, 1.12, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.div
          className="pointer-events-none absolute top-40 -right-32 size-96 rounded-full bg-secondary/20 blur-3xl"
          animate={{ x: [0, -40, 0], y: [0, 30, 0] }}
          transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 lg:grid-cols-[1.1fr_1fr] lg:px-8 lg:py-24">
          <div className="space-y-6">
            <motion.span
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease }}
              className="badge badge-primary badge-soft gap-1.5 py-3"
            >
              <MapPin className="size-3.5" />
              Built for multi-location stock
            </motion.span>
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease, delay: 0.05 }}
              className="text-4xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl lg:text-6xl"
            >
              Every unit, every location,{' '}
              <span className="animate-gradient bg-gradient-to-r from-primary via-secondary to-primary bg-[length:200%_auto] bg-clip-text text-transparent">
                every change
              </span>{' '}
              accounted for.
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease, delay: 0.12 }}
              className="max-w-xl text-lg text-base-content/70"
            >
              Stock Control tracks what you hold across warehouses, shops and sites, with an append-only history
              behind every number and rules that stop stock going negative.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease, delay: 0.2 }}
              className="flex flex-wrap gap-3"
            >
              {user ? (
                <Link to="/dashboard" className="btn btn-primary btn-lg shadow-xl shadow-primary/30">
                  Open dashboard
                  <ArrowRight className="size-5" />
                </Link>
              ) : (
                <>
                  <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
                    <Link to="/signup" className="btn btn-primary btn-lg shadow-xl shadow-primary/30">
                      <UserPlus className="size-5" />
                      Create account
                    </Link>
                  </motion.div>
                  <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
                    <Link to="/login" className="btn btn-lg border-base-300 bg-base-100">
                      <LogIn className="size-5" />
                      Sign in
                    </Link>
                  </motion.div>
                </>
              )}
            </motion.div>
            {!user && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, ease, delay: 0.3 }}
                className="max-w-md"
              >
                <DemoAccounts />
              </motion.div>
            )}
          </div>

          <motion.div
            initial={{ opacity: 0, x: 30, rotate: 2 }}
            animate={{ opacity: 1, x: 0, rotate: 0 }}
            transition={{ duration: 0.8, ease, delay: 0.2 }}
            className="relative"
          >
            <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}>
              <LiveFeed />
            </motion.div>
            <motion.div
              className="absolute -bottom-6 -left-6 hidden rounded-box border border-base-300 bg-base-100 p-4 shadow-xl sm:block"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1, y: [0, 6, 0] }}
              transition={{ opacity: { delay: 0.7 }, scale: { delay: 0.7 }, y: { duration: 5, repeat: Infinity, ease: 'easeInOut' } }}
            >
              <p className="text-xs text-base-content/50">Lowest on hand</p>
              <p className="flex items-baseline gap-1">
                <span className="num text-2xl font-bold text-error">0</span>
                <span className="text-sm text-base-content/60">never below</span>
              </p>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* Facts strip */}
      <section className="border-y border-base-300/60 bg-base-100/60 backdrop-blur">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-8 text-center md:grid-cols-4 lg:px-8">
          {[
            ['4', 'movement types'],
            ['0', 'negative balances, ever'],
            ['Live', 'totals summed from the ledger'],
            ['2', 'roles, enforced on the server'],
          ].map(([n, label], i) => (
            <Reveal key={label} delay={i * 0.08} y={12}>
              <p className="bg-gradient-to-br from-primary to-secondary bg-clip-text text-3xl font-extrabold text-transparent">{n}</p>
              <p className="text-sm text-base-content/60">{label}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 lg:px-8">
        <Reveal className="mx-auto mb-12 max-w-2xl text-center">
          <p className="text-sm font-semibold tracking-wide text-primary uppercase">Features</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Stock you can trust, by design</h2>
          <p className="mt-3 text-base-content/60">The rules live in the system, not in a spreadsheet someone forgot to update.</p>
        </Reveal>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={(i % 3) * 0.08}>
              <motion.div
                whileHover={{ y: -6 }}
                transition={{ type: 'spring', stiffness: 300, damping: 22 }}
                className="group card h-full border border-base-300 bg-base-100 shadow-sm transition-shadow hover:border-primary/30 hover:shadow-xl hover:shadow-primary/10"
              >
                <div className="card-body gap-3">
                  <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-primary/15 to-secondary/15 text-primary transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6">
                    <Icon className="size-6" />
                  </span>
                  <h3 className="text-lg font-semibold">{title}</h3>
                  <p className="text-sm leading-relaxed text-base-content/65">{text}</p>
                </div>
              </motion.div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20 bg-base-100/60 py-20 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 lg:px-8">
          <Reveal className="mx-auto mb-14 max-w-2xl text-center">
            <p className="text-sm font-semibold tracking-wide text-primary uppercase">How it works</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Three steps, one source of truth</h2>
          </Reveal>
          <div className="relative grid gap-10 md:grid-cols-3">
            <motion.div
              className="absolute top-8 right-[16%] left-[16%] hidden h-0.5 origin-left bg-gradient-to-r from-primary via-secondary to-accent md:block"
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 1.2, ease }}
            />
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <Reveal key={title} delay={0.2 + i * 0.2} className="relative text-center">
                <span className="relative mx-auto grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-primary to-secondary text-primary-content shadow-xl shadow-primary/30">
                  <Icon className="size-7" />
                  <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-base-100 text-xs font-bold text-primary shadow">
                    {i + 1}
                  </span>
                </span>
                <h3 className="mt-5 text-xl font-semibold">{title}</h3>
                <p className="mx-auto mt-2 max-w-xs text-sm text-base-content/65">{text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 lg:px-8">
        <Reveal className="mx-auto mb-12 max-w-2xl text-center">
          <p className="text-sm font-semibold tracking-wide text-primary uppercase">Roles</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">The right access for each person</h2>
        </Reveal>
        <div className="grid gap-6 md:grid-cols-2">
          {ROLES.map(({ icon: Icon, name, tone, points }, i) => (
            <Reveal key={name} delay={i * 0.12}>
              <div className="card h-full overflow-hidden border border-base-300 bg-base-100 shadow-sm">
                <div className={`flex items-center gap-3 bg-gradient-to-r ${tone} px-6 py-5 text-primary-content`}>
                  <Icon className="size-6" />
                  <h3 className="text-xl font-bold">{name}</h3>
                </div>
                <ul className="card-body gap-3">
                  {points.map((p) => (
                    <li key={p} className="flex items-start gap-3 text-sm">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-success/15 text-success">
                        <Check className="size-3.5" />
                      </span>
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Call to action */}
      <section className="mx-auto max-w-6xl px-4 pb-20 lg:px-8">
        <Reveal>
          <div className="animate-gradient relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-primary via-secondary to-primary bg-[length:200%_200%] px-8 py-14 text-center text-primary-content shadow-2xl shadow-primary/30">
            <motion.div
              className="pointer-events-none absolute -top-20 -left-20 size-72 rounded-full bg-white/15 blur-3xl"
              animate={{ x: [0, 60, 0], y: [0, 30, 0] }}
              transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
            />
            <h2 className="relative text-3xl font-bold sm:text-4xl">Ready to take stock?</h2>
            <p className="relative mx-auto mt-3 max-w-xl text-primary-content/85">
              Create an account in seconds, or sign in with a demo account to explore.
            </p>
            <div className="relative mt-8 flex flex-wrap justify-center gap-3">
              {user ? (
                <Link to="/dashboard" className="btn btn-lg border-0 bg-white text-primary hover:bg-white/90">
                  Open dashboard
                  <ArrowRight className="size-5" />
                </Link>
              ) : (
                <>
                  <Link to="/signup" className="btn btn-lg border-0 bg-white text-primary shadow-lg hover:bg-white/90">
                    <UserPlus className="size-5" />
                    Create account
                  </Link>
                  <Link to="/login" className="btn btn-lg btn-ghost border-white/40 text-primary-content hover:bg-white/10">
                    Sign in
                  </Link>
                </>
              )}
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-base-300/60 bg-base-100/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-base-content/50 lg:px-8">
          <span className="flex items-center gap-2">
            <Boxes className="size-4" />
            Stock Control
          </span>
          <span>Inventory &amp; stock control · React, Express, Postgres</span>
        </div>
      </footer>
    </div>
  )
}
