import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { Info, Mail, UserPlus, UserRound } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { passwordIsValid } from '../auth/passwordRules'
import AuthShell from '../components/AuthShell'
import PasswordInput from '../components/PasswordInput'
import { ErrorBanner } from '../components/ui'

// Public sign-up. The server always creates a staff account with no
// locations; a manager assigns locations before the person can record stock.
export default function SignupPage() {
  const { user, signup } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const set = (f) => (e) => setForm((prev) => ({ ...prev, [f]: e.target.value }))
  const fieldError = (f) => error?.details?.find?.((d) => d.field === f)?.message

  if (user) return <Navigate to="/dashboard" replace />

  const mismatch = form.confirm && form.confirm !== form.password
  const canSubmit = form.name.trim() && form.email && passwordIsValid(form.password) && form.confirm === form.password

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return
    setError(null)
    setSubmitting(true)
    try {
      const created = await signup(form)
      toast.success(`Welcome, ${created.name.split(' ')[0]}! Your account is ready.`)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err)
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Join your team's stock control workspace"
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="link link-primary font-medium">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <ErrorBanner error={error} />

        <div>
          <label className="input w-full">
            <UserRound className="size-4 opacity-50" />
            <input
              required
              autoComplete="name"
              placeholder="Full name"
              aria-label="Full name"
              maxLength={80}
              value={form.name}
              onChange={set('name')}
            />
          </label>
          {fieldError('name') && <p className="mt-1 text-xs text-error">{fieldError('name')}</p>}
        </div>

        <div>
          <label className="input w-full">
            <Mail className="size-4 opacity-50" />
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="Work email"
              aria-label="Work email"
              value={form.email}
              onChange={set('email')}
            />
          </label>
          {fieldError('email') && <p className="mt-1 text-xs text-error">{fieldError('email')}</p>}
        </div>

        <PasswordInput
          showStrength
          required
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
        />

        <div>
          <PasswordInput
            required
            autoComplete="new-password"
            placeholder="Confirm password"
            value={form.confirm}
            onChange={set('confirm')}
          />
          {mismatch && <p className="mt-1 text-xs text-error">Passwords do not match</p>}
        </div>

        <div className="flex gap-2 rounded-box bg-info/10 p-3 text-xs text-base-content/70">
          <Info className="mt-0.5 size-4 shrink-0 text-info" />
          New accounts join as staff. You can browse stock straight away; a manager assigns you to locations before
          you can record movements.
        </div>

        <motion.button
          type="submit"
          disabled={!canSubmit || submitting}
          className="btn btn-primary w-full shadow-lg shadow-primary/30"
          whileHover={canSubmit ? { scale: 1.02 } : undefined}
          whileTap={canSubmit ? { scale: 0.97 } : undefined}
        >
          {submitting ? <span className="loading loading-spinner loading-sm" /> : <UserPlus className="size-4" />}
          {submitting ? 'Creating account…' : 'Create account'}
        </motion.button>
      </form>
    </AuthShell>
  )
}
