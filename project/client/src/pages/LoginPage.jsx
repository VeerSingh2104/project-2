import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ShieldCheck, UserRound } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import AuthShell from '../components/AuthShell'
import PasswordInput from '../components/PasswordInput'
import { Button, ErrorBanner, Field, Input } from '../components/ui'
import { DEMO_ACCOUNTS } from '../demoAccounts'

const demoIcons = { Manager: ShieldCheck, Staff: UserRound }

export default function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  // 'form' or a demo role, so only the button that was pressed shows a spinner.
  const [submitting, setSubmitting] = useState(null)

  // Back to the page that sent us here, or the dashboard.
  const redirectTo = location.state?.from?.pathname || '/dashboard'
  if (user) return <Navigate to={redirectTo} replace />

  async function signIn(source, credentials) {
    setError(null)
    setSubmitting(source)
    try {
      await login(credentials.email, credentials.password)
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(err)
      setSubmitting(null)
    }
  }

  function handleSubmit(e) {
    e.preventDefault()
    signIn('form', { email, password })
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Record stock and see what is running low."
      footer={
        <>
          No account yet?{' '}
          <Link to="/signup" className="link font-medium">
            Create one
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorBanner error={error} />
        <Field label="Email">
          <Input
            type="email"
            name="email"
            required
            autoComplete="email"
            spellCheck={false}
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <PasswordInput
          required
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button type="submit" size="md" loading={submitting === 'form'} disabled={!!submitting} className="mt-2 w-full">
          {submitting === 'form' ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="mt-6">
        <p className="mb-2 text-sm text-base-content/70">Or look around with a demo account:</p>
        <div className="grid grid-cols-2 gap-3">
          {DEMO_ACCOUNTS.map((a) => (
            <Button
              key={a.role}
              variant="secondary"
              size="md"
              icon={demoIcons[a.role]}
              loading={submitting === a.role}
              disabled={!!submitting}
              onClick={() => signIn(a.role, a)}
            >
              Demo {a.role.toLowerCase()}
            </Button>
          ))}
        </div>
      </div>
    </AuthShell>
  )
}
