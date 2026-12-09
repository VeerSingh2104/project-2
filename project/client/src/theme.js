import { useSyncExternalStore } from 'react'

// Light, dark, or follow the operating system ("system", the default).
// Stored per browser. index.html applies it before the first paint, so a
// dark-mode user never sees a white flash; this module keeps it in sync after.

const KEY = 'inventory.theme'
export const THEMES = { light: 'stock', dark: 'stock-dark' }
const OPTIONS = ['system', 'light', 'dark']

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set()

function read() {
  const value = localStorage.getItem(KEY)
  return OPTIONS.includes(value) ? value : 'system'
}

function apply(preference) {
  const root = document.documentElement
  // "system": no attribute, so DaisyUI's prefers-color-scheme rule decides.
  if (preference === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', THEMES[preference])
}

let preference = read()
apply(preference)

export function setThemePreference(next) {
  preference = next
  if (next === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, next)
  apply(next)
  listeners.forEach((l) => l())
}

// Another tab changed it, or the OS switched light/dark.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  preference = read()
  apply(preference)
  listeners.forEach((l) => l())
})
darkQuery.addEventListener('change', () => listeners.forEach((l) => l()))

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// { preference: 'system' | 'light' | 'dark', resolved: 'light' | 'dark' }
const snapshot = () => `${preference}|${preference === 'system' ? (darkQuery.matches ? 'dark' : 'light') : preference}`

export function useTheme() {
  const [pref, resolved] = useSyncExternalStore(subscribe, snapshot).split('|')
  return { preference: pref, resolved }
}

export function nextPreference(current) {
  return OPTIONS[(OPTIONS.indexOf(current) + 1) % OPTIONS.length]
}
