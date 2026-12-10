// Shared UI primitives built on DaisyUI component classes and lucide icons,
// so every page shares one look and the theme lives in index.css.
// Motion follows the vocabulary in motion.jsx: short, eased out, small moves.
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useAutoAnimate } from '@formkit/auto-animate/react'
import { ChevronLeft, ChevronRight, CircleAlert, Inbox, X } from 'lucide-react'
import { ease } from './motionPresets'

const buttonStyles = {
  primary: 'btn-primary',
  secondary: 'btn-outline border-base-300 bg-base-100 text-base-content hover:border-base-content/40 hover:bg-base-100',
  ghost: 'btn-ghost',
  danger: 'btn-outline btn-error',
}

export function Button({ variant = 'primary', size = 'sm', icon: Icon, loading, className = '', children, disabled, ...props }) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      className={`btn btn-${size} font-semibold shadow-none ${buttonStyles[variant]} ${className}`}
    >
      {loading ? <span className="loading loading-spinner loading-xs" /> : Icon && <Icon className="size-4" aria-hidden="true" />}
      {children}
    </button>
  )
}

export function Field({ label, error, hint, children }) {
  return (
    <label className="fieldset w-full py-0">
      <span className="fieldset-legend pt-0 pb-1 text-sm font-medium">{label}</span>
      {children}
      {error ? <span className="label text-error">{error}</span> : hint && <span className="label text-base-content/60">{hint}</span>}
    </label>
  )
}

export function Input({ className = '', ...props }) {
  return <input {...props} className={`input w-full ${className}`} />
}

export function TextArea({ className = '', ...props }) {
  return <textarea rows={3} {...props} className={`textarea w-full ${className}`} />
}

export function Select({ children, className = '', ...props }) {
  return (
    <select {...props} className={`select w-full ${className}`}>
      {children}
    </select>
  )
}

export function ErrorBanner({ error }) {
  return (
    <AnimatePresence initial={false}>
      {error && (
        <motion.div
          role="alert"
          className="alert alert-error alert-soft overflow-hidden text-sm"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease }}
        >
          <CircleAlert className="size-5" aria-hidden="true" />
          <span>{error.message || String(error)}</span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-3xl sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-prose text-pretty text-base-content/65">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

// A flat panel on the concrete. `icon` is accepted for older callers but not
// drawn: section titles carry the meaning on their own.
// eslint-disable-next-line no-unused-vars
export function Card({ title, icon, subtitle, actions, className = '', children }) {
  return (
    <section className={`rounded-box border border-base-300 bg-base-100 shadow-panel ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="font-display text-xl">{title}</h2>}
            {subtitle && <p className="text-sm text-base-content/60">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className="flex flex-col gap-4 p-5">{children}</div>
    </section>
  )
}

// A location code as it would be printed on a rack: a small graphite label.
export function BinLabel({ code, className = '' }) {
  return (
    <span
      translate="no"
      className={`font-code inline-flex shrink-0 items-center rounded-[3px] bg-primary px-1.5 py-[3px] text-xs leading-none text-primary-content ${className}`}
    >
      {code}
    </span>
  )
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Rendered on <body> through a portal: an ancestor with a CSS transform or
  // filter would otherwise trap position:fixed and clip the dialog.
  // Callers render it inside <AnimatePresence> so the exit animation plays.
  return createPortal(
    <div className="modal modal-open modal-bottom bg-transparent sm:modal-middle" role="dialog" aria-modal="true" aria-label={title}>
      <motion.div
        className="modal-backdrop bg-neutral/50"
        onMouseDown={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
      />
      <motion.div
        // transition-none: DaisyUI's own CSS transition would fight Motion's frames.
        className="modal-box relative z-10 max-w-lg overscroll-contain border border-base-300 shadow-xl transition-none"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 8 }}
        transition={{ duration: 0.18, ease }}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="btn btn-square btn-ghost btn-sm">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </motion.div>
    </div>,
    document.body
  )
}

// Soft tints, except caution: low stock is a solid safety-yellow tag with
// graphite text, like the floor markings it borrows from. A soft yellow
// tint would be unreadable on white.
const badgeTones = {
  // Not DaisyUI's neutral: in the dark theme it is almost the panel colour.
  slate: 'border-base-300 bg-base-200 text-base-content/80',
  amber: 'badge-warning',
  red: 'badge-soft badge-error',
  green: 'badge-soft badge-success',
  blue: 'badge-soft badge-info',
  primary: 'badge-primary',
}

export function Badge({ children, tone = 'slate', icon: Icon }) {
  return (
    <span className={`badge badge-sm gap-1 font-medium ${badgeTones[tone]}`}>
      {Icon && <Icon className="size-3" aria-hidden="true" />}
      {children}
    </span>
  )
}

export function Table({ head, children, empty, loading = false }) {
  // Rows slide into their new places when the person sorts, filters, or a
  // row is added or removed: motion that shows what their action changed.
  const [bodyRef] = useAutoAnimate({ duration: 200 })
  return (
    <div className="overflow-x-auto rounded-box border border-base-300 bg-base-100 shadow-panel">
      <table className="table">
        <thead className="border-b border-base-300 bg-base-200/50 text-[0.8125rem] font-medium text-base-content/65">
          <tr>
            {head.map((h, i) => (
              <th key={`${h}-${i}`} className="font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={bodyRef}>{children}</tbody>
      </table>
      {loading && (
        <div className="px-4 py-3">
          <Skeleton rows={6} />
        </div>
      )}
      {empty && (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-base-content/60">
          <Inbox className="size-7 text-base-content/40" aria-hidden="true" />
          {empty}
        </div>
      )}
    </div>
  )
}

// The shape of a list that is on its way: rows of placeholder bars with a
// travelling sheen, so the page doesn't jump when the data lands.
export function Skeleton({ rows = 4, label = 'Loading…', className = '' }) {
  return (
    <div className={`space-y-3 py-2 ${className}`} role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="skeleton-bar h-4 w-24" />
          <div className="skeleton-bar h-4 flex-1" style={{ maxWidth: `${70 - ((i * 13) % 30)}%` }} />
          <div className="skeleton-bar ml-auto h-4 w-12" />
        </div>
      ))}
    </div>
  )
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-base-content/60" role="status">
      <span className="loading loading-spinner loading-sm" aria-hidden="true" />
      {label}
    </div>
  )
}

// Page controls for any paged API response ({ total, page, pageSize, totalPages }).
export function Pagination({ data, onPage, noun = 'item' }) {
  const { total, page, pageSize, totalPages } = data
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total)
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-base-content/65">
      <span className="num">
        {total === 0 ? 'No matches' : `${first}–${last} of ${total} ${noun}${total === 1 ? '' : 's'}`}
      </span>
      <div className="join">
        <Button
          variant="secondary"
          className="join-item"
          icon={ChevronLeft}
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        />
        <span className="join-item btn btn-sm num pointer-events-none border-base-300 bg-base-100 font-normal">
          Page {Math.min(page, totalPages)} of {totalPages}
        </span>
        <Button
          variant="secondary"
          className="join-item"
          icon={ChevronRight}
          aria-label="Next page"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
        />
      </div>
    </div>
  )
}
