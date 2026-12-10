import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import StockCard from './StockCard'
import ThemeToggle from './ThemeToggle'
import Logo from './Logo'
import { Reveal } from './motion'

// Shared frame for the sign-in and sign-up pages: on large screens, a page
// of the ledger on the concrete; the form on a plain panel beside it.
export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden border-r border-base-300 bg-base-200 p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="floor-grid pointer-events-none absolute inset-0" aria-hidden="true" />
        <Link to="/" className="relative w-fit">
          <Logo />
        </Link>
        <div className="relative max-w-lg space-y-8">
          <Reveal>
            <p className="font-display text-5xl text-pretty">Every box in, out and between your sites, on one ledger.</p>
          </Reveal>
          <StockCard animated delay={0.2} />
        </div>
        <p className="relative flex items-center gap-2 text-sm text-base-content/60">
          <span className="hazard-tape h-2 w-8 rounded-full" aria-hidden="true" />
          For warehouses, shops and project sites.
        </p>
      </div>

      <div className="relative flex flex-col items-center justify-center bg-base-100 px-4 py-16">
        <Link to="/" className="btn btn-ghost btn-sm absolute top-4 left-4 gap-1 text-base-content/70">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Home
        </Link>
        <ThemeToggle className="absolute top-4 right-4" />
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-10 block w-fit lg:hidden">
            <Logo />
          </Link>
          <Reveal>
            <h1 className="font-display text-4xl">{title}</h1>
            <p className="mt-1.5 mb-7 text-base-content/65">{subtitle}</p>
          </Reveal>
          <Reveal delay={0.1}>
            {children}
            {footer && <div className="mt-8 border-t border-base-300 pt-5 text-sm text-base-content/70">{footer}</div>}
          </Reveal>
        </div>
      </div>
    </div>
  )
}
