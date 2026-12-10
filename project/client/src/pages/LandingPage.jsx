import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownToLine, ArrowRight, ArrowRightLeft, ArrowUpFromLine, Check, Copy, SlidersHorizontal } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import StockCard from '../components/StockCard'
import ThemeToggle from '../components/ThemeToggle'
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
    text: 'A delivery arrives.',
    item: 'CPVC pipe 20 mm',
    from: 'WH-GN',
    change: '+60',
  },
  {
    icon: ArrowUpFromLine,
    name: 'Issue',
    ink: 'text-out-ink',
    text: 'Stock leaves for a job or a customer.',
    item: 'Wall putty 5 kg',
    from: 'SITE-150',
    change: '−24',
  },
  {
    icon: ArrowRightLeft,
    name: 'Transfer',
    ink: 'text-base-content',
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
    text: 'A recount or a breakage. Managers only, and a reason is required.',
    item: 'Angle grinder 100 mm',
    from: 'WH-GN',
    change: '−1',
  },
]

const RULES = [
  ['Stock never goes below zero', 'Every issue and transfer is checked inside a transaction, even when two people record at the same moment.'],
  ['Nobody can rewrite history', 'Movements can be added, never edited or deleted. Each one says who, when and why.'],
  ['On hand is counted, not typed', 'There is no stock figure to overwrite. Every total is the sum of the ledger.'],
  ['Low stock is flagged as it happens', 'When an item falls to its reorder level, it lands on the alerts list for everyone, live.'],
]

const ROLES = [
  {
    name: 'Managers',
    points: [
      'Run the catalogue: items, categories and locations',
      'Record any movement, including adjustments',
      'Decide which locations each person works at',
      'Archive items without losing their history',
    ],
  },
  {
    name: 'Staff',
    points: [
      'See every item and where its stock is',
      'Record receipts, issues and transfers',
      'Only at the locations they are assigned to',
      'Can sign up themselves; a manager assigns locations',
    ],
  },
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
    <div className="max-w-md border-t border-base-300 pt-5">
      <p className="mb-3 text-sm text-base-content/70">Or look around with a demo account:</p>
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
                  className="inline-flex items-center gap-1.5 rounded-field border border-base-300 bg-base-100 px-2 py-1 font-code text-sm transition-colors hover:border-base-content/40"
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

function Section({ id, title, intro, children }) {
  return (
    <section id={id} className="scroll-mt-16 border-t border-base-300">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 lg:grid-cols-[18rem_1fr] lg:px-8 lg:py-20">
        <div>
          <h2 className="font-display text-3xl text-balance sm:text-4xl">{title}</h2>
          {intro && <p className="mt-3 max-w-prose text-base-content/70">{intro}</p>}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  )
}

export default function LandingPage() {
  const { user } = useAuth()

  return (
    <div className="min-h-screen bg-base-100">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 btn btn-sm">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-base-300 bg-base-100">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 lg:px-8">
          <Link to="/" className="font-display text-2xl leading-none whitespace-nowrap" translate="no">
            Stock Control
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
              <Link to="/dashboard" className="btn btn-primary btn-sm shadow-none">
                Open dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Sign in
                </Link>
                <Link to="/signup" className="btn btn-primary btn-sm shadow-none">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero: the promise on the left, a page of the ledger as proof on the right. */}
        <section className="bg-base-200">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 lg:grid-cols-[1.15fr_1fr] lg:px-8 lg:py-24">
            <div className="space-y-7">
              <h1 className="font-display text-5xl leading-[0.95] text-balance sm:text-6xl lg:text-7xl">
                Know what&rsquo;s on the shelf at every site.
              </h1>
              <p className="max-w-xl text-lg text-base-content/75">
                Record every box that comes in, goes out or moves between your warehouses, shops and project sites.
                Totals add themselves up, and low stock is flagged the moment it happens.
              </p>
              <div className="flex flex-wrap gap-2">
                {user ? (
                  <Link to="/dashboard" className="btn btn-primary btn-lg shadow-none">
                    Open dashboard
                  </Link>
                ) : (
                  <>
                    <Link to="/signup" className="btn btn-primary btn-lg shadow-none">
                      Create account
                    </Link>
                    <Link to="/login" className="btn btn-lg border-base-300 bg-base-100 shadow-none">
                      Sign in
                    </Link>
                  </>
                )}
              </div>
              {!user && <DemoAccounts />}
            </div>
            <StockCard />
          </div>
        </section>

        <Section
          id="movements"
          title="Four ways stock moves"
          intro="Everything that happens to stock is one of these. Each is one line in the ledger, recorded by a named person."
        >
          <ul className="divide-y divide-base-300 border-y border-base-300">
            {MOVEMENTS.map(({ icon: Icon, name, ink, text, item, from, to, change }) => (
              <li key={name} className="grid gap-x-6 gap-y-2 py-5 sm:grid-cols-[10rem_1fr_auto] sm:items-baseline">
                <p className={`flex items-center gap-2 font-display text-2xl ${ink}`}>
                  <Icon className="size-5 shrink-0 self-center" aria-hidden="true" />
                  {name}
                </p>
                <div>
                  <p className="text-base-content/80">{text}</p>
                  <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-base-content/65">
                    <span className="mr-1">{item}</span>
                    <BinLabel code={from} />
                    {to && (
                      <>
                        <ArrowRight className="size-3.5" aria-label="to" />
                        <BinLabel code={to} />
                      </>
                    )}
                  </p>
                </div>
                <p className={`num font-display text-3xl sm:text-right ${ink}`}>{change}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="rules" title="Rules the system keeps" intro="Not policies someone has to remember. The database refuses anything that breaks them.">
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {RULES.map(([title, text]) => (
              <div key={title} className="border-t-2 border-base-content pt-4">
                <dt className="text-lg font-semibold">{title}</dt>
                <dd className="mt-1.5 max-w-prose text-base-content/70">{text}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="roles" title="Two roles" intro="The screens only show what a person can do, and the server checks it again.">
          <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {ROLES.map(({ name, points }) => (
              <div key={name}>
                <h3 className="font-display text-2xl">{name}</h3>
                <ul className="mt-3 space-y-2.5">
                  {points.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 text-base-content/80">
                      <Check className="mt-1 size-4 shrink-0" aria-hidden="true" />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>

        <section className="bg-primary text-primary-content">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 py-14 lg:px-8">
            <h2 className="font-display text-4xl text-balance">Start with one location. Add the rest when you&rsquo;re ready.</h2>
            {user ? (
              <Link to="/dashboard" className="btn btn-lg border-0 bg-primary-content text-primary shadow-none hover:opacity-90">
                Open dashboard
              </Link>
            ) : (
              <Link to="/signup" className="btn btn-lg border-0 bg-primary-content text-primary shadow-none hover:opacity-90">
                Create account
              </Link>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-base-300">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-base-content/65 lg:px-8">
          <span className="font-display text-lg text-base-content" translate="no">
            Stock Control
          </span>
          <span>Built with React, Express and Postgres.</span>
        </div>
      </footer>
    </div>
  )
}
