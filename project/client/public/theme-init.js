// Applies the saved theme before the first paint (see src/theme.js). A file,
// not an inline script, so the Content-Security-Policy can forbid inline scripts.
try {
  var t = localStorage.getItem('inventory.theme')
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t === 'dark' ? 'stock-dark' : 'stock')
} catch {
  // Storage blocked (private mode): the system theme applies.
}
