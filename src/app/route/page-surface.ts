export type PageSurface = 'public' | 'auth' | 'workspace' | 'admin'

export function pageSurface(pathname: string): PageSurface {
  if (/^\/admin(?:\/|$)/.test(pathname)) return 'admin'
  if (/^\/(?:app|workspace|guide)(?:\/|$)/.test(pathname)) return 'workspace'
  if (/^\/(?:auth|verify-email|forgot-password|reset-password)(?:\/|$)/.test(pathname)) return 'auth'
  return 'public'
}

export function hasLoadingSidebar(pathname: string) {
  return pageSurface(pathname) === 'admin'
    || /^\/app\/organizations\/[^/]+/.test(pathname) && !/^\/app\/organizations\/new\/?$/.test(pathname)
}
