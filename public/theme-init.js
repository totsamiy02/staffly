// Run before the first paint. Keep the key in sync with app/theme/theme-store.ts.
(() => {
  let saved
  try { saved = localStorage.getItem('staffly.theme') } catch { /* Storage may be unavailable. */ }
  const theme = saved === 'light' || saved === 'dark' ? saved : window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
  const path = window.location.pathname
  if (/^\/admin(?:\/|$)/.test(path)) document.documentElement.dataset.page = 'admin'
  else if (/^\/(?:app|workspace|guide)(?:\/|$)/.test(path)) document.documentElement.dataset.page = 'workspace'
  else if (/^\/(?:auth|verify-email|forgot-password|reset-password)(?:\/|$)/.test(path)) document.documentElement.dataset.page = 'auth'
  else document.documentElement.dataset.page = 'public'
})()
