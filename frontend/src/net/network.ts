// Network mode for the whole site: 'testnet' (default) or 'mainnet'.
// Source of truth: ?network= in the URL when present, else localStorage, else testnet. Choosing a network writes both.
import { useSyncExternalStore } from 'react'

export type Network = 'testnet' | 'mainnet'
export const NETWORK_KEY = 'payonce.network'
const EVT = 'payonce:network'

export const GENESIS: Record<Network, string> = {
  testnet: '4221332d34e1694168c2a0c0b3fd0f273809612cb13d000d5c2e00e85f50f796',
  mainnet: '9dd9ca4d19e9393877d2c44b70f89acbfc0883c2243e5eeaecc0d1cd0503f478',
}
export const NETWORK_LABEL: Record<Network, string> = { testnet: 'Testnet', mainnet: 'Mainnet' }

export function parseNetwork(v: unknown): Network | null {
  const s = String(v ?? '').trim().toLowerCase()
  return s === 'mainnet' ? 'mainnet' : s === 'testnet' ? 'testnet' : null
}

export function getNetwork(): Network {
  if (typeof window === 'undefined') return 'testnet'
  try {
    const q = parseNetwork(new URLSearchParams(window.location.search).get('network'))
    if (q) {
      // A shared ?network= link wins and is remembered, so later links without the parameter stay on the same network.
      if (window.localStorage.getItem(NETWORK_KEY) !== q) window.localStorage.setItem(NETWORK_KEY, q)
      return q
    }
    return parseNetwork(window.localStorage.getItem(NETWORK_KEY)) ?? 'testnet'
  } catch { return 'testnet' }
}

export function setNetwork(n: Network): void {
  try { window.localStorage.setItem(NETWORK_KEY, n) } catch { /* private mode: the URL still carries it */ }
  try {
    const u = new URL(window.location.href)
    if (n === 'mainnet') u.searchParams.set('network', 'mainnet'); else u.searchParams.delete('network')
    window.history.replaceState(window.history.state, '', `${u.pathname}${u.search}${u.hash}`)
  } catch { /* */ }
  window.dispatchEvent(new Event(EVT))
}

function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb)
  window.addEventListener('popstate', cb)
  window.addEventListener('storage', cb)
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener('popstate', cb); window.removeEventListener('storage', cb) }
}

/** Re-renders when the network changes; also re-reads the URL on every render path change through popstate. */
export function useNetwork(): Network {
  return useSyncExternalStore(subscribe, getNetwork, () => 'testnet')
}

/** Explorer links for a network. A mainnet view only ever builds mainnet links, a testnet view only testnet links. */
export const explorer = {
  tx: (n: Network, h: string) => `https://ccdexplorer.io/${n}/transaction/${h}`,
  account: (n: Network, a: string) => `https://ccdexplorer.io/${n}/account/${a}`,
  ccdscanTx: (n: Network, h: string) => (n === 'mainnet' ? `https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=${h}` : `https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=${h}`),
}

/** App routes that serve mainnet data. Every other /app route is testnet activity. */
export const MAINNET_APP_ROUTE = /^\/app\/mainnet\/?$/
export const isMainnetRoute = (pathname: string) => MAINNET_APP_ROUTE.test(pathname) || pathname === '/mainnet'
