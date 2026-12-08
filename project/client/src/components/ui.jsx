// Shared UI primitives built on DaisyUI component classes and lucide icons,
// so every page shares one look and the theme lives in index.css.
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useAutoAnimate } from '@formkit/auto-animate/react'
import { ChevronLeft, ChevronRight, CircleAlert, Inbox, X } from 'lucide-react'
import { ease } from './motionPresets'

const buttonStyles = {
  primary: 'btn-primary',
  secondary: 'btn-outline border-base-300 bg-base-100 hover:bg-base-200 hover:border-base-300',
  ghost: 'btn-ghost',
  danger: 'btn-outline btn-error',
}

export function Button({ variant = 'primary', size = 'sm', icon: Icon, loading, className = '', children, disabled, ...props }) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      className={`btn btn-${size} ${buttonStyles[variant]} ${className}`}
    >
      {loading ? <span className="loading loading-spinner loading-xs" /> : Icon && <Icon className="size-4" />}
      {children}
    </button>
  )
}

export function Field({ label, error, hint, children }) {
  return (
    <label className="fieldset w-full py-0">
      <span className="fieldset-legend pb-1 pt-0 text-sm font-medium">{label}</span>
      {children}
      {error ? <span className="label text-error">{error}</span> : hint && <span className="label">{hint}</span>}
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
          initial={{ opacity: 0, height: 0, x: 0 }}
          // A small shake draws the eye to a new error.
          animate={{ opacity: 1, height: 'auto', x: [0, -6, 6, -4, 4, 0] }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.35, ease }}
        >
          <CircleAlert className="size-5" />
          <span>{error.message || String(error)}</span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-base-content/60">{subtitle}</p>}
      </div>
      <div className="flex gap-2">{children}</div>
    </div>
  )
}

export function Card({ title, icon: Icon, actions, className = '', children }) {
  return (
    <motion.section
      layout="position"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease }}
      className={`card border border-base-300 bg-base-100 shadow-sm transition-shadow hover:shadow-md ${className}`}
    >
      <div className="card-body gap-4 p-5">
        {(title || actions) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {title && (
              <h2 className="card-title text-base">
                {Icon && <Icon className="size-5 text-primary" />}
                {title}
              </h2>
            )}
            {actions}
          </div>
        )}
        {children}
      </div>
    </motion.section>
  )
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Rendered on <body> through a portal: an ancestor with a CSS transform or
  // filter (like the page transition wrapper) would otherwise trap
  // position:fixed and clip the dialog to that ancestor.
  // Callers render it inside <AnimatePresence> so the exit animation plays.
  return createPortal(
    <div className="modal modal-open modal-bottom bg-transparent sm:modal-middle" role="dialog" aria-label={title}>
      <motion.div
        className="modal-backdrop bg-neutral/40 backdrop-blur-sm"
        onMouseDown={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
      />
      <motion.div
        // transition-none: DaisyUI's own CSS transition would fight Motion's frames.
        className="modal-box relative z-10 max-w-lg transition-none"
        initial={{ opacity: 0, scale: 0.92, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <motion.button
            onClick={onClose}
            aria-label="Close"
            className="btn btn-circle btn-ghost btn-sm"
            whileHover={{ rotate: 90 }}
            transition={{ duration: 0.2 }}
          >
            <X className="size-4" />
          </motion.button>
        </div>
        {children}
      </motion.div>
    </div>,
    document.body
  )
}

const badgeTones = {
  slate: 'badge-neutral',
  amber: 'badge-warning',
  red: 'badge-error',
  green: 'badge-success',
  blue: 'badge-info',
  primary: 'badge-primary',
}

export function Badge({ children, tone = 'slate', icon: Icon }) {
  return (
    <span className={`badge badge-soft badge-sm font-medium ${badgeTones[tone]}`}>
      {Icon && <Icon className="size-3" />}
      {children}
    </span>
  )
}

export function Table({ head, children, empty }) {
  // AutoAnimate slides rows into their new places when the list is sorted,
  // filtered or a row is added/removed.
  const [bodyRef] = useAutoAnimate({ duration: 250 })
  return (
    <div className="overflow-x-auto rounded-box border border-base-300 bg-base-100 shadow-sm">
      <table className="table">
        <thead className="bg-base-200/60 text-xs uppercase tracking-wide text-base-content/60">
          <tr>
            {head.map((h, i) => (
              <th key={`${h}-${i}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody ref={bodyRef}>{children}</tbody>
      </table>
      {empty && (
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease }}
          className="flex flex-col items-center gap-2 px-4 py-10 text-sm text-base-content/50"
        >
          <motion.span animate={{ y: [0, -4, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}>
            <Inbox className="size-8" />
          </motion.span>
          {empty}
        </motion.div>
      )}
    </div>
  )
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-base-content/60">
      <span className="loading loading-spinner loading-sm text-primary" />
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
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-base-content/60">
      <span>
        {total === 0 ? 'No matches' : `Showing ${first}–${last} of ${total} ${noun}${total === 1 ? '' : 's'}`}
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
        <span className="join-item btn btn-sm pointer-events-none border-base-300 bg-base-100 font-normal">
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
