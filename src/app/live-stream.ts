export type LiveMessage = { event: string; data: string }
export function eventParser(accept: (message: LiveMessage) => void) {
  let buffer = ''
  return (chunk: string) => {
    buffer += chunk
    if (buffer.length > 131072) throw new Error('Live frame is too large')
    let match: RegExpExecArray | null
    while ((match = /\r?\n\r?\n/.exec(buffer))) {
      const frame = buffer.slice(0, match.index); buffer = buffer.slice(match.index + match[0].length)
      const lines = frame.split(/\r?\n/)
      const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim() ?? 'message'
      const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
      if (data) accept({ event, data })
    }
  }
}

export function startLiveStream(options: {
  open: (signal: AbortSignal) => Promise<Response>
  onReady: () => void
  onChange: (hints: Array<{ topic: string; organizationId?: string }>) => void
  onOffline: () => void
}) {
  const staleAfterMs = 45_000
  let stopped = false, suspended = false
  let controller: AbortController | undefined, retry: ReturnType<typeof setTimeout> | undefined
  let attempts = 0, lastMessage = Date.now()
  const available = () => !stopped && !suspended &&
    (typeof document === 'undefined' || document.visibilityState !== 'hidden') &&
    (typeof navigator === 'undefined' || navigator.onLine !== false)

  async function connect() {
    if (controller || !available()) return
    lastMessage = Date.now()
    const current = new AbortController()
    controller = current
    try {
      const response = await options.open(current.signal)
      if (current.signal.aborted || !response.ok || !response.headers.get('content-type')?.includes('text/event-stream') || !response.body) {
        await response.body?.cancel()
        return
      }
      const parse = eventParser(({ event, data }) => {
        lastMessage = Date.now()
        if (event === 'ready' || event === 'reset') { attempts = 0; options.onReady() }
        if (event === 'change') {
          const hints = JSON.parse(data)
          if (Array.isArray(hints) && hints.length <= 100) options.onChange(hints.filter(hint => typeof hint?.topic === 'string'))
        }
      })
      const reader = response.body.getReader(), decoder = new TextDecoder()
      const cancel = () => { void reader.cancel().catch(() => undefined) }
      current.signal.addEventListener('abort', cancel, { once: true })
      try {
        while (!current.signal.aborted) {
          const { done, value } = await reader.read()
          if (done || current.signal.aborted) break
          parse(decoder.decode(value, { stream: true }))
        }
      } finally {
        current.signal.removeEventListener('abort', cancel)
        await reader.cancel().catch(() => undefined)
      }
    } catch { /* Keep HTTP fallback active while the stream recovers. */ }
    finally {
      if (controller === current) {
        controller = undefined
        options.onOffline()
        if (available()) retry = setTimeout(() => { void connect() }, Math.min(30000, 1000 * 2 ** Math.min(attempts++, 5)) + Math.random() * 1000)
      }
    }
  }

  function disconnect() {
    clearTimeout(retry)
    const current = controller
    controller = undefined
    current?.abort()
    options.onOffline()
  }

  function syncConnection() {
    if (!available()) {
      disconnect()
      return
    }
    clearTimeout(retry)
    if (controller && Date.now() - lastMessage > staleAfterMs) disconnect()
    void connect()
  }

  const pageHide = () => { suspended = true; disconnect() }
  const pageShow = () => { suspended = false; syncConnection() }
  const watchdog = setInterval(() => {
    if (controller && Date.now() - lastMessage > staleAfterMs) syncConnection()
  }, 10_000)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', syncConnection)
  if (typeof window !== 'undefined') {
    window.addEventListener('online', syncConnection)
    window.addEventListener('offline', syncConnection)
    window.addEventListener('pagehide', pageHide)
    window.addEventListener('pageshow', pageShow)
  }
  void connect()
  return () => {
    stopped = true
    clearInterval(watchdog)
    disconnect()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', syncConnection)
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', syncConnection)
      window.removeEventListener('offline', syncConnection)
      window.removeEventListener('pagehide', pageHide)
      window.removeEventListener('pageshow', pageShow)
    }
  }
}
