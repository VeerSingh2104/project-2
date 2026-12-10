import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpFromLine,
  BellRing,
  Check,
  Copy,
  History,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Sigma,
  TriangleAlert,
  UserCog,
  UserRound,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import Logo from '../components/Logo'
import StockCard, { LEDGER_DONE } from '../components/StockCard'
import ThemeToggle from '../components/ThemeToggle'
import { AnimatedNumber, Reveal, Stagger, StaggerItem } from '../components/motion'
import { ease } from '../components/motionPresets'
import { BinLabel } from '../components/ui'

const DEMO_ACCOUNTS = [
  { role: 'Manager', email: 'manager@demo.com', password: 'Manager123!' },
  { role: 'Staff', email: 'staff@demo.com', password: 'Staff123!' },
]

// The four things that can happen to stock, each with a worked example from
// the demo data. Same colours as inside the app: blue in, orange out.
const MOVEMENTS = [
  {
    icon: ArrowDownToLine,
    name: 'Receipt',
    ink: 'text-in-ink',
    chip: 'bg-[var(--viz-1)]/12 text-in-ink',
    text: 'A delivery arrives.',
    item: 'CPVC pipe 20 mm',
    from: 'WH-GN',
    change: '+60',
  },
  {
    icon: ArrowUpFromLine,
    name: 'Issue',
    ink: 'text-out-ink',
    chip: 'bg-[var(--viz-2)]/12 text-out-ink',
    text: 'Stock leaves for a job or a customer.',
    item: 'Wall putty 5 kg',
    from: 'SITE-150',
    change: '−24',
  },
  {
    icon: ArrowRightLeft,
    name: 'Transfer',
    ink: 'text-base-content',
    chip: 'bg-base-200 text-base-content',
    text: 'One record, two effects: out of one place and into the other, together.',
    item: 'Claw hammer 500 g',
    from: 'WH-N63',
    to: 'SHOP-S18',
    change: '6 moved',
  },
  {
    icon: SlidersHorizontal,
    name: 'Adjustment',
    ink: 'text-base-content',
    chip: 'bg-base-200 text-base-content',
    text: 'A recount or a breakage. Managers only, and a reason is required.',
    item: 'Angle grinder 100 mm',
    from: 'WH-GN',
    change: '−1',
  },
]

const RULES = [
  {
    icon: ShieldCheck,
    title: 'Stock never goes below zero',
    text: 'Every issue and transfer is checked inside a transaction, even when two people record at the same moment.',
  },
  {
    icon: Lock,
    title: 'Nobody can rewrite history',
    text: 'Movements can be added, never edited or deleted. Each one says who, when and why.',
  },
  {
    icon: Sigma,
    title: 'On hand is counted, not typed',
    text: 'There is no stock figure to overwrite. Every total is the sum of the ledger.',
  },
  {
    icon: BellRing,
    title: 'Low stock is flagged as it happens',
    text: 'When an item falls to its reorder level, it lands on the alerts list for everyone, live.',
  },
]

const ROLES = [
  {
    icon: UserCog,
    name: 'Managers',
    points: [
      'Run the catalogue: items, categories and locations',
      'Record any movement, including adjustments',
      'Decide which locations each person works at',
      'Archive items without losing their history',
    ],
  },
  {
    icon: UserRound,
    name: 'Staff',
    points: [
      'See every item and where its stock is',
      'Record receipts, issues and transfers',
      'Only at the locations they are assigned to',
      'Can sign up themselves; a manager assigns locations',
    ],
  },
]

const FACTS = [
  { value: 4, label: 'kinds of movement, one ledger' },
  { value: 0, label: 'negative balances, ever' },
  { value: 2, label: 'roles, checked by the server' },
  { value: 100, suffix: '%', label: 'of changes traceable to a person' },
]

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
    <div className="max-w-md rounded-box border border-base-300 bg-base-100/80 p-4 shadow-panel backdrop-blur">
      <p className="mb-3 text-sm text-base-content/70">Look around with a demo account:</p>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
        {DEMO_ACCOUNTS.map((a) => (
          <div key={a.email} className="contents">
            <dt className="font-semibold">{a.role}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {[a.email, a.password].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => copy(v)}
                  className="inline-flex items-center gap-1.5 rounded-field border border-base-300 bg-base-100 px-2 py-1 font-code text-sm transition-[border-color,transform] hover:border-base-content/40 active:scale-95"
                  aria-label={`Copy ${v}`}
                  translate="no"
                >
                  {v}
                  {copied === v ? (
                    <Check className="size-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="size-3.5 opacity-50" aria-hidden="true" />
                  )}
                </button>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="sr-only" aria-live="polite">
        {copied ? `Copied ${copied}` : ''}
      </p>
    </div>
  )
}

// Two notifications that pop up beside the ledger once it has been written,
// the way the real app tells you about changes made elsewhere.
function FloatingNotes() {
  const pop = (delay) => ({
    initial: { opacity: 0, y: 12, scale: 0.96 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 260, damping: 22, delay },
  })
  return (
    <>
      <motion.div
        {...pop(LEDGER_DONE + 0.5)}
        className="absolute top-full -left-6 mt-4 hidden w-72 rounded-box border border-base-300 bg-base-100 p-3.5 shadow-lift sm:block"
      >
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-7 place-items-center rounded-md bg-warning text-warning-content">
            <TriangleAlert className="size-4" aria-hidden="true" />
          </span>
          Low stock
        </p>
        <p className="mt-1.5 text-sm text-base-content/70">
          Wood screws 8 x 25 mm is at its reorder level. <span className="font-medium text-base-content">17 box left.</span>
        </p>
      </motion.div>
      <motion.div
        {...pop(LEDGER_DONE + 1.1)}
        className="absolute -top-6 -right-4 hidden items-center gap-2 rounded-full border border-base-300 bg-base-100 py-1.5 pr-3.5 pl-2 text-sm shadow-lift sm:flex"
      >
        <span className="relative grid size-2.5 place-items-center">
          <span className="pulse-ring absolute inset-0 rounded-full bg-success" />
          <span className="relative size-2.5 rounded-full bg-success" />
        </span>
        Meera recorded a count, just now
      </motion.div>
    </>
  )
}

function Section({ id, title, intro, children, className = '' }) {
  return (
    <section id={id} className={`scroll-mt-16 ${className}`}>
      <div className="mx-auto max-w-6xl px-4 py-20 lg:px-8 lg:py-24">
        <Reveal inView className="mb-10 max-w-2xl">
          <h2 className="font-display text-4xl text-balance sm:text-5xl">{title}</h2>
          {intro && <p className="mt-3 text-lg text-base-content/70">{intro}</p>}
        </Reveal>
        {children}
      </div>
    </section>
  )
}

export default function LandingPage() {
  const { user } = useAuth()
  const headline = ['Know what’s on the shelf', 'at every site.']

  return (
    <div className="min-h-screen bg-base-100">
      <a href="#main" className="btn btn-sm sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-base-300/70 bg-base-100/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-6 lg:px-8">
          <Link to="/" className="whitespace-nowrap">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 text-sm md:flex" aria-label="On this page">
            {[
              ['#movements', 'Movements'],
              ['#rules', 'Rules'],
              ['#roles', 'Roles'],
            ].map(([href, label]) => (
              <a key={href} href={href} className="btn btn-ghost btn-sm font-normal">
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeToggle />
            {user ? (
              <Link to="/dashboard" className="btn btn-primary btn-sm">
                Open dashboard
              </Link>
            ) : (
              <>
                {/* On a phone the hero's own Sign in button is right below. */}
                <Link to="/login" className="btn btn-ghost btn-sm hidden sm:inline-flex">
                  Sign in
                </Link>
                <Link to="/signup" className="btn btn-primary btn-sm">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero: the promise on the left; on the right, a page of the ledger
            that writes itself, then the alerts it sets off. One sequence. */}
        <section className="relative overflow-hidden bg-base-200">
          <div className="floor-grid pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 pt-16 pb-24 lg:grid-cols-[1.1fr_1fr] lg:px-8 lg:pt-24 lg:pb-32">
            <div className="space-y-7">
              <Reveal>
                <span className="inline-flex items-center gap-2 rounded-full border border-base-300 bg-base-100 py-1 pr-3 pl-1 text-sm shadow-panel">
                  <span className="hazard-tape h-5 w-8 rounded-full" aria-hidden="true" />
                  Stock control for warehouses, shops and sites
                </span>
              </Reveal>
              <h1 className="font-display text-5xl leading-[0.95] sm:text-6xl lg:text-7xl">
                {headline.map((line, i) => (
                  <span key={line} className="block overflow-hidden pb-1">
                    <motion.span
                      className="block"
                      initial={{ y: '105%' }}
                      animate={{ y: 0 }}
                      transition={{ duration: 0.8, ease, delay: 0.1 + i * 0.12 }}
                    >
                      {line}
                    </motion.span>
                  </span>
                ))}
              </h1>
              <Reveal delay={0.35}>
                <p className="max-w-xl text-lg text-base-content/75">
                  Record every box that comes in, goes out or moves between your locations. Totals add themselves up,
                  and low stock is flagged the moment it happens.
                </p>
              </Reveal>
              <Reveal delay={0.45} className="flex flex-wrap gap-2">
                {user ? (
                  <Link to="/dashboard" className="group btn btn-primary btn-lg">
                    Open dashboard
                    <ArrowRight className="size-5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                ) : (
                  <>
                    <Link to="/signup" className="group btn btn-primary btn-lg">
                      Create account
                      <ArrowRight className="size-5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </Link>
                    <Link to="/login" className="btn btn-lg border-base-300 bg-base-100">
                      Sign in
                    </Link>
                  </>
                )}
              </Reveal>
              {!user && (
                <Reveal delay={0.55}>
                  <DemoAccounts />
                </Reveal>
              )}
            </div>
            <motion.div
              className="relative"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease, delay: 0.2 }}
            >
              <StockCard animated delay={0.4} />
              <FloatingNotes />
            </motion.div>
          </div>
        </section>

        {/* Facts band */}
        <section className="border-y border-base-300 bg-base-100">
          <Stagger inView className="mx-auto grid max-w-6xl grid-cols-2 gap-y-8 px-4 py-10 md:grid-cols-4 lg:px-8">
            {FACTS.map((f) => (
              <StaggerItem key={f.label} className="border-l-2 border-warning pl-4">
                <p className="font-display text-5xl">
                  <AnimatedNumber value={f.value} countUp className="num" />
                  {f.suffix}
                </p>
                <p className="mt-1 text-sm text-base-content/65">{f.label}</p>
              </StaggerItem>
            ))}
          </Stagger>
        </section>

        <Section
          id="movements"
          title="Four ways stock moves"
          intro="Everything that happens to stock is one of these. Each is one line in the ledger, recorded by a named person."
        >
          <Stagger inView as="ul" className="grid gap-4 sm:grid-cols-2">
            {MOVEMENTS.map(({ icon: Icon, name, ink, chip, text, item, from, to, change }) => (
              <StaggerItem
                as="li"
                key={name}
                className="group flex flex-col rounded-box border border-base-300 bg-base-100 p-5 shadow-panel transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-1 hover:border-base-content/20 hover:shadow-lift"
              >
                <div className="flex items-start justify-between gap-4">
                  <span className={`grid size-11 place-items-center rounded-lg ${chip}`}>
                    <Icon className="size-5 transition-transform duration-300 group-hover:scale-110" aria-hidden="true" />
                  </span>
                  <span className={`num font-display text-4xl ${ink}`}>{change}</span>
                </div>
                <h3 className={`mt-4 font-display text-2xl ${ink}`}>{name}</h3>
                <p className="mt-1 text-base-content/75">{text}</p>
                <p className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-base-300 pt-3 text-sm text-base-content/65">
                  <span className="mr-1">{item}</span>
                  <BinLabel code={from} />
                  {to && (
                    <>
                      <ArrowRight className="size-3.5" aria-label="to" />
                      <BinLabel code={to} />
                    </>
                  )}
                </p>
              </StaggerItem>
            ))}
          </Stagger>
        </Section>

        <Section
          id="rules"
          className="bg-base-200"
          title="Rules the system keeps"
          intro="Not policies someone has to remember. The database refuses anything that breaks them."
        >
          <Stagger inView as="dl" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {RULES.map(({ icon: Icon, title, text }) => (
              <StaggerItem key={title} className="rounded-box border border-base-300 bg-base-100 p-5 shadow-panel">
                <span className="grid size-10 place-items-center rounded-lg bg-rack text-warning">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <dt className="mt-4 text-lg leading-snug font-semibold">{title}</dt>
                <dd className="mt-1.5 text-sm text-base-content/70">{text}</dd>
              </StaggerItem>
            ))}
          </Stagger>
        </Section>

        <Section id="roles" title="Two roles" intro="The screens only show what a person can do, and the server checks it again.">
          <Stagger inView className="grid gap-4 md:grid-cols-2">
            {ROLES.map(({ icon: Icon, name, points }) => (
              <StaggerItem key={name} className="rounded-box border border-base-300 bg-base-100 p-6 shadow-panel">
                <h3 className="flex items-center gap-3 font-display text-3xl">
                  <span className="grid size-10 place-items-center rounded-lg bg-base-200">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  {name}
                </h3>
                <ul className="mt-5 space-y-3">
                  {points.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 text-base-content/80">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-success/15 text-success">
                        <Check className="size-3.5" aria-hidden="true" />
                      </span>
                      {p}
                    </li>
                  ))}
                </ul>
              </StaggerItem>
            ))}
          </Stagger>
        </Section>

        <section className="relative overflow-hidden bg-rack text-white">
          <div className="hazard-tape h-2" aria-hidden="true" />
          <Reveal inView className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-8 px-4 py-16 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-4xl text-balance sm:text-5xl">Start with one location. Add the rest when you&rsquo;re ready.</h2>
              <p className="mt-3 flex items-center gap-2 text-rack-ink/80">
                <History className="size-4" aria-hidden="true" />
                Every movement from day one stays on the record.
              </p>
            </div>
            <Link
              to={user ? '/dashboard' : '/signup'}
              className="group btn btn-lg border-0 bg-warning text-warning-content hover:bg-warning/90"
            >
              {user ? 'Open dashboard' : 'Create account'}
              <ArrowRight className="size-5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </Reveal>
        </section>
      </main>

      <footer className="bg-rack text-rack-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-rack-line px-4 py-6 text-sm lg:px-8">
          <span className="text-white">
            <Logo />
          </span>
          <span className="text-rack-ink/70">Built with React, Express and Postgres.</span>
        </div>
      </footer>
    </div>
  )
}
