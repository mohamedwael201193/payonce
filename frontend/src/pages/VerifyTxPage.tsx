// /verify/:tx — re-derive a payment's PCR1 receipt hash in this browser from public chain data (Concordium
// wallet-proxy), then compare it with the hash its on-chain anchor carries. No PayOnce endpoint is read.
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { decodePcr1, findAnchor, fromWalletProxy, receiptHash, walletProxyStatus, ANCHOR_ACCOUNT, type ChainReceipt } from '../app/chainReceipt'

type Row = { label: string; ok: boolean | null; detail: string }
type State = { busy: boolean; rows: Row[]; receipt: ChainReceipt | null; hash: string | null; anchor: string | null; error: string | null }
const ex = (tx: string) => `https://ccdexplorer.io/testnet/transaction/${tx}`

export function VerifyTxPage() {
  const { tx = '' } = useParams()
  const [params] = useSearchParams()
  const t = tx.toLowerCase()
  const [s, setS] = useState<State>({ busy: true, rows: [], receipt: null, hash: null, anchor: null, error: null })
  useEffect(() => {
    document.title = 'Verify a payment · PayOnce'
    let live = true
    void (async () => {
      if (!/^[0-9a-f]{64}$/.test(t)) { setS((p) => ({ ...p, busy: false, error: 'That is not a transaction hash.' })); return }
      const rows: Row[] = []
      try {
        const ws = await walletProxyStatus(t)
        const r = fromWalletProxy(ws, t)
        rows.push({ label: 'Payment is finalized and succeeded on Concordium testnet', ok: !!r, detail: r ? `block ${r.block_hash.slice(0, 12)}…` : `status ${ws.status ?? '?'} / ${ws.outcome ?? '?'}` })
        const h = r ? await receiptHash(r) : null
        if (r) {
          rows.push({ label: 'Receipt hash re-derived in this browser', ok: true, detail: h ?? '' })
          rows.push({ label: 'Fee paid by', ok: true, detail: r.sponsor ? `sponsor ${r.sponsor.slice(0, 8)}… (the payer paid no fee)` : 'the sender' })
          if (r.kind === 'contract') rows.push({ label: 'The contract kept nothing (paid out in the same transaction)', ok: r.held_micro === '0', detail: `${r.amount_micro} µCCD in, ${r.held_micro} µCCD kept` })
        }
        const a = await findAnchor(t, params.get('a'))
        if (!a) rows.push({ label: 'On-chain anchor for this receipt', ok: false, detail: 'no PCR1 anchor found for this payment' })
        else {
          const as = await walletProxyStatus(a.anchor_tx)
          const d = decodePcr1(as.registeredData)
          rows.push({ label: 'Anchor is a finalized PCR1 record from the PayOnce anchor account', ok: as.status === 'finalized' && !!d && as.sender === ANCHOR_ACCOUNT, detail: `${a.how}` })
          rows.push({ label: 'Anchor names this payment', ok: d?.payment_tx === t, detail: d ? `${d.payment_tx.slice(0, 12)}…` : '-' })
          rows.push({ label: 'Re-derived hash equals the anchored hash', ok: !!h && d?.receipt_hash === h, detail: d ? `anchored ${d.receipt_hash.slice(0, 16)}…` : '-' })
          if (d?.prev_anchor_tx) rows.push({ label: 'Previous receipt anchor', ok: null, detail: d.prev_anchor_tx })
        }
        if (live) setS({ busy: false, rows, receipt: r, hash: h, anchor: a?.anchor_tx ?? null, error: null })
      } catch (e) { if (live) setS({ busy: false, rows, receipt: null, hash: null, anchor: null, error: `The public chain service did not answer${(e as Error)?.message ? ` (${(e as Error).message})` : ''}. Try again.` }) }
    })()
    return () => { live = false }
  }, [t, params])
  const allOk = !s.busy && s.rows.length > 0 && s.rows.every((r) => r.ok !== false)
  return (
    <main className="mx-auto max-w-[860px] px-5 py-10 text-[#11151c]" style={{ background: '#fff', minHeight: '100vh' }} data-testid="verify-tx">
      <p className="text-sm"><Link to="/app/proof/break" className="underline">PayOnce</Link> · verify a payment</p>
      <h1 className="mt-2 text-2xl font-semibold">Re-derive this payment’s receipt from the chain</h1>
      <p className="mt-2 text-[15px] text-[#3a4250]">Your browser reads the payment from Concordium’s public wallet-proxy, rebuilds the PCR1 receipt, hashes it with SHA-256, and compares it with the hash written on chain. Nothing here is read from PayOnce.</p>
      <p className="mt-3 font-mono text-[13px] break-all">tx <a className="underline" href={ex(t)} target="_blank" rel="noreferrer">{t}</a></p>
      {s.busy ? <p className="mt-6" aria-busy="true">Reading the chain…</p> : null}
      {s.error ? <p className="mt-6 rounded border border-[#b42318] p-3 text-[#8a1c12]" role="alert">{s.error}</p> : null}
      {!s.busy && s.rows.length ? (
        <>
          <p className={`mt-6 inline-block rounded px-3 py-1 text-sm font-semibold ${allOk ? 'bg-[#e7f6ec] text-[#14532d]' : 'bg-[#fdecea] text-[#8a1c12]'}`} data-testid="verify-verdict">{allOk ? 'VERIFIED FROM CHAIN' : 'DOES NOT VERIFY'}</p>
          <ol className="mt-4 divide-y divide-[#e3e6ec] rounded border border-[#e3e6ec]">
            {s.rows.map((r, i) => (
              <li key={i} className="flex flex-wrap gap-3 p-3 text-[14px]">
                <span className="w-12 font-semibold" style={{ color: r.ok === false ? '#b42318' : r.ok ? '#15803d' : '#3a4250' }}>{r.ok === false ? 'FAIL' : r.ok ? 'ok' : 'info'}</span>
                <span className="flex-1 min-w-[220px]">{r.label}</span>
                <span className="font-mono text-[12px] break-all text-[#3a4250] md:max-w-[340px]">{/^[0-9a-f]{64}$/.test(r.detail) ? <a className="underline" href={ex(r.detail)} target="_blank" rel="noreferrer">{r.detail.slice(0, 16)}…</a> : r.detail}</span>
              </li>
            ))}
          </ol>
          {s.anchor ? <p className="mt-3 text-sm">Anchor transaction: <a className="underline font-mono" href={ex(s.anchor)} target="_blank" rel="noreferrer">{s.anchor.slice(0, 16)}…</a></p> : null}
          {s.receipt ? <details className="mt-4"><summary className="cursor-pointer text-sm">The receipt your browser built (canonical JSON, hashed with SHA-256)</summary><pre className="mt-2 overflow-auto rounded bg-[#f4f6fa] p-3 text-[12px]">{JSON.stringify(s.receipt, null, 2)}</pre></details> : null}
          <p className="mt-4 text-sm">Same check from a terminal: <code className="font-mono">npx payonce-pq-verify demo</code>. Post-quantum signed record of this payment: <Link className="underline" to={`/app/proof/quantum?tx=${t}`}>check it in your browser</Link>.</p>
        </>
      ) : null}
    </main>
  )
}
export default VerifyTxPage
