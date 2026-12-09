import { useEffect, useState } from 'react'
import { onWaking } from '../lib/resilientFetch'

/** A short, high-contrast notice while a request is being repeated because the API host is restarting. */
export function WakingNotice() {
  const [n, setN] = useState(0)
  useEffect(() => onWaking(setN), [])
  if (n <= 0) return null
  return (
    <div role="status" aria-live="polite" data-testid="waking-notice"
      style={{ position: 'fixed', left: '50%', bottom: 16, transform: 'translateX(-50%)', zIndex: 2000, maxWidth: 'min(92vw, 520px)', padding: '10px 16px', borderRadius: 12, background: '#0e1219', color: '#ffffff', font: '600 14px/1.4 system-ui, sans-serif', boxShadow: '0 6px 24px rgba(14,18,25,.35)' }}>
      The PayOnce API is waking up. Trying again, this takes a few seconds.
    </div>
  )
}
