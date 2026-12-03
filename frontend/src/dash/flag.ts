// The dashboard is the default /app since R20. Off: ?dash=0 (remembered until ?dash=1), or VITE_DASH=0 at build time.
export function dashEnabled(search = typeof location === 'undefined' ? '' : location.search): boolean {
  const p = new URLSearchParams(search).get('dash')
  try {
    if (p === '1') localStorage.removeItem('po-dash-off')
    if (p === '0') localStorage.setItem('po-dash-off', '1')
    if (p === null && localStorage.getItem('po-dash-off') === '1') return false
  } catch { /* private mode */ }
  if (p === '1') return true
  if (p === '0') return false
  return import.meta.env.VITE_DASH !== '0'
}
