import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'

// Route guard for the UI only. It decides what to *show*; the server
// independently rejects any request the user isn't allowed to make.
export function RequireAuth({ role }) {
  const { user, checking } = useAuth()
  const location = useLocation()

  if (checking) {
    return (
      <div className="grid min-h-screen place-items-center">
        <span className="loading loading-spinner loading-lg text-primary" />
      </div>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (role && user.role !== role) {
    return <Navigate to="/dashboard" replace />
  }
  return <Outlet />
}
