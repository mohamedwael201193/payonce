// Overview card: how many PayOnce receipts carry a post-quantum signature (live from /api/pq/receipts),
// plus a real in-browser verification of the newest one.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { survives } from '../app/pq'
import { usePqVerify, usePqReceipts } from '../app/PqSignature'

export function PqCard() {
  const list = usePqReceipts()
  const items = list.data?.items ?? []
  const newest = items[0]?.tx ?? null
  const [asked, setAsked] = useState(false)
  const v = usePqVerify(asked && newest ? [newest] : [])
  const rows = v.rows.data ?? []
  const kept = rows.filter(survives)
  const ok = kept.length > 0 && kept.every((r) => r.ok)
  return (
    <section className="sx-card pqc" aria-labelledby="pqc-h" data-testid="pq-card">
      <div className="pqc__icon" aria-hidden><ShieldCheck size={26} /></div>
      <div className="pqc__body">
        <p className="pqc__k">Post-quantum signed receipts</p>
        <h2 id="pqc-h" className="pqc__n">{list.data ? items.length : '…'} <small>receipts signed post-quantum</small></h2>
        <p className="pqc__s">Each PayOnce verdict receipt gets a post-quantum signature (ML-DSA-65 + SLH-DSA), anchored on Concordium. Verify it in your browser, with the npm package <code>payonce-pq-verify</code> or the MCP server.</p>
        <div className="pqc__acts">
          {newest ? <button type="button" className="sx-cta" onClick={() => setAsked(true)} data-testid="pq-card-verify">{asked && rows.length ? (ok ? `Newest receipt: PQ signature ✓ (${kept.length}/${kept.length})` : 'Newest receipt: check failed') : asked ? 'Verifying…' : 'Verify the newest PQ signature'}</button> : null}
          <Link className="sx-link" to="/app/proof/quantum">Open the PQ Bridge</Link>
        </div>
      </div>
    </section>
  )
}
