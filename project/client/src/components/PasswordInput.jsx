import { useState } from 'react'
import { motion } from 'motion/react'
import { Check, Eye, EyeOff, Lock, X } from 'lucide-react'
import { PASSWORD_RULES, passwordStrength } from '../auth/passwordRules'

const LEVELS = [
  { label: 'Too weak', className: 'bg-error', text: 'text-error' },
  { label: 'Weak', className: 'bg-error', text: 'text-error' },
  { label: 'Fair', className: 'bg-warning', text: 'text-warning-ink' },
  { label: 'Good', className: 'bg-success', text: 'text-success' },
  { label: 'Strong', className: 'bg-success', text: 'text-success' },
]

export default function PasswordInput({ value, onChange, showStrength = false, placeholder = 'Password', ...props }) {
  const [visible, setVisible] = useState(false)
  const score = passwordStrength(value)
  const level = LEVELS[score]

  return (
    <div className="space-y-2">
      <label className="input w-full">
        <Lock className="size-4 opacity-50" />
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          aria-label={placeholder}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="btn btn-circle btn-ghost btn-xs"
          aria-label={visible ? 'Hide password' : 'Show password'}
          title={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </label>

      {showStrength && value && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 gap-1">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-base-300">
                  <motion.div
                    className={`h-full ${level.className}`}
                    initial={false}
                    animate={{ width: score >= i ? '100%' : '0%' }}
                    transition={{ duration: 0.3 }}
                  />
                </div>
              ))}
            </div>
            <span className={`w-16 text-right text-xs font-medium ${level.text}`}>{level.label}</span>
          </div>
          <ul className="grid gap-1 text-xs sm:grid-cols-3">
            {PASSWORD_RULES.map((r) => {
              const ok = r.test(value)
              return (
                <li key={r.label} className={`flex items-center gap-1 transition-colors ${ok ? 'text-success' : 'text-base-content/50'}`}>
                  {ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                  {r.label}
                </li>
              )
            })}
          </ul>
        </motion.div>
      )}
    </div>
  )
}
