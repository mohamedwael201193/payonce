// The date of the newest verifier run, read live from /api/stats (never typed).
import { useEffect, useState } from 'react'
import { API_BASE, timedFetch } from '../lib/api'

export function useLiveRunDate(): string | null {
  const [at, setAt] = useState<string | null>(null)
  useEffect(() => {
    let on = true
    timedFetch(`${API_BASE}/api/stats`, { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (on && typeof d?.last_verifier_run_at === 'string') setAt(d.last_verifier_run_at) })
      .catch(() => {})
    return () => { on = false }
  }, [])
  return at
}
