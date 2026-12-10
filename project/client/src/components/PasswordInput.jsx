import { useId, useState } from 'react'
import { Check, Eye, EyeOff, X } from 'lucide-react'
import { PASSWORD_RULES, passwordStrength } from '../auth/passwordRules'

const LEVELS = [
  { label: 'Too weak', className: 'bg-error', text: 'text-error' },
  { label: 'Weak', className: 'bg-error', text: 'text-error' },
  { label: 'Fair', className: 'bg-warning', text: 'text-warning-ink' },
  { label: 'Good', className: 'bg-success', text: 'text-success' },
  { label: 'Strong', className: 'bg-success', text: 'text-success' },
]

export default function PasswordInput({ value, onChange, showStrength = false, label = 'Password', ...props }) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  const score = passwordStrength(value)
  const level = LEVELS[score]

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block pb-1 text-sm font-medium">
        {label}
      </label>
      <div className="input w-full">
        <input id={id} type={visible ? 'text' : 'password'} value={value} onChange={onChange} {...props} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="btn btn-square btn-ghost btn-xs"
          aria-label={visible ? 'Hide password' : 'Show password'}
          title={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
      </div>

      {showStrength && value && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 gap-1">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className={`h-1.5 flex-1 rounded-[1px] transition-colors ${score >= i ? level.className : 'bg-base-300'}`} />
              ))}
            </div>
            <span className={`w-16 text-right text-sm font-medium ${level.text}`}>{level.label}</span>
          </div>
          <ul className="grid gap-1 text-sm sm:grid-cols-3">
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(value)
              return (
                <li key={r.label} className={`flex items-center gap-1 ${ok ? 'text-success' : 'text-base-content/60'}`}>
                  {ok ? <Check className="size-3.5" aria-hidden="true" /> : <X className="size-3.5" aria-hidden="true" />}
                  {r.label}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
