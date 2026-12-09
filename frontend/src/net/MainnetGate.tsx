import { Link } from 'react-router-dom'
import { setNetwork } from './network'
import './network.css'

/** Shown in place of a testnet page while Mainnet is selected, so a mainnet view never shows testnet activity. */
export function MainnetGate() {
  return (
    <section className="nw-gate" data-testid="mainnet-gate" aria-labelledby="nw-gate-h">
      <span className="nw-badge"><i aria-hidden />Mainnet selected</span>
      <h2 id="nw-gate-h" style={{ marginTop: 14 }}>This page runs on Concordium testnet</h2>
      <p>Invoices, payee books, receipts and agent runs on this page are testnet activity. On mainnet, PayOnce checks payees against the live mainnet registry, shows its mainnet agent #5729 and its payment history anchored on mainnet.</p>
      <div className="nw-gate__row">
        <Link to="/app/mainnet?network=mainnet" className="nw-btn nw-btn--solid" data-testid="gate-open-mainnet">Open the mainnet view</Link>
        <button type="button" className="nw-btn nw-btn--ghost" onClick={() => setNetwork('testnet')} data-testid="gate-switch-testnet">Switch to Testnet</button>
      </div>
    </section>
  )
}
