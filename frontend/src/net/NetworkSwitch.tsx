import { useNavigate, useLocation } from 'react-router-dom'
import { isMainnetRoute, setNetwork, useNetwork, type Network } from './network'
import './network.css'

/** Testnet | Mainnet segmented switch. `route` chooses where a change lands: stay on the page, or open the app view of that network. */
export function NetworkSwitch({ compact = false, route = 'app' }: { compact?: boolean; route?: 'app' | 'stay' }) {
  const net = useNetwork()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const pick = (n: Network) => {
    if (n === net) return
    setNetwork(n)
    if (route === 'stay') return
    if (n === 'mainnet' && !isMainnetRoute(pathname)) nav('/app/mainnet?network=mainnet')
    else if (n === 'testnet' && isMainnetRoute(pathname)) nav('/app')
  }
  return (
    <div className={`nw-switch${compact ? ' nw-switch--compact' : ''}`} role="radiogroup" aria-label="Concordium network" data-testid="network-switch" data-network={net}>
      {(['testnet', 'mainnet'] as const).map((n) => (
        <button key={n} type="button" role="radio" aria-checked={net === n} className={`nw-opt nw-opt--${n}${net === n ? ' is-on' : ''}`} onClick={() => pick(n)} data-testid={`network-${n}`}>
          <i aria-hidden />{n === 'testnet' ? 'Testnet' : 'Mainnet'}
        </button>
      ))}
    </div>
  )
}
