import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, tokenStore, UNAUTHORIZED_EVENT } from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  // True until we know whether a stored token is still valid,
  // so protected pages don't flash the login screen on refresh.
  const [checking, setChecking] = useState(() => Boolean(tokenStore.get()))

  const logout = useCallback(() => {
    tokenStore.clear()
    setUser(null)
  }, [])

  useEffect(() => {
    if (!tokenStore.get()) return
    api('/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => tokenStore.clear())
      .finally(() => setChecking(false))
  }, [])

  // Any request answered with 401 (expired token, password changed on
  // another device, account disabled) signs the user out, with a reason.
  useEffect(() => {
    const onUnauthorized = () => {
      if (tokenStore.get()) toast.info('Your session ended. Please sign in again.')
      logout()
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [logout])

  const startSession = useCallback((data) => {
    tokenStore.set(data.token)
    setUser(data.user)
    return data.user
  }, [])

  const login = useCallback(
    async (email, password) => startSession(await api('/auth/login', { method: 'POST', body: { email, password } })),
    [startSession]
  )

  const signup = useCallback(
    async ({ name, email, password }) =>
      startSession(await api('/auth/signup', { method: 'POST', body: { name, email, password } })),
    [startSession]
  )

  // The server ends every other session; this one carries on with the new token.
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const data = await api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } })
    tokenStore.set(data.token)
  }, [])

  // Re-read my own account (role, assigned locations) after it changed elsewhere.
  const refreshUser = useCallback(async () => {
    const data = await api('/auth/me')
    setUser(data.user)
  }, [])

  const value = {
    user,
    checking,
    login,
    signup,
    changePassword,
    refreshUser,
    logout,
    isManager: user?.role === 'manager',
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
