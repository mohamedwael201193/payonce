// A GET to the PayOnce API that hits a host restart (Render answers 502/503/504, or the browser reports a failed
// fetch) is asked again after 1 s, 2 s and 4 s. Writes (POST) are never repeated. While a retry is pending the
// "waking up" notice is shown (see WakingNotice). A caller's abort or timeout always wins and is never retried.
const WAITS_MS = [1000, 2000, 4000]
const TRANSIENT = new Set([502, 503, 504])
let pending = 0
const listeners = new Set<(n: number) => void>()
export const onWaking = (fn: (n: number) => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
const emit = () => listeners.forEach((fn) => fn(pending))

function isApiGet(input: RequestInfo | URL, init?: RequestInit): boolean {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (method !== 'GET') return false
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  try {
    const u = new URL(url, window.location.href)
    return u.pathname.startsWith('/api/') && (u.origin === window.location.origin || /onrender\.com$/.test(u.hostname))
  } catch { return false }
}

const aborted = (init?: RequestInit) => Boolean(init?.signal?.aborted)
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function installResilientFetch(): void {
  const w = window as unknown as { __poResilient?: boolean }
  if (w.__poResilient) return
  w.__poResilient = true
  const native = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isApiGet(input, init)) return native(input, init)
    let waiting = false
    try {
      for (let i = 0; ; i++) {
        let res: Response | null = null
        let err: unknown = null
        try { res = await native(input instanceof Request ? input.clone() : input, init) } catch (e) { err = e }
        const transient = err ? !(err instanceof DOMException && (err.name === 'AbortError' || err.name === 'TimeoutError')) : res !== null && TRANSIENT.has(res.status)
        if (!transient || i >= WAITS_MS.length || aborted(init)) {
          if (err) throw err
          return res as Response
        }
        if (!waiting) { waiting = true; pending += 1; emit() }
        await sleep(WAITS_MS[i])
        if (aborted(init)) { if (err) throw err; return res as Response }
      }
    } finally {
      if (waiting) { pending -= 1; emit() }
    }
  }
}
