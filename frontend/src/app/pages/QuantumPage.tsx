// /app/proof/quantum: quantum-durable payee proofs. A real PayOnce payment record, verified in the browser with two
// post-quantum signature families, plus a Q-day switch that shows what still stands when Ed25519 and discrete-log ZK fall.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { walletApi } from '../../wallet/api'
import { useDocumentTitle } from '../hooks'
import { Card, CopyButton, PageHeader, Skeleton } from '../ui'
import { survives, verifyInBrowser, walletProxyStatus, type PqKey, type PqReceipt, type PqRow } from '../pq'

const EXPLORER = 'https://ccdexplorer.io/testnet/'
const DEVMO_PAY = '15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc'
const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`

function Row({ row, qday }: { row: PqRow; qday: boolean }) {
  const gone = qday && !survives(row)
  const state = gone ? 'gone' : row.ok ? 'ok' : 'fail'
  return (
    <li className={`po-pq__row is-${state}`} data-testid={`pq-row-${row.id}`} data-state={state}>
      <span className="po-pq__mark" aria-hidden>{state === 'ok' ? '✓' : state === 'fail' ? '✕' : '–'}</span>
      <span className="po-pq__label">{row.label}</span>
      <span className="po-pq__rests">{row.rests.join(' + ')}{gone ? ' · broken after Q-day' : ''}</span>
    </li>
  )
}

export function QuantumPage() {
  useDocumentTitle('Quantum-durable payee proofs')
  const [qday, setQday] = useState(false)
  const [tampered, setTampered] = useState(false)
  const key = useQuery({ queryKey: ['pq-key'], queryFn: () => walletApi<PqKey>('/api/pq/key'), staleTime: 3_600_000 })
  const list = useQuery({ queryKey: ['pq-receipts'], queryFn: () => walletApi<{ items: { tx: string; name: string | null; verdict: string }[] }>('/api/pq/receipts'), staleTime: 60_000 })
  const tx = list.data?.items.find((i) => i.tx === DEVMO_PAY)?.tx ?? list.data?.items[0]?.tx ?? null
  const rc = useQuery({ queryKey: ['pq-receipt', tx], enabled: !!tx, queryFn: () => walletApi<PqReceipt>(`/api/pq/receipt/${tx}`), staleTime: 3_600_000 })
  const rows = useQuery({
    queryKey: ['pq-verify', tx, tampered, !!key.data, !!rc.data],
    enabled: !!rc.data && !!key.data,
    queryFn: () => {
      const r = structuredClone(rc.data!)
      if (tampered) r.record.payment.payee = r.record.payment.payer
      return verifyInBrowser(r, key.data!, walletProxyStatus)
    },
  })
  const rec = rc.data?.record
  const command = `node api/scripts/verify-pq-receipt.mjs --tx ${tx ?? '<payment tx>'} --q-day`
  const kept = rows.data?.filter(survives) ?? []
  return (
    <div className="flex flex-col gap-6 po-pq">
      <PageHeader
        title="Payee proofs that outlive Q-day"
        lead="Concordium plans quantum-safe attestations of its chain history (roadmap: PQC Attestation Layer, Jan 2027). PayOnce applies the same idea today to the part of history an agent payment depends on: every payment record is pinned to its blocks and signed with two post-quantum signature families."
      />
      <Card className="flex flex-col gap-3" aria-labelledby="pq-why">
        <h2 id="pq-why" className="text-2xl font-medium tracking-[-0.01em] text-po-ink">Why a payment record needs this</h2>
        <p className="text-[15px] text-po-grey">An agent paid a company. Years later someone disputes it: was this the right payee, and did the business really prove its name? AML records are kept 5–10 years. A large quantum computer could forge Ed25519 signatures and discrete-log proofs, so an attacker could fabricate a &ldquo;different history&rdquo; of who was bound and who was paid (harvest now, forge later). A record signed with ML-DSA-65 and SLH-DSA, and pinned to the original block hashes, cannot be made to agree with a rewritten history.</p>
        <p className="text-[13px] text-po-grey" data-testid="pq-limits">Not claimed: quantum-safe payments. The payment and the binding are Ed25519 transactions and the identity proof is discrete-log ZK; that migration is Concordium&apos;s. PayOnce is one signer, not validator consensus.</p>
      </Card>

      <Card className="flex flex-col gap-4" aria-labelledby="pq-live">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="pq-live" className="text-2xl font-medium tracking-[-0.01em] text-po-ink">A real payment, verified in your browser</h2>
          <div className="po-btn-row">
            <button type="button" className={`po-pq__switch ${qday ? 'is-on' : ''}`} aria-pressed={qday} onClick={() => setQday((v) => !v)} data-testid="pq-qday">
              <i aria-hidden /> Q-day: {qday ? 'on' : 'off'}
            </button>
            <button type="button" className="po-pq__switch" aria-pressed={tampered} onClick={() => setTampered((v) => !v)} data-testid="pq-tamper">
              {tampered ? 'Undo the edit' : 'Change the payee in the record'}
            </button>
          </div>
        </div>
        {!rec ? (list.isError || rc.isError ? <p className="text-[15px] text-po-grey">The API did not answer. Try again in a minute.</p> : list.data && !tx ? <p className="text-[15px] text-po-grey">No receipts yet.</p> : <Skeleton className="h-40" />) : (
          <>
            <dl className="po-pq__facts">
              <div><dt>Paid</dt><dd>{(Number(rec.payment.amount_micro) / 1e6).toString()} CCD on {rec.payment.book}</dd></div>
              <div><dt>To</dt><dd>{rec.verdict.verified_name ?? 'a verified payee'}{rec.verdict.verified_country ? ` (${rec.verdict.verified_country})` : ''} · {rec.verdict.identity_kind ?? ''}</dd></div>
              <div><dt>Verdict the agent acted on</dt><dd>{rec.verdict.verdict === 'MATCH' ? 'Match' : rec.verdict.verdict} ({rec.verdict.source === 'at_payment' ? 'at payment time' : 'at attestation'})</dd></div>
              {rec.history_pins.map((p) => (
                <div key={p.of}><dt>{p.of === 'payment' ? 'Payment block' : p.of === 'payee_binding' ? 'Payee binding block' : p.of.replace('_', ' ')}</dt><dd><a href={`${EXPLORER}transaction/${p.tx}`} target="_blank" rel="noreferrer" className="po-mono underline">{short(p.tx)} · View on CCDExplorer</a> · block <span className="po-mono">{short(p.block_hash)}</span></dd></div>
              ))}
              <div><dt>Ledger slot</dt><dd className="po-mono">seq {rc.data!.ledger.seq}</dd></div>
            </dl>
            {rows.data ? (
              <>
                <ul className="po-pq__rows" aria-live="polite">{rows.data.map((r) => <Row key={r.id} row={r} qday={qday} />)}</ul>
                <p className="text-[15px] text-po-ink" data-testid="pq-summary">
                  {tampered
                    ? 'The edited record no longer matches what was signed: the post-quantum signatures still verify, but over a different hash, so the record is rejected.'
                    : qday
                      ? `With Ed25519 and discrete-log proofs assumed broken, ${kept.length} checks still stand on SHA-256, ML-DSA and SLH-DSA alone${kept.every((r) => r.ok) ? ', and all of them pass' : ''}: this payment, its payee, amount and verdict, and the blocks they were read from, are still provable.`
                      : 'Every check passes today. Turn on Q-day to see which ones a quantum computer would take away.'}
                </p>
              </>
            ) : <Skeleton className="h-40" />}
          </>
        )}
      </Card>

      <Card className="flex flex-col gap-3" aria-labelledby="pq-cli">
        <h2 id="pq-cli" className="text-2xl font-medium tracking-[-0.01em] text-po-ink">Check it without us</h2>
        <pre className="overflow-x-auto rounded-[10px] bg-po-ink p-4 font-mono text-[13px] leading-relaxed text-po-paper">{command}</pre>
        <div><CopyButton value={command} label="command" /></div>
        <p className="text-[15px] text-po-grey">Keys: <a className="underline" href="https://payonce-api-n98a.onrender.com/api/pq/key" target="_blank" rel="noreferrer">/api/pq/key</a> (ML-DSA-65 and SLH-DSA-SHA2-128f, pinned in VERIFY.md). Every PayOnce dashboard payment gets a receipt automatically; the record is also a link in the hash-chained verdict ledger, whose head is anchored on Concordium.</p>
        <p className="text-[13px] text-po-grey">Sources: <a className="underline" href="https://www.concordium.com/roadmap" target="_blank" rel="noreferrer">Concordium roadmap</a> · <a className="underline" href="https://youtu.be/NGkM5ZhC3Uk?t=1348" target="_blank" rel="noreferrer">CTO AMA, 26 Nov 2026 (22:28)</a> · <a className="underline" href="https://docs.concordium.com/governance/bluepaper/concordium-bluepaper.pdf" target="_blank" rel="noreferrer">Cryptographic Bluepaper</a> (hash-based backup signatures).</p>
      </Card>
    </div>
  )
}
