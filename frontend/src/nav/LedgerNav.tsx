// Quick links inside Proof · Ledger and attacks: the ledger overview and the attack pages.
import { Link, useLocation } from 'react-router-dom'

const ITEMS = [
  { to: '/app/proof/ledger', label: 'All proof' },
  { to: '/app/proof/judges', label: 'Judges and attacks' },
  { to: '/app/proof/break', label: 'Try to fool it' },
  { to: '/app/proof/agent', label: 'Agent run' },
  { to: '/app/proof/age', label: 'Age proof (18+)' },
  { to: '/app/proof/census', label: 'Census' },
]
export function LedgerNav() {
  const { pathname } = useLocation()
  return (
    <nav className="sx-ledger" aria-label="Ledger and attacks pages" data-testid="ledger-nav">
      {ITEMS.map((i) => <Link key={i.to} to={i.to} className={pathname.replace(/\/$/, '') === i.to ? 'is-on' : ''} aria-current={pathname.replace(/\/$/, '') === i.to ? 'page' : undefined}>{i.label}</Link>)}
    </nav>
  )
}
