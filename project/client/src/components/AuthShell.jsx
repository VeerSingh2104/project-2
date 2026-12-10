import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import StockCard from './StockCard'
import ThemeToggle from './ThemeToggle'

// Shared frame for the sign-in and sign-up pages: on large screens, a page
// of the ledger on the concrete; the form on a plain panel beside it.
export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden border-r border-base-300 bg-base-200 p-12 lg:flex lg:flex-col lg:justify-between">
        <Link to="/" className="font-display w-fit text-2xl" translate="no">
          Stock Control
        </Link>
        <div className="max-w-lg space-y-8">
          <p className="font-display text-5xl text-pretty">Every box in, out and between your sites, on one ledger.</p>
          <StockCard />
        </div>
        <p className="text-sm text-base-content/60">For warehouses, shops and project sites.</p>
      </div>

      <div className="relative flex flex-col items-center justify-center bg-base-100 px-4 py-16">
        <Link to="/" className="btn btn-ghost btn-sm absolute top-4 left-4 gap-1 text-base-content/70">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Home
        </Link>
        <ThemeToggle className="absolute top-4 right-4" />
        <div className="w-full max-w-sm">
          <Link to="/" className="font-display mb-10 block w-fit text-2xl lg:hidden" translate="no">
            Stock Control
          </Link>
          <h1 className="font-display text-4xl">{title}</h1>
          <p className="mt-1.5 mb-7 text-base-content/65">{subtitle}</p>
          {children}
          {footer && <div className="mt-8 border-t border-base-300 pt-5 text-sm text-base-content/70">{footer}</div>}
        </div>
      </div>
    </div>
  )
}
