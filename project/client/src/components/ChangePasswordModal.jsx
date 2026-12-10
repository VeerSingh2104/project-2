import { useState } from 'react'
import { toast } from 'sonner'
import { KeyRound } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { passwordIsValid } from '../auth/passwordRules'
import PasswordInput from './PasswordInput'
import { Button, ErrorBanner, Modal } from './ui'

export default function ChangePasswordModal({ onClose }) {
  const { changePassword } = useAuth()
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const set = (f) => (e) => setForm((prev) => ({ ...prev, [f]: e.target.value }))
  const fieldError = (f) => error?.details?.find?.((d) => d.field === f)?.message

  const mismatch = form.confirm && form.confirm !== form.next
  const canSubmit = form.current && passwordIsValid(form.next) && form.confirm === form.next

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return
    setError(null)
    setSaving(true)
    try {
      await changePassword(form.current, form.next)
      toast.success('Password changed. Other devices have been signed out.')
      onClose()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Modal title="Change password" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <ErrorBanner error={error} />
        <div>
          <PasswordInput label="Current password" autoComplete="current-password" value={form.current} onChange={set('current')} />
          {fieldError('currentPassword') && <p className="mt-1 text-sm text-error">{fieldError('currentPassword')}</p>}
        </div>
        <div>
          <PasswordInput label="New password" showStrength autoComplete="new-password" value={form.next} onChange={set('next')} />
          {fieldError('newPassword') && <p className="mt-1 text-sm text-error">{fieldError('newPassword')}</p>}
        </div>
        <div>
          <PasswordInput label="Confirm new password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
          {mismatch && <p className="mt-1 text-sm text-error">The two passwords are different.</p>}
        </div>
        <p className="text-sm text-base-content/60">Changing your password signs you out on every other device.</p>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={KeyRound} loading={saving} disabled={!canSubmit}>
            Change password
          </Button>
        </div>
      </form>
    </Modal>
  )
}
