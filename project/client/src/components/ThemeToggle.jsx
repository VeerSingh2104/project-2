import { Monitor, Moon, Sun } from 'lucide-react'
import { nextPreference, setThemePreference, useTheme } from '../theme'

const ICONS = { system: Monitor, light: Sun, dark: Moon }
const LABELS = { system: 'Theme: match system', light: 'Theme: light', dark: 'Theme: dark' }

// One button cycling system → light → dark. The icon shows the current
// choice; the label says it and what a click does.
export default function ThemeToggle({ className = '' }) {
  const { preference } = useTheme()
  const Icon = ICONS[preference]
  const next = nextPreference(preference)
  const label = `${LABELS[preference]}. Switch to ${next === 'system' ? 'match system' : next}.`
  return (
    <button
      type="button"
      onClick={() => setThemePreference(next)}
      className={`btn btn-ghost btn-sm btn-square ${className}`}
      aria-label={label}
      title={label}
    >
      <Icon className="size-4.5" aria-hidden="true" />
    </button>
  )
}
