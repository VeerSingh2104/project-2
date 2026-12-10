import { Toaster } from 'sonner'
import { MotionConfig } from 'motion/react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { RequireAuth } from './auth/RequireAuth'
import { RealtimeProvider } from './realtime/RealtimeContext'
import Layout from './components/Layout'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import SignupPage from './pages/SignupPage'
import DashboardPage from './pages/DashboardPage'
import ItemsPage from './pages/ItemsPage'
import ItemDetailPage from './pages/ItemDetailPage'
import AlertsPage from './pages/AlertsPage'
import LocationsPage from './pages/LocationsPage'
import CategoriesPage from './pages/CategoriesPage'
import StaffPage from './pages/StaffPage'
import ImportExportPage from './pages/ImportExportPage'
import { useTheme } from './theme'

export default function App() {
  const { resolved } = useTheme()
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <Toaster
          position="top-right"
          closeButton
          theme={resolved}
          toastOptions={{ style: { fontFamily: 'inherit', borderRadius: 'var(--radius-box)' } }}
        />
        <BrowserRouter>
          <RealtimeProvider>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route element={<RequireAuth />}>
                <Route element={<Layout />}>
                  <Route path="dashboard" element={<DashboardPage />} />
                  <Route path="items" element={<ItemsPage />} />
                  <Route path="items/:id" element={<ItemDetailPage />} />
                  <Route path="alerts" element={<AlertsPage />} />
                  <Route path="locations" element={<LocationsPage />} />
                  <Route path="data" element={<ImportExportPage />} />
                  <Route element={<RequireAuth role="manager" />}>
                    <Route path="categories" element={<CategoriesPage />} />
                    <Route path="staff" element={<StaffPage />} />
                  </Route>
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </RealtimeProvider>
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  )
}
