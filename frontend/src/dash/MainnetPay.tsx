// Pay a mainnet invoice from your own Concordium Wallet: check the payee, acknowledge the Match, pay once.
// The API builds each transaction (GET /api/mainnet/pay/tx); the wallet shows it decoded, signs it, pays the fee and sends it.
import { useEffect, useState } from 'react'
import { GENESIS } from '../net/network'
import type { UpdateTx, WalletSession } from '../wallet/types'

const API = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''
type PayTx = {
  payer: string; payable_id: number
  check: { verdict: string; payable: boolean; verified_name: string | null; evidence_hash: string; reasons: string[]; book_version: number | null }
  acknowledged: boolean; acknowledge: UpdateTx | null; pay: UpdateTx | null
  payable: { status?: { tag?: string } } | null
}
type Sent = { label: string; hash: string; outcome?: string | null; reject?: string | null }
const ccdscan = (h: string) => `https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=${h}`
const short = (s: string) => `${s.slice(0, 8)}…${s.slice(-6)}`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function finalOutcome(hash: string): Promise<{ outcome: string | null; reject: string | null }> {
  for (let i = 0; i < 45; i++) {
    try {
      const r = await fetch(`${API}/api/mainnet/tx/${hash}`)
      if (r.ok) { const b = await r.json(); if (b.status === 'finalized') return { outcome: b.outcome ?? null, reject: b.reject?.message ?? null } }
    } catch { /* read again */ }
    await sleep(4000)
  }
  return { outcome: null, reject: null }
}

function PayFlow({ payableId, invoiceUrl }: { payableId: number; invoiceUrl: string }) {
  const [session, setSession] = useState<WalletSession | null>(null)
  const [chainOk, setChainOk] = useState<boolean | null>(null)
  const [name, setName] = useState('')
  const [tx, setTx] = useState<PayTx | null>(null)
  const [sent, setSent] = useState<Sent[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const connect = async () => {
    setErr(null); setBusy('connect')
    try {
      const w = await import('../wallet/browser')
      const s = await w.connectBrowserWallet()
      const g = await w.selectedChainGenesis()
      setSession(s); setChainOk(g ? g === GENESIS.mainnet : null)
    } catch (e) { setErr(String((e as Error)?.message ?? e)) } finally { setBusy(null) }
  }
  const check = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!session) return
    setErr(null); setBusy('check')
    try {
      const q = new URLSearchParams({ payer: session.account, name: name.trim(), payable_id: String(payableId) })
      const r = await fetch(`${API}/api/mainnet/pay/tx?${q}`)
      const b = await r.json()
      if (!r.ok) throw new Error(b?.message ?? `HTTP ${r.status}`)
      setTx(b)
    } catch (e2) { setErr(String((e2 as Error)?.message ?? e2)) } finally { setBusy(null) }
  }
  const send = async (label: string, t: UpdateTx | null) => {
    if (!session || !t) return
    setErr(null); setBusy(label)
    try {
      const hash = await session.sendUpdate(t)
      setSent((x) => [...x, { label, hash }])
      const f = await finalOutcome(hash)
      setSent((x) => x.map((s) => (s.hash === hash ? { ...s, ...f } : s)))
      await check()
    } catch (e) { setErr(String((e as Error)?.message ?? e)) } finally { setBusy(null) }
  }
  const [again, setAgain] = useState<{ s: 'idle' | 'busy' | 'done'; refused?: boolean; text?: string }>({ s: 'idle' })
  /** Paid invoice: ask the contract with a dry run (the co-signer check simulates pay_ccd) and show its refusal.
      The wallet is never asked to sign a second payment of the same invoice. */
  const dryRunAgain = async () => {
    if (!session) return
    setAgain({ s: 'busy' })
    try {
      const r = await fetch(`${API}/api/mainnet/pay/check?payer=${encodeURIComponent(session.account)}`)
      const b = await r.json()
      const code = b?.dry_run?.reject_code
      const refused = b?.dry_run?.outcome === 'refused' || b?.decision === 'refuse'
      const why = code === -5 ? 'this invoice is already paid, so a second payment is impossible' : 'the contract would refuse this payment'
      setAgain({ s: 'done', refused, text: refused
        ? `Refused by the contract${code != null ? ` (reject code ${code})` : ''}: ${why}. Dry run on mainnet: nothing was signed or sent.`
        : 'The dry run did not refuse. Nothing was sent; please report this.' })
    } catch (e) {
      setAgain({ s: 'done', refused: false, text: `The mainnet dry run did not answer. Nothing was signed or sent. ${String((e as Error)?.message ?? e)}` })
    }
  }
  const paid = tx?.payable?.status?.tag && tx.payable.status.tag !== 'Unpaid'
  const okVerdict = tx && (tx.check.verdict === 'MATCH' || tx.check.verdict === 'CLOSE_MATCH')
  return (
    <section className="ds-card mn-card" aria-labelledby="mn-pay" id="mn-pay-card" data-testid="mainnet-pay">
      <h2 className="ds-h2" id="mn-pay">Pay invoice #{payableId} from your wallet</h2>
      <p className="ds-note">Use the Concordium Wallet on mainnet with an account other than the seller’s. Read the payee name on the <a href={invoiceUrl} target="_blank" rel="noreferrer">invoice</a>, check it, acknowledge the Match, then pay. Your wallet signs and pays the network fee; the contract pays the payee once.</p>
      {!session ? (
        <button className="ds-btn" type="button" onClick={() => void connect()} disabled={busy === 'connect'} data-testid="mainnet-pay-connect">{busy === 'connect' ? 'Opening the wallet…' : 'Connect Concordium Wallet'}</button>
      ) : (
        <>
          <p className="ds-note">Connected: <code>{short(session.account)}</code>{chainOk === false ? <b> · switch the wallet to Concordium Mainnet</b> : chainOk ? ' · Concordium Mainnet' : ''}</p>
          <form className="mn-form" onSubmit={check} data-testid="mainnet-pay-check">
            <label htmlFor="mn-pay-name">Payee name on the invoice
              <input id="mn-pay-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name as printed on the invoice" spellCheck={false} autoComplete="off" />
            </label>
            <button className="ds-btn" type="submit" disabled={!!busy || !name.trim()}>{busy === 'check' ? 'Checking on mainnet…' : 'Check the payee'}</button>
          </form>
        </>
      )}
      {tx ? (
        <div className={`ds-verdict ds-verdict--${okVerdict ? 'ok' : 'warn'} mn-read`} data-testid="mainnet-pay-result">
          <p className="ds-verdict__line"><b>{tx.check.verdict.replace('_', ' ')}</b>{tx.check.verified_name ? <> · verified name <b>{tx.check.verified_name}</b></> : null} · payee version {tx.check.book_version ?? '–'} · evidence <code>{tx.check.evidence_hash.slice(0, 12)}…</code></p>
          {!okVerdict ? <p className="ds-note">{tx.check.reasons[0] ?? ''}</p> : null}
          <div className="mn-actions">
            {tx.acknowledge ? <button className="ds-btn" type="button" disabled={!!busy || chainOk === false} onClick={() => void send('acknowledge_payee', tx.acknowledge)} data-testid="mainnet-pay-ack">{busy === 'acknowledge_payee' ? 'Waiting for the wallet and the chain…' : 'Acknowledge the Match'}</button> : null}
            {tx.acknowledged ? <p className="ds-note">Match acknowledged on chain for this payee version.</p> : null}
            {tx.pay && tx.acknowledged ? <button className="ds-btn" type="button" disabled={!!busy || again.s === 'busy' || chainOk === false} onClick={() => (paid ? void dryRunAgain() : void send('pay_ccd', tx.pay))} data-testid="mainnet-pay-pay">{busy?.startsWith('pay_ccd') || again.s === 'busy' ? (paid ? 'Asking the contract, as a dry run…' : 'Waiting for the wallet and the chain…') : paid ? 'Pay the same invoice again' : `Pay ${(Number(tx.pay.amount_micro) / 1e6).toLocaleString('en-US')} CCD`}</button> : null}
            {paid ? <p className="ds-note">Invoice #{payableId}: <b>{tx.payable?.status?.tag}</b>.</p> : null}
            {paid && again.s === 'done' ? <p className={again.refused ? 'ds-note' : 'mn-err'} data-testid="mainnet-pay-again-result">{again.text}</p> : null}
          </div>
        </div>
      ) : null}
      {sent.length ? (
        <ul className="mn-txs" data-testid="mainnet-pay-sent">
          {sent.map((s) => <li key={s.hash}>{s.label}: <a href={ccdscan(s.hash)} target="_blank" rel="noreferrer"><code>{short(s.hash)}</code></a> · {s.outcome == null ? 'waiting for finality…' : s.outcome === 'success' ? 'finalized' : `refused by the contract${s.reject ? ` (${s.reject})` : ''}`}</li>)}
        </ul>
      ) : null}
      {err ? <p className="mn-err" role="alert">{err}</p> : null}
    </section>
  )
}

type PaidFacts = { status: string; payer: string | null; payee: string | null; amount_micro: string | null; payTx: string | null; block_height: number | null; block_time: string | null; outcome: string | null }
type BookLive = { live?: { payable_1?: { ok?: boolean; value?: { payee?: string; amount?: string; status?: { tag?: string; payer?: string | null } } | null } }; book?: { txs?: { step: string; tx: string }[] } }

/** Invoice state is read from the chain through the API: Unpaid shows the wallet flow, Paid shows the receipt and a dry-run "try again". */
export function MainnetPay({ payableId, invoiceUrl }: { payableId: number; invoiceUrl: string }) {
  const [facts, setFacts] = useState<PaidFacts | 'unpaid' | 'unknown' | null>(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const b: BookLive = await (await fetch(`${API}/api/mainnet/book`)).json()
        const v = b.live?.payable_1?.value
        const tag = v?.status?.tag
        if (!tag) { if (live) setFacts('unknown'); return }
        if (tag === 'Unpaid') { if (live) setFacts('unpaid'); return }
        const payTx = b.book?.txs?.find((t) => /^pay_ccd/.test(t.step))?.tx ?? null
        let block_height: number | null = null, block_time: string | null = null, outcome: string | null = null
        if (payTx) {
          try { const t = await (await fetch(`${API}/api/mainnet/tx/${payTx}`)).json(); block_height = t.block_height ?? null; block_time = t.block_time ?? null; outcome = t.outcome ?? null } catch { /* the facts above still render */ }
        }
        if (live) setFacts({ status: tag, payer: v?.status?.payer ?? null, payee: v?.payee ?? null, amount_micro: v?.amount ?? null, payTx, block_height, block_time, outcome })
      } catch { if (live) setFacts('unknown') }
    })()
    return () => { live = false }
  }, [])
  if (facts === 'unpaid') return <PayFlow payableId={payableId} invoiceUrl={invoiceUrl} />
  if (facts && facts !== 'unknown') return <PaidInvoice payableId={payableId} f={facts} />
  return (
    <section className="ds-card mn-card" aria-labelledby="mn-pay" id="mn-pay-card" data-testid="mainnet-pay">
      <h2 className="ds-h2" id="mn-pay">Invoice #{payableId} on mainnet</h2>
      <p className="ds-note" role="status">{facts === 'unknown' ? <>The invoice state is refreshing. Read it at <a href="/api/mainnet/book">/api/mainnet/book</a>.</> : 'Reading the invoice from mainnet…'}</p>
    </section>
  )
}

function PaidInvoice({ payableId, f }: { payableId: number; f: PaidFacts }) {
  const [again, setAgain] = useState<{ s: 'idle' | 'busy' | 'done'; refused?: boolean; text?: string }>({ s: 'idle' })
  /** The contract is asked with a dry run (invoke); no wallet is involved and nothing is signed or sent. */
  const tryAgain = async () => {
    setAgain({ s: 'busy' })
    try {
      const r = await fetch(`${API}/api/mainnet/pay/check?payer=${encodeURIComponent(f.payer ?? '')}`)
      const b = await r.json()
      const code = b?.dry_run?.reject_code
      const refused = b?.dry_run?.outcome === 'refused' || b?.decision === 'refuse'
      setAgain({ s: 'done', refused, text: refused
        ? `Refused by the contract${code != null ? ` (reject code ${code}, WrongStatus)` : ''}: invoice #${payableId} is already paid, so a second payment is impossible. This was a dry run on mainnet: nothing was signed or sent.`
        : 'The dry run did not refuse. Nothing was sent; please report this.' })
    } catch (e) {
      setAgain({ s: 'done', refused: false, text: `The mainnet dry run did not answer. Nothing was signed or sent. ${String((e as Error)?.message ?? e)}` })
    }
  }
  return (
    <section className="ds-card mn-card" aria-labelledby="mn-pay" id="mn-pay-card" data-testid="mainnet-pay" data-paid="true">
      <h2 className="ds-h2" id="mn-pay">Invoice #{payableId}: <span data-testid="mainnet-pay-status">{f.status}</span></h2>
      <p className="ds-note">Paid on Concordium mainnet by a test payment from a separate account. The contract forwarded the amount to the bound payee inside the same transaction, so the contract holds no funds, and it read the seller agent from the registry in the same call.</p>
      <p className="ds-note" data-testid="mainnet-sponsored-line">Production path: mainnet payments use sponsored transactions, as on testnet. The sponsor co-signs the network fee, so the payer pays only the invoice amount.</p>
      <dl className="mn-kv" data-testid="mainnet-receipt">
        <dt>Status</dt><dd><b>{f.status}</b>{f.outcome ? ` · ${f.outcome === 'success' ? 'finalized' : f.outcome}` : ''}</dd>
        {f.amount_micro ? <><dt>Amount</dt><dd>{(Number(f.amount_micro) / 1e6).toLocaleString('en-US')} CCD</dd></> : null}
        {f.payer ? <><dt>Payer</dt><dd><a href={`https://ccdexplorer.io/mainnet/account/${f.payer}`} target="_blank" rel="noreferrer"><code>{short(f.payer)}</code></a></dd></> : null}
        {f.payee ? <><dt>Payee</dt><dd><a href={`https://ccdexplorer.io/mainnet/account/${f.payee}`} target="_blank" rel="noreferrer"><code>{short(f.payee)}</code></a></dd></> : null}
        {f.payTx ? <><dt>Transaction</dt><dd><a href={ccdscan(f.payTx)} target="_blank" rel="noreferrer" data-testid="mainnet-pay-tx"><code>{short(f.payTx)}</code></a>{f.block_height ? <> · block {f.block_height.toLocaleString('en-US')}</> : null}{f.block_time ? <> · {new Date(f.block_time).toUTCString().replace(' GMT', ' UTC')}</> : null}</dd></> : null}
        {f.payTx ? <><dt>Receipt</dt><dd><a href={`${API}/api/mainnet/tx/${f.payTx}`} target="_blank" rel="noreferrer">/api/mainnet/tx/{f.payTx.slice(0, 8)}…</a> · <a href="/api/mainnet/book" target="_blank" rel="noreferrer">invoice state</a></dd></> : null}
      </dl>
      <div className="mn-actions">
        <button className="ds-btn ds-btn--ghost" type="button" onClick={() => void tryAgain()} disabled={again.s === 'busy'} data-testid="mainnet-pay-pay">{again.s === 'busy' ? 'Asking the contract, as a dry run…' : 'Try paying it again'}</button>
      </div>
      {again.s === 'done' ? <p className={again.refused ? 'ds-note' : 'mn-err'} data-testid="mainnet-pay-again-result" role="status">{again.text}</p> : null}
    </section>
  )
}
