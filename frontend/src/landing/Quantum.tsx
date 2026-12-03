// Landing: quantum-durable payee proofs. Copy only states what ships (PVOPQ2 receipts); payments are not called quantum-safe.
import { Link } from 'react-router-dom'
import { Rise } from './bits'

export const QUANTUM_POINTS = [
  { k: 'Pinned', t: 'Each payment record names the exact Concordium blocks that hold the payment and the payee’s own binding.' },
  { k: 'Signed twice', t: 'ML-DSA-65 (NIST FIPS 204, lattice) and SLH-DSA (FIPS 205, hash-based): it holds unless both families fall.' },
  { k: 'Checked anywhere', t: 'Your browser verifies both signatures and re-reads the blocks from Concordium. No PayOnce server in the trust path.' },
]

export function Quantum() {
  return (
    <section className="po-q po-section" id="quantum" aria-label="Quantum-durable payee proofs">
      <div className="po-wrap">
        <p className="po-eyebrow">Quantum-durable payee proofs</p>
        <Rise as="h2" text={'Who your agent paid, and why,\nstill provable after Q-day.'} className="po-h2" />
        <p className="po-base__lead">
          Concordium’s roadmap adds quantum-safe attestations of chain history (Jan 2027), so a quantum computer cannot rewrite the past. PayOnce does the same today for what an agent payment depends on. Payment records are kept for years; a quantum computer could forge the signatures behind them. It cannot make this record agree with a rewritten history.
        </p>
        <ol className="po-q__grid">
          {QUANTUM_POINTS.map((p) => <li key={p.k}><b>{p.k}</b><span>{p.t}</span></li>)}
        </ol>
        <div className="po-q__foot">
          <Link to="/app/proof/quantum" className="po-btn po-btn--solid" data-testid="quantum-cta">Verify a real payment · try the Q-day switch</Link>
          <small>Not claimed: quantum-safe payments. Concordium accounts sign with Ed25519; that migration is Concordium’s.</small>
        </div>
      </div>
    </section>
  )
}
