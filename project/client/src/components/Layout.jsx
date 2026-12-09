import { NavLink, useLocation, useOutlet } from 'react-router-dom'
import { useState } from 'react'
import { Boxes, ChevronDown, FileSpreadsheet, KeyRound, LayoutDashboard, LogOut, MapPin, Menu, Package, Tags, TriangleAlert, Users } from 'lucide-react'
import ChangePasswordModal from './ChangePasswordModal'
import ConnectionStatus from './ConnectionStatus'
import NotificationBell from './NotificationBell'
import ThemeToggle from './ThemeToggle'
import { AnimatePresence, motion } from 'motion/react'
import { useAuth } from '../auth/AuthContext'
import { useApi } from '../hooks/useApi'
import { ease } from './motionPresets'

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/items', label: 'Items', icon: Package },
  { to: '/alerts', label: 'Low stock', icon: TriangleAlert, badge: 'alerts' },
  { to: '/locations', label: 'Locations', icon: MapPin },
  { to: '/data', label: 'Import & export', icon: FileSpreadsheet },
]
const MANAGER_NAV = [
  { to: '/categories', label: 'Categories', icon: Tags },
  { to: '/staff', label: 'Staff', icon: Users },
]

const DRAWER_ID = 'app-drawer'

function NavItem({ to, label, icon: Icon, end, count }) {
  return (
    <li>
      <NavLink
        to={to}
        end={end}
        onClick={() => {
          // Close the mobile drawer after navigating.
          const toggle = document.getElementById(DRAWER_ID)
          if (toggle) toggle.checked = false
        }}
        className={({ isActive }) =>
          `group relative gap-3 rounded-lg py-2.5 font-medium transition-colors active:bg-transparent! ${
            isActive ? 'text-primary-content!' : 'text-neutral-content/75 hover:bg-white/10 hover:text-neutral-content'
          }`
        }
      >
        {({ isActive }) => (
          <>
            {/* One shared pill: Motion slides it from the old link to the new one. */}
            {isActive && (
              <motion.span
                layoutId="nav-pill"
                className="absolute inset-0 rounded-lg bg-primary shadow-lg shadow-primary/30"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            )}
            <Icon className="relative size-5 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" />
            <span className="relative">{label}</span>
            {/* Goal 10: the alert count, always visible in the navigation.
                Keyed on the number so each change pops. */}
            {count > 0 && (
              <motion.span
                key={count}
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 600, damping: 20 }}
                className="badge badge-error badge-sm num relative ml-auto border-0 font-semibold"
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
  const [changingPassword, setChangingPassword] = useState(false)
  const { pathname } = useLocation()
  // Refetched by the sync bus whenever stock, items or reorder levels change.
  const alertCount = useApi('/alerts/count').data?.active ?? 0
  // Captured per render so the page fading out keeps its own content.
  const outlet = useOutlet()
  const current = [...NAV, ...MANAGER_NAV].find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)))
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <div className="drawer min-h-screen lg:drawer-open">
      <input id={DRAWER_ID} type="checkbox" className="drawer-toggle" />

      <div className="drawer-content flex flex-col">
        <header className="navbar sticky top-0 z-30 gap-2 border-b border-base-300 bg-base-100/85 px-4 backdrop-blur">
          <label htmlFor={DRAWER_ID} className="btn btn-square btn-ghost btn-sm lg:hidden" aria-label="Open menu">
            <Menu className="size-5" />
          </label>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={current?.label}
              className="text-sm font-medium text-base-content/60"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              {current?.label}
            </motion.span>
          </AnimatePresence>

          <div className="ml-auto flex items-center gap-1.5">
            <ConnectionStatus />
            <ThemeToggle />
            <NotificationBell />
          </div>
          <div className="group dropdown dropdown-end ml-1">
            <div
              tabIndex={0}
              role="button"
              aria-label="Account menu"
              // Open state = soft fill (focus-within), not a thick outline; keyboard
              // focus still gets a light ring.
              className="flex cursor-pointer items-center gap-2.5 rounded-full border border-transparent py-1 pr-3 pl-1 outline-none transition-colors duration-200 hover:border-base-300 hover:bg-base-200 focus-visible:ring-2 focus-visible:ring-primary/30 group-focus-within:border-base-300 group-focus-within:bg-base-200"
            >
              <div className="avatar avatar-placeholder">
                <div className="w-8 rounded-full bg-primary text-primary-content">
                  <span className="text-xs font-semibold">{initials}</span>
                </div>
              </div>
              <span className="hidden pr-1 text-left leading-tight sm:block">
                <span className="block max-w-48 truncate text-sm font-medium">{user.name}</span>
                <span className="block text-xs capitalize text-base-content/50">{user.role}</span>
              </span>
              <ChevronDown className="hidden size-4 text-base-content/40 transition-transform duration-200 group-focus-within:rotate-180 sm:block" />
            </div>
            <ul
              tabIndex={0}
              className="menu dropdown-content z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-box border border-base-300 bg-base-100 p-2 shadow-xl"
            >
              {/* Plain header, not a menu item: min-w-0 lets the email truncate. */}
              <li className="pointer-events-none mb-1 border-b border-base-300 px-2 pt-1 pb-3">
                <div className="flex min-w-0 items-center gap-3 p-0">
                  <div className="avatar avatar-placeholder shrink-0">
                    <div className="w-10 rounded-full bg-primary text-primary-content">
                      <span className="text-sm font-semibold">{initials}</span>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate font-semibold">{user.name}</p>
                    <p className="truncate text-xs text-base-content/55" title={user.email}>
                      {user.email}
                    </p>
                    <span className="badge badge-primary badge-soft badge-xs mt-1.5 capitalize">{user.role}</span>
                  </div>
                </div>
              </li>
              <li>
                <button
                  onClick={() => {
                    document.activeElement?.blur() // close the dropdown
                    setChangingPassword(true)
                  }}
                >
                  <KeyRound className="size-4" />
                  Change password
                </button>
              </li>
              <li>
                <button onClick={logout} className="text-error">
                  <LogOut className="size-4" />
                  Sign out
                </button>
              </li>
            </ul>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8">
          {/* Each page fades and lifts in; the previous one fades out first. */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={pathname}
              className="space-y-4"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
              transition={{ duration: 0.35, ease }}
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <div className="drawer-side z-40">
        <label htmlFor={DRAWER_ID} aria-label="Close menu" className="drawer-overlay" />
        <aside className="flex min-h-full w-64 flex-col bg-neutral text-neutral-content">
          <div className="flex items-center gap-3 px-5 py-5">
            <motion.div
              className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-primary to-secondary text-primary-content shadow-lg shadow-primary/30"
              whileHover={{ rotate: [0, -12, 12, 0], scale: 1.08 }}
              transition={{ duration: 0.5 }}
            >
              <Boxes className="size-5" />
            </motion.div>
            <div className="leading-tight">
              <div className="font-bold">Stock Control</div>
              <div className="text-xs text-neutral-content/50">Inventory ledger</div>
            </div>
          </div>
          <ul className="menu w-full gap-1 px-3">
            {NAV.map((n) => (
              <NavItem key={n.to} {...n} count={n.badge === 'alerts' ? alertCount : 0} />
            ))}
            {isManager && (
              <>
                <li className="menu-title mt-4 text-xs uppercase tracking-wider text-neutral-content/40">Manage</li>
                {MANAGER_NAV.map((n) => (
                  <NavItem key={n.to} {...n} />
                ))}
              </>
            )}
          </ul>
        </aside>
      </div>

      <AnimatePresence>
        {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
      </AnimatePresence>
    </div>
  )
}
