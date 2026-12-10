import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../auth/AuthContext'
import { passwordIsValid } from '../auth/passwordRules'
import AuthShell from '../components/AuthShell'
import PasswordInput from '../components/PasswordInput'
import { Button, ErrorBanner, Field, Input } from '../components/ui'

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
      toast.success(`Account created for ${created.name.split(' ')[0]}. You're signed in.`)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err)
      setSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Create an account"
      subtitle="You join as staff and can browse stock straight away. A manager assigns the locations where you record movements."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="link font-medium">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <ErrorBanner error={error} />

        <Field label="Full name" error={fieldError('name')}>
          <Input required name="name" autoComplete="name" maxLength={80} value={form.name} onChange={set('name')} />
        </Field>

        <Field label="Work email" error={fieldError('email')}>
          <Input
            type="email"
            name="email"
            required
            autoComplete="email"
            spellCheck={false}
            placeholder="name@company.com"
            value={form.email}
            onChange={set('email')}
          />
        </Field>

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
            label="Confirm password"
            value={form.confirm}
            onChange={set('confirm')}
          />
          {mismatch && <p className="mt-1 text-sm text-error">The two passwords are different.</p>}
        </div>

        <Button type="submit" size="md" disabled={!canSubmit} loading={submitting} className="mt-2 w-full">
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthShell>
  )
}
