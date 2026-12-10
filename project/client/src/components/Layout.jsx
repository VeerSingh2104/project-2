import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useState } from 'react'
import { ChevronDown, FileSpreadsheet, KeyRound, LayoutDashboard, LogOut, MapPin, Menu, Package, Tags, TriangleAlert, Users } from 'lucide-react'
import ChangePasswordModal from './ChangePasswordModal'
import ConnectionStatus from './ConnectionStatus'
import NotificationBell from './NotificationBell'
import ThemeToggle from './ThemeToggle'
import Logo from './Logo'
import { AnimatePresence, motion } from 'motion/react'
import { ease } from './motionPresets'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/items', label: 'Items', icon: Package },
  { to: '/alerts', label: 'Low stock', icon: TriangleAlert, badge: 'alerts' },
  { to: '/locations', label: 'Locations', icon: MapPin },
  { to: '/data', label: 'Import and export', icon: FileSpreadsheet },
]
const MANAGER_NAV = [
  { to: '/categories', label: 'Categories', icon: Tags },
  { to: '/staff', label: 'Staff', icon: Users },
]

const DRAWER_ID = 'app-drawer'

function NavItem({ to, label, icon: Icon, count }) {
  return (
    <li>
      <NavLink
        to={to}
        onClick={() => {
          // Close the mobile drawer after navigating.
          const toggle = document.getElementById(DRAWER_ID)
          if (toggle) toggle.checked = false
        }}
        className={({ isActive }) =>
          `relative gap-3 rounded-[5px] py-2 font-medium transition-colors ${
            isActive ? 'text-white hover:bg-transparent' : 'text-rack-ink/80 hover:bg-white/5 hover:text-white'
          }`
        }
      >
        {({ isActive }) => (
          <>
            {/* One marker that slides from the old page's entry to the new one. */}
            {isActive && (
              <motion.span
                layoutId="nav-active"
                className="absolute inset-0 rounded-[5px] bg-white/10"
                transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                aria-hidden="true"
              >
                <span className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-warning" />
              </motion.span>
            )}
            <Icon className="relative size-[1.125rem]" aria-hidden="true" />
            <span className="relative">{label}</span>
        {/* Goal 10: the alert count, always visible in the navigation. Safety
            yellow, because that colour means "caution" everywhere in the app. */}
        {count > 0 && (
          <motion.span
            key={count}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 22 }}
            className="font-code num relative ml-auto rounded-[3px] bg-warning px-1.5 py-0.5 text-xs leading-none text-warning-content"
            aria-label={`${count} active low-stock alert${count === 1 ? '' : 's'}`}
          >
            {count > 99 ? '99+' : count}
          </motion.span>
        )}
          </>
        )}
      </NavLink>
    </li>
  )
}

export default function Layout() {
  const { user, logout, isManager } = useAuth()
  const { pathname } = useLocation()
  const [changingPassword, setChangingPassword] = useState(false)
  // Refetched by the sync bus whenever stock, items or reorder levels change.
  const alertCount = useApi('/alerts/count').data?.active ?? 0
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <div className="drawer min-h-screen lg:drawer-open">
      <input id={DRAWER_ID} type="checkbox" className="drawer-toggle" />

      <div className="drawer-content flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-base-300 bg-base-100/85 px-3 backdrop-blur-md sm:px-5">
          <label htmlFor={DRAWER_ID} className="btn btn-square btn-ghost btn-sm lg:hidden" aria-label="Open menu">
            <Menu className="size-5" aria-hidden="true" />
          </label>
          <span className="lg:hidden">
            <Logo />
          </span>

          <div className="ml-auto flex items-center gap-1">
            <ConnectionStatus />
            <ThemeToggle />
            <NotificationBell />
          </div>
          <div className="dropdown dropdown-end">
            <div
              tabIndex={0}
              role="button"
              aria-label="Account menu"
              className="flex cursor-pointer items-center gap-2 rounded-[4px] py-1 pr-2 pl-1 transition-colors hover:bg-base-200"
            >
              <span className="grid size-8 place-items-center rounded-full bg-rack text-xs font-semibold text-white ring-2 ring-warning/70">
                {initials}
              </span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block max-w-44 truncate text-sm font-medium">{user.name}</span>
                <span className="block text-xs capitalize text-base-content/60">{user.role}</span>
              </span>
              <ChevronDown className="hidden size-4 text-base-content/50 sm:block" aria-hidden="true" />
            </div>
            <ul tabIndex={0} className="menu dropdown-content z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-box border border-base-300 bg-base-100 p-2 shadow-lift">
              {/* Plain header, not a menu item: min-w-0 lets the email truncate. */}
              <li className="pointer-events-none mb-1 border-b border-base-300 px-2 pt-1 pb-3">
                <div className="block min-w-0 p-0">
                  <p className="truncate font-semibold">{user.name}</p>
                  <p className="truncate text-sm text-base-content/60" title={user.email}>
                    {user.email}
                  </p>
                  <p className="mt-0.5 text-sm capitalize text-base-content/60">{user.role}</p>
                </div>
              </li>
              <li>
                <button
                  onClick={() => {
                    document.activeElement?.blur() // close the dropdown
                    setChangingPassword(true)
                  }}
                >
                  <KeyRound className="size-4" aria-hidden="true" />
                  Change password
                </button>
              </li>
              <li>
                <button onClick={logout} className="text-error">
                  <LogOut className="size-4" aria-hidden="true" />
                  Sign out
                </button>
              </li>
            </ul>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 lg:px-10">
          {/* Each page rises in as you arrive on it. Keyed on the path, so
              changing a filter (the query string) doesn't replay it. */}
          <motion.div
            key={pathname}
            className="space-y-5"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      <div className="drawer-side z-40">
        <label htmlFor={DRAWER_ID} aria-label="Close menu" className="drawer-overlay" />
        <aside className="flex min-h-full w-64 flex-col bg-rack text-rack-ink">
          <div className="flex h-14 items-center border-b border-rack-line px-5 text-white">
            <Logo />
          </div>
          <p className="px-6 pt-5 pb-1 text-xs font-medium text-rack-ink/55">Stock</p>
          <ul className="menu w-full gap-0.5 px-3">
            {NAV.map((n) => (
              <NavItem key={n.to} {...n} count={n.badge === 'alerts' ? alertCount : 0} />
            ))}
          </ul>
          {isManager && (
            <>
              <p className="mt-5 px-6 pb-1 text-xs font-medium text-rack-ink/55">Manager</p>
              <ul className="menu w-full gap-0.5 px-3">
                {MANAGER_NAV.map((n) => (
                  <NavItem key={n.to} {...n} />
                ))}
              </ul>
            </>
          )}
          <div className="mt-auto border-t border-rack-line px-5 py-4">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="text-xs text-rack-ink/60">
              {user.role === 'manager' ? 'Manager' : 'Staff'}
              {user.role === 'staff' &&
                user.assignedLocations?.length > 0 &&
                `, ${user.assignedLocations.length} location${user.assignedLocations.length === 1 ? '' : 's'}`}
            </p>
          </div>
        </aside>
      </div>

      <AnimatePresence>
        {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
      </AnimatePresence>
    </div>
  )
}
