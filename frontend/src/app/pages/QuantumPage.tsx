// /app/proof/quantum: the PayOnce PQ Bridge, an application-level post-quantum attestation layer for Concordium until
// Concordium's native PQC Attestation Layer ships (roadmap: Jan 2027). A real payment record is verified in the
// browser with two post-quantum signature families; the Q-day switch shows what still stands when Ed25519 and
// discrete-log ZK fall; the tamper switch shows a rejected record. Never claims quantum-safe payments.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { walletApi } from '../../wallet/api'
import { useDocumentTitle } from '../hooks'
import { CopyButton, Skeleton } from '../ui'
import { survives, verifyInBrowser, walletProxyStatus, paymentAmountLabel, payeeHeading, type PqKey, type PqReceipt, type PqRow } from '../pq'
import { BridgeFigure, StatTiles } from '../../figures/Hairline'

const EXPLORER = 'https://ccdexplorer.io/testnet/transaction/'
const API = 'https://payonce-api-n98a.onrender.com'
const DEVMO_PAY = '15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc'
const DEVMO = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue'
export const KEY_ANCHOR_TX = '498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984'
const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`
export const PQ_HOOK = 'Quantum computers will break today’s signatures. This payment proof still holds.'

/** Plain words first; the cryptography is the secondary line. */
export const PLAIN: Record<string, { t: string; c: string }> = {
  record: { t: 'The record has not changed since it was signed', c: 'SHA-256 hash' },
  message: { t: 'The signature covers this payment, its ledger slot and both blocks', c: 'SHA-256 · PVOPQ2 message' },
  ml: { t: 'Post-quantum signature #1 checks out', c: 'ML-DSA-65 · NIST FIPS 204 · lattice' },
  slh: { t: 'Post-quantum signature #2 checks out', c: 'SLH-DSA-SHA2-128f · NIST FIPS 205 · hash-based' },
  'pin-pay': { t: 'The payment is still in its original block', c: 'Concordium history, re-read now' },
  'pin-bind': { t: 'The payee’s own binding is still in its block', c: 'Concordium history, re-read now' },
  pay: { t: 'Chain today: same payment, payee and amount', c: 'Ed25519 + Concordium history · CCD or CIS-2 / EUDemo' },
  zk: { t: 'The business proved its legal name', c: 'Zero-knowledge proof · discrete log · SHA-256' },
}

type State = 'ok' | 'fail' | 'gone' | 'rejected'
export function pqRowTitle(id: string, st: State, fallback: string): string {
  if (st === 'rejected' && id === 'ml') return 'Post-quantum signature #1 does not match this record'
  if (st === 'rejected' && id === 'slh') return 'Post-quantum signature #2 does not match this record'
  return fallback
}
function stateOf(row: PqRow, qday: boolean, tampered: boolean): State {
  if (tampered && (row.id === 'ml' || row.id === 'slh')) return 'rejected'
  if (qday && !survives(row)) return 'gone'
  return row.ok ? 'ok' : 'fail'
}

function Row({ row, qday, tampered }: { row: PqRow; qday: boolean; tampered: boolean }) {
  const st = stateOf(row, qday, tampered)
  const p = PLAIN[row.id] ?? { t: row.label, c: row.rests.join(' + ') }
  const title = pqRowTitle(row.id, st, (row.id === 'zk' || row.id === 'pay') ? row.label : p.t)
  const note = st === 'gone' ? 'Broken on Q-day' : st === 'rejected' ? 'Signed a different hash: rejected' : st === 'fail' ? (row.id === 'record' ? 'Does not match: edited' : 'Failed') : qday ? 'Still holds on Q-day' : 'Holds today'
  return (
    <li className={`pq2-row is-${st}`} data-testid={`pq-row-${row.id}`} data-state={st}>
      <span className="pq2-row__mark" aria-hidden>
        <svg viewBox="0 0 20 20" width="20" height="20">{st === 'ok' ? <path d="M5 10.5l3.2 3.2L15 6.8" /> : st === 'gone' ? <path d="M5 10h10" /> : <path d="M6 6l8 8M14 6l-8 8" />}</svg>
      </span>
      <span className="pq2-row__text"><b>{title}</b><small>{p.c}</small></span>
      <span className="pq2-row__note">{note}</span>
    </li>
  )
}

function QdaySwitch({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <button type="button" className={`pq2-qday ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => set(!on)} data-testid="pq-qday">
      <span className="pq2-qday__track" aria-hidden><i /></span>
      <span className="pq2-qday__text"><b>{on ? 'Q-day: on' : 'Q-day: off'}</b><small>{on ? 'Simulated: a quantum computer breaks Ed25519 and discrete-log proofs' : 'Today. Press to simulate a large quantum computer'}</small></span>
    </button>
  )
}

export function QuantumPage() {
  useDocumentTitle('PayOnce PQ Bridge')
  const [params] = useSearchParams()
  const [qday, setQday] = useState(false)
  const [tampered, setTampered] = useState(false)
  const key = useQuery({ queryKey: ['pq-key'], queryFn: () => walletApi<PqKey>('/api/pq/key'), staleTime: 3_600_000 })
  const list = useQuery({ queryKey: ['pq-receipts'], queryFn: () => walletApi<{ items: { tx: string; name: string | null; verdict: string }[]; featured?: { tx: string } | null }>('/api/pq/receipts'), staleTime: 60_000 })
  const want = (params.get('tx') ?? '').toLowerCase()
  const wantRecord = (params.get('record') ?? '').toLowerCase()
  const wantSeq = (params.get('seq') ?? '').trim()
  const recordQ = /^[0-9a-f]{64}$/.test(wantRecord) ? wantRecord : null
  const seqQ = /^\d+$/.test(wantSeq) ? wantSeq : null
  const tx = (/^[0-9a-f]{64}$/.test(want) ? want : null) ?? list.data?.featured?.tx ?? list.data?.items.find((i) => i.verdict === 'MATCH' && i.name)?.tx ?? list.data?.items.find((i) => i.tx === DEVMO_PAY)?.tx ?? null
  const rc = useQuery({
    queryKey: ['pq-receipt', tx, recordQ, seqQ],
    enabled: !!tx,
    retry: 1,
    queryFn: () => {
      const q = recordQ ? `?record=${recordQ}` : seqQ ? `?seq=${seqQ}` : ''
      return walletApi<PqReceipt>(`/api/pq/receipt/${tx}${q}`)
    },
    staleTime: 3_600_000,
  })
  const bind = useQuery({ queryKey: ['pq-bind', DEVMO], retry: 0, queryFn: () => walletApi<{ pk_sha256: string; anchor: { tx_hash: string | null } | null; bound_at: string; ledger: { seq: number } | null }>(`/api/pq/payee/${DEVMO}`), staleTime: 600_000 })
  const xc = useQuery({ queryKey: ['xchain', DEVMO], retry: 0, queryFn: () => walletApi<{ addresses: Record<string, { address: string; anchor_tx: string | null }> }>(`/api/xchain/payee/${DEVMO}`), staleTime: 300_000 })
  const rows = useQuery({
    queryKey: ['pq-verify', tx, recordQ, seqQ, rc.data?.record_sha256, tampered, !!key.data, !!rc.data],
    enabled: !!rc.data && !!key.data,
    queryFn: () => {
      const r = structuredClone(rc.data!)
      if (tampered) r.record.payment.payee = r.record.payment.payer
      return verifyInBrowser(r, key.data!, walletProxyStatus)
    },
  })
  const rec = rc.data?.record
  const all = rows.data ?? []
  const kept = all.filter(survives)
  const holds = kept.every((r) => r.ok)
  const npx = `npx payonce-pq-verify@0.3.2 receipt --tx ${tx ?? '<payment tx>'} --q-day`
  const repo = `node api/scripts/verify-pq-receipt.mjs --tx ${tx ?? '<payment tx>'} --q-day`
  const amount = rec ? paymentAmountLabel(rec.payment) : '…'
  const who = rec ? payeeHeading(rec.verdict) : ''
  const priorHref = rc.data?.supersedes && tx ? `/app/proof/quantum?tx=${tx}&record=${rc.data.supersedes}` : null
  const laterHref = rc.data?.superseded_by && tx ? `/app/proof/quantum?tx=${tx}&record=${rc.data.superseded_by}` : null

  return (
    <div className={`pq2 ${qday ? 'is-qday' : ''} ${tampered ? 'is-tampered' : ''}`}>
      <header className="pq2-hook">
        <p className="pq2-eyebrow">PayOnce PQ Bridge · post-quantum attestations for Concordium</p>
        <h1 className="pq2-h1" data-testid="pq-hook">{PQ_HOOK}</h1>
        <p className="pq2-lead">A real PayOnce payment, checked right here in your browser. Flip Q-day to see what a quantum computer takes away and what it can’t.</p>
      </header>

      <section className="pq2-card" aria-labelledby="pq-live">
        <div className="pq2-card__top">
          <div>
            <h2 id="pq-live" className="pq2-h2">{rec ? (rec.verdict.verified_name ? <>{amount} paid to {who}</> : <>{amount} paid · {who}</>) : 'Loading a real payment…'}</h2>
            {rec ? <p className="pq2-sub">Payment <a href={EXPLORER + rec.payment.tx} target="_blank" rel="noreferrer" className="pq2-mono">{short(rec.payment.tx)}</a> · ledger seq {rc.data!.ledger.seq} · verdict {rec.verdict.verdict === 'MATCH' ? 'Match' : rec.verdict.verdict}</p> : null}
            {laterHref ? <p className="pq2-sub" data-testid="pq-superseded">This record was superseded by a later record · <Link to={laterHref}>open the current record</Link></p> : null}
            {priorHref && !laterHref ? <p className="pq2-sub" data-testid="pq-supersedes">This record supersedes an earlier record · <Link to={priorHref}>open the earlier record</Link></p> : null}
          </div>
          <div className="pq2-controls">
            <QdaySwitch on={qday} set={setQday} />
            <button type="button" className={`pq2-tamper ${tampered ? 'is-on' : ''}`} aria-pressed={tampered} onClick={() => setTampered((v) => !v)} data-testid="pq-tamper">
              {tampered ? 'Undo the edit' : 'Tamper: change the payee'}
            </button>
          </div>
        </div>

        {tampered && rows.data ? (
          <div className="pq2-banner pq2-banner--bad" role="alert" data-testid="pq-rejected">
            <b>RECORD REJECTED</b>
            <span>Someone changed the payee inside the record. Both post-quantum signatures still verify, but over the original hash, so they no longer vouch for this record.</span>
          </div>
        ) : qday && rows.data ? (
          <div className={`pq2-banner ${holds ? 'pq2-banner--ok' : 'pq2-banner--bad'}`} role="status" data-testid="pq-summary">
            <b>{kept.length} of {all.length} checks survive Q-day{holds ? ': the record still holds' : ''}</b>
            <span>What is left rests only on SHA-256, ML-DSA and SLH-DSA: this payment, its payee, amount and verdict, and the blocks they were read from.</span>
          </div>
        ) : rows.data ? (
          <div className="pq2-banner pq2-banner--quiet" role="status" data-testid="pq-summary">
            <b>All {all.filter((r) => r.ok).length} of {all.length} checks pass today.</b>
            <span>Turn on Q-day to see which ones a quantum computer would break.</span>
          </div>
        ) : null}

        {!rec ? (list.isError || rc.isError ? <p className="pq2-sub">The API did not answer. Try again in a minute.</p> : list.data && !tx ? <p className="pq2-sub">No receipts yet.</p> : <Skeleton className="h-64" />) : rows.data ? (
          <ul className="pq2-rows" aria-live="polite">{rows.data.map((r) => <Row key={r.id} row={r} qday={qday} tampered={tampered} />)}</ul>
        ) : <Skeleton className="h-64" />}

        {rec ? (
          <dl className="pq2-pins">
            {rec.history_pins.map((p) => (
              <div key={p.of}><dt>{p.of === 'payment' ? 'Payment' : p.of === 'payee_binding' ? 'Payee binding' : p.of.replace('_', ' ')}</dt><dd><a href={EXPLORER + p.tx} target="_blank" rel="noreferrer" className="pq2-mono">{short(p.tx)}</a> in block <span className="pq2-mono">{short(p.block_hash)}</span></dd></div>
            ))}
          </dl>
        ) : null}
        <p className="pq2-caveat" data-testid="pq-limits">Scope: the post-quantum signature covers the record of who was paid, and why. It sits alongside Concordium's Ed25519 transaction and consensus signatures and the discrete-log ZK identity proof, as an application-level record signed by PayOnce.</p>
      </section>

      <section className="pq2-bridge" aria-labelledby="pq-what">
        <div className="pq2-bridge__fig"><BridgeFigure /></div>
        <div className="pq2-bridge__copy">
          <h2 id="pq-what" className="pq2-h2">What the PayOnce PQ Bridge adds</h2>
          <p>Concordium calls quantum readiness a “collective responsibility” and targets its PQC Attestation Layer for January 2027. Until it ships, PayOnce does its part: it signs its evidence with two NIST post-quantum signature families and anchors the hashes on chain:</p>
          <ul className="pq2-list">
            <li><b>Payments</b> · every PayOnce payment gets a record when it finalizes, pinned to its blocks, signed with ML-DSA-65 and SLH-DSA.</li>
            <li><b>Payee keys</b> · a payee can bind its own ML-DSA-65 key; its wallet signs too, and the hash is anchored on chain.</li>
            <li><b>Ledger head</b> · the hash-chained verdict ledger is co-signed with both families.</li>
            <li><b>Agent rule</b> · <code>require_pq=1</code> makes a check not payable unless the payee bound a PQ key.</li>
          </ul>
          <p className="pq2-caveat">It works alongside Ed25519 transaction signatures and consensus. When the native layer ships, the verifier adds its validator attestations as a second witness; nothing here needs to change.</p>
        </div>
      </section>

      <StatTiles items={[
        { k: 'Key anchor', v: 'PVOK1', sub: <a href={EXPLORER + KEY_ANCHOR_TX} target="_blank" rel="noreferrer">{short(KEY_ANCHOR_TX)}</a>, tone: 'ok' },
        { k: 'Payee PQ binding', v: bind.data ? 'devmo' : '—', sub: bind.data?.anchor?.tx_hash ? <a href={EXPLORER + bind.data.anchor.tx_hash} target="_blank" rel="noreferrer">{short(bind.data.anchor.tx_hash)}</a> : 'PVOPB1', tone: 'accent' },
        { k: 'Receipts', v: list.data ? String(list.data.items.length) : '…', sub: 'latest payments, PQ-signed' },
        { k: 'Q-day survivors', v: rows.data ? `${kept.length}/${all.length}` : '…', sub: 'checks on SHA-256 + PQ only', tone: 'ok' },
      ]} />

      <section className="pq2-xc" aria-labelledby="pq-xc" data-testid="pq-xchain">
        <h2 id="pq-xc" className="pq2-h2">Same payee, another chain (optional)</h2>
        <p className="pq2-sub">An agent that pays this business on Base or Solana can first check that the foreign address belongs to the Concordium payee whose name was verified. The binding is signed by both keys, the foreign key and the Concordium wallet, and its hash is anchored on Concordium. It binds two identities; it does not move funds between chains.</p>
        <dl className="pq2-xc__list">
          {(['evm', 'solana'] as const).map((c) => {
            const b = xc.data?.addresses?.[c]
            return (
              <div key={c}>
                <dt>{c === 'evm' ? 'EVM (EIP-191)' : 'Solana (ed25519)'}</dt>
                <dd>{b ? <><span className="pq2-mono">{short(b.address)}</span>{b.anchor_tx ? <> · anchored in <a href={EXPLORER + b.anchor_tx} target="_blank" rel="noreferrer" className="pq2-mono">{short(b.anchor_tx)}</a></> : null}</> : xc.isLoading ? '…' : 'not bound'}</dd>
              </div>
            )
          })}
        </dl>
        <pre className="pq2-pre">{`node api/scripts/verify-xchain.mjs ${DEVMO} evm   # 4/4`}</pre>
      </section>

      <section className="pq2-cli" aria-labelledby="pq-cli">
        <h2 id="pq-cli" className="pq2-h2">Check it without us</h2>
        <pre className="pq2-pre">{npx}</pre>
        <div className="pq2-row-btns"><CopyButton value={npx} label="command" /></div>
        <p className="pq2-sub">From the repo: <code className="pq2-mono">{repo}</code>. Agents: the MCP tool <code>verify_pq_receipt</code> (hosted <code>/mcp</code>, or locally with <code>payonce-pq-mcp</code>). Keys: <a href={`${API}/api/pq/key`} target="_blank" rel="noreferrer">/api/pq/key</a>, both fingerprints anchored in <a href={EXPLORER + KEY_ANCHOR_TX} target="_blank" rel="noreferrer" className="pq2-mono">{short(KEY_ANCHOR_TX)}</a>. Spec: <a href="https://github.com/mohamedwael201193/payonce/blob/main/PQ_SPEC.md" target="_blank" rel="noreferrer">PQ_SPEC.md</a>.</p>
        <p className="pq2-caveat">Sources: <a href="https://www.concordium.com/roadmap" target="_blank" rel="noreferrer">Concordium roadmap</a> · <a href="https://youtu.be/NGkM5ZhC3Uk?t=1348" target="_blank" rel="noreferrer">CTO AMA, 26 Nov 2026 (22:28)</a> · <a href="https://docs.concordium.com/governance/bluepaper/concordium-bluepaper.pdf" target="_blank" rel="noreferrer">Cryptographic Bluepaper</a>.</p>
      </section>
    </div>
  )
}
