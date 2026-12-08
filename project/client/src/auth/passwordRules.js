// Mirrors the server's rule (server/src/utils/schemas.js); the server is
// what enforces it, this is only for instant feedback while typing.
export const PASSWORD_RULES = [
  { test: (p) => p.length >= 8, label: 'At least 8 characters' },
  { test: (p) => /[A-Za-z]/.test(p), label: 'A letter' },
  { test: (p) => /\d/.test(p), label: 'A number' },
]

export const passwordIsValid = (p) => PASSWORD_RULES.every((r) => r.test(p))

// 0-4: the three required rules, plus a point for length 12+ or a symbol.
export function passwordStrength(p) {
  if (!p) return 0
  const passed = PASSWORD_RULES.filter((r) => r.test(p)).length
  const bonus = passed === PASSWORD_RULES.length && (p.length >= 12 || /[^A-Za-z0-9]/.test(p)) ? 1 : 0
  return passed + bonus
}
