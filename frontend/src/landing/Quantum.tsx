// Landing: the PayOnce PQ Bridge, an application-level PQC attestation layer for Concordium until its native layer
// ships (Jan 2027). Copy states only what ships; payments keep Concordium's Ed25519 signatures.
import { Link } from 'react-router-dom'
import { BridgeFigure } from '../figures/Hairline'
import { Rise } from './bits'
import { KEY_ANCHOR_TX } from './Strip'

const EXPLORER = 'https://ccdexplorer.io/testnet/transaction/'
const BIND_TX = 'ead9f5826cf0ab8b424f2ac2ae52e6b30db521a0d5fb0f608c40eb146d2b9f19'

export const QUANTUM_POINTS = [
  { k: 'Payments', t: 'Every payment record is pinned to its Concordium blocks and signed with ML-DSA-65 (FIPS 204) and SLH-DSA (FIPS 205).' },
  { k: 'Payee keys', t: 'A payee binds its own post-quantum key; its wallet co-signs and the hash is anchored on chain. Agents can refuse payees without one.' },
  { k: 'Checked anywhere', t: 'Your browser, an npm CLI or an MCP tool verifies both signatures and re-reads the blocks. No PayOnce server in the trust path.' },
]

export function Quantum() {
  return (
    <section className="po-q po-section" id="quantum" aria-label="PayOnce PQ Bridge">
      <div className="po-wrap">
        <div className="po-q__top">
          <div>
            <p className="po-eyebrow">PayOnce PQ Bridge · until Concordium’s native layer ships</p>
            <Rise as="h2" text={'Proof of who was paid,\nafter Q-day.'} className="po-h2 po-q__h" />
            <p className="po-base__lead">
              Concordium says quantum readiness is a collective responsibility, and targets its PQC Attestation Layer for January 2027. This is our share of it, now: the PQ Bridge attests, at the application level, what an agent payment depends on: payee bindings, payments and the verdict ledger. It works alongside Ed25519 transaction signatures and consensus.
            </p>
          </div>
          <div className="po-q__fig"><BridgeFigure /></div>
        </div>
        <ol className="po-q__grid">
          {QUANTUM_POINTS.map((p) => <li key={p.k}><b>{p.k}</b><span>{p.t}</span></li>)}
        </ol>
        <div className="po-q__foot">
          <Link to="/app/proof/quantum" className="po-btn po-btn--solid po-q__cta" data-testid="quantum-cta">Try the Q-day switch</Link>
          <small>Live on testnet: keys anchored in <a href={EXPLORER + KEY_ANCHOR_TX} target="_blank" rel="noreferrer">{KEY_ANCHOR_TX.slice(0, 10)}…</a>, a payee key binding in <a href={EXPLORER + BIND_TX} target="_blank" rel="noreferrer">{BIND_TX.slice(0, 10)}…</a>. Scope: the post-quantum signature covers the record; Concordium accounts sign with Ed25519.</small>
        </div>
      </div>
    </section>
  )
}
