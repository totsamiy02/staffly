export function isSidebarCollapsed() {
  try {
    return window.localStorage.getItem('staffly:sidebar-collapsed') === 'true'
  } catch {
    return false
  }
}
