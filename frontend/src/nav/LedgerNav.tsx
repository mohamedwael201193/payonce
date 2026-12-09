// The "More proof" hub: every proof page that is not a top tab, one row, shown on /app/proof/ledger.
import { Link, useLocation } from 'react-router-dom'

const ITEMS = [
  { to: '/app/proof/ledger', label: 'All proof' },
  { to: '/app/proof/break', label: 'Try to fool it' },
  { to: '/app/proof/vault', label: 'Break the Vault' },
  { to: '/app/proof/age', label: 'Age proof (18+)' },
  { to: '/app/proof/census', label: 'Census' },
]
export function LedgerNav() {
  const { pathname } = useLocation()
  return (
    <nav className="sx-ledger" aria-label="More proof pages" data-testid="ledger-nav">
      {ITEMS.map((i) => <Link key={i.to} to={i.to} className={pathname.replace(/\/$/, '') === i.to ? 'is-on' : ''} aria-current={pathname.replace(/\/$/, '') === i.to ? 'page' : undefined}>{i.label}</Link>)}
    </nav>
  )
}
