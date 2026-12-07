import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

const linkClass = ({ isActive }) =>
  `rounded px-3 py-2 text-sm font-medium ${
    isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
  }`

export default function Layout() {
  const { user, logout, isManager } = useAuth()

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <span className="font-semibold">Stock Control</span>
          <nav className="flex gap-1">
            <NavLink to="/" end className={linkClass}>
              Dashboard
            </NavLink>
            <NavLink to="/items" className={linkClass}>
              Items
            </NavLink>
            <NavLink to="/locations" className={linkClass}>
              Locations
            </NavLink>
            {isManager && (
              <>
                <NavLink to="/categories" className={linkClass}>
                  Categories
                </NavLink>
                <NavLink to="/staff" className={linkClass}>
                  Staff
                </NavLink>
              </>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-slate-600">
              {user.name}{' '}
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs uppercase text-slate-500">
                {user.role}
              </span>
            </span>
            <button onClick={logout} className="text-slate-600 hover:text-slate-900">
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
