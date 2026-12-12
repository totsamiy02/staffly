export function readTabValue(key: string): string | null { try { return sessionStorage.getItem(key) } catch { return null } }
export function writeTabValue(key: string, value: string): boolean { try { sessionStorage.setItem(key, value); return true } catch { return false } }
export function removeTabValue(key: string) { try { sessionStorage.removeItem(key) } catch { /* The browser may deny storage access. */ } }
export function tabKeys(): string[] { try { return Object.keys(sessionStorage) } catch { return [] } }

export function isCurrentTabRecord(timestamp: unknown, kind: 'module' | 'report' | 'draft') {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return false
  const age = Date.now() - timestamp
  if (kind === 'report') return age >= 0 && age < 3600000
  if (kind === 'draft') return age >= -60000 && age <= 86400000
  return age >= 0 && age < 86400000
}
