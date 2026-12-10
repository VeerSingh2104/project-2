// The mark: a bin label with a yellow caution strip, as on the favicon.
export default function Logo({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`} translate="no">
      <svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="6" fill="#2c3238" />
        <rect x="6" y="8" width="20" height="4" fill="#f5c400" />
        <rect x="6" y="15" width="20" height="3" fill="#e9ebec" />
        <rect x="6" y="21" width="13" height="3" fill="#e9ebec" />
      </svg>
      <span className="font-display text-[1.375rem] leading-none">Stock Control</span>
    </span>
  )
}
