import { API } from '../../docs/data'

export async function getJson<T>(path: string, init?: RequestInit, ms = 25000): Promise<T> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(`${API}${path}`, { ...init, signal: ctl.signal })
    const body = await r.json().catch(() => null)
    if (!r.ok) {
      const msg = (body as { error?: { message?: string } } | null)?.error?.message ?? `HTTP ${r.status}`
      throw new Error(msg)
    }
    return body as T
  } finally {
    clearTimeout(t)
  }
}

/** Show a time in the reader's own zone, with the zone named. */
export function localTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const s = d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' })
  return s
}
