// Interactive Quantum chapter: lists real PQ receipts from /api/pq/receipts and verifies the chosen one
// in this browser (ML-DSA-65 + SLH-DSA) with verifyInBrowser. Nothing canned.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { survives } from '../app/pq'
import { usePqReceipts, usePqVerify } from '../app/PqSignature'
import { TourReceipt, TxLink } from './TourReceipt'

export function PqTourVerify() {
  const list = usePqReceipts()
  const items = (list.data?.items ?? []).slice(0, 4)
  const [pick, setPick] = useState<string | null>(null)
  const tx = pick ?? items[0]?.tx ?? null
  const [asked, setAsked] = useState(false)
  const v = usePqVerify(tx ? [tx] : [])
  const rows = asked ? v.rows.data ?? [] : []
  const kept = rows.filter(survives)
  const ok = kept.length > 0 && kept.every((r) => r.ok)
  const cur = items.find((x) => x.tx === tx)
  return (
    <div className="tt-pair">
    <div className="ttpq" data-testid="try-pq">
      <p className="tt-k">Real post-quantum receipts, live from the API</p>
      {list.isLoading ? <p className="tt-wait">Loading the PQ receipts…</p> : null}
      {list.isError ? <p className="tt-wait">The PQ receipts did not load. <Link to="/app/proof/quantum">Open the PQ Bridge</Link></p> : null}
      <div className="tt-chips" role="group" aria-label="Pick a PQ receipt">
        {items.map((i) => (
          <button key={i.tx} type="button" className={`ttpq-chip${tx === i.tx ? ' is-on' : ''}`} onClick={() => { setPick(i.tx); setAsked(false) }}>
            {i.name ?? 'Receipt'} · seq {i.seq}
          </button>
        ))}
      </div>
      <div className="ttpq__act">
        <button type="button" className="sx-cta" disabled={!tx} onClick={() => setAsked(true)} data-testid="try-pq-verify"><ShieldCheck size={16} aria-hidden /> Verify this PQ signature</button>
        {tx ? <Link className="sx-link" to={`/app/proof/quantum?tx=${tx}`}>Open in the PQ Bridge</Link> : null}
      </div>
      {asked ? (
        <div className={`ttpq__res ${rows.length ? (ok ? 'is-ok' : 'is-bad') : ''}`} role="status" aria-live="polite">
          {!rows.length ? 'Verifying the ML-DSA-65 and SLH-DSA signatures in your browser…' : ok
            ? `PQ signature ✓ ${kept.length} of ${kept.length} post-quantum checks pass, verified in your browser.`
            : 'A post-quantum check did not pass. Open the PQ Bridge for every row.'}
          {rows.length ? (
            <ul className="ttpq__rows">{rows.map((r) => <li key={r.id} className={r.ok ? 'is-ok' : 'is-bad'}>{r.ok ? '✓' : '✗'} {r.label}</li>)}</ul>
          ) : null}
        </div>
      ) : null}
    </div>
    <TourReceipt id={`${tx}-${ok}`} ready={asked && rows.length > 0} tone={ok ? 'pq' : 'bad'} stamp={ok ? 'PQ VERIFIED' : 'CHECK FAILED'} title="Post-quantum payment record" rows={[
      { k: 'Payee', v: cur?.name ?? '…' },
      { k: 'Verdict', v: cur?.verdict === 'MATCH' ? 'Match' : cur?.verdict ?? '…', tone: 'ok' },
      { k: 'Ledger seq', v: cur?.seq ?? '…' },
      { k: 'Payment tx', v: tx ? <TxLink hash={tx} /> : '…' },
      { k: 'ML-DSA-65', v: ok ? 'verified here ✓' : 'press Verify', tone: 'sig' },
      { k: 'SLH-DSA', v: ok ? 'verified here ✓' : 'press Verify', tone: 'sig' },
    ]} />
    </div>
  )
}
