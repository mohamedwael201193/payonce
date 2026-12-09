// /mainnet and /app/mainnet: PayOnce on Concordium mainnet. Light, high contrast.
// Data: GET /api/mainnet/book (payee book <10115,0>, live), GET /api/mainnet/pay/check (co-signer checks), GET /api/mainnet (registry <10082,0>, PayOnce mainnet agent, census, two live identity reads) and a live
// mainnet check_payee the visitor runs on any mainnet account.
import { utcStamp } from '../lib/utc'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { MAINNET_EQUIVALENTS, setNetwork } from '../net/network'
import { useQuery } from '@tanstack/react-query'
import { useDocumentTitle } from '../app/hooks'
import { Stamp, CheckTicks } from './motion'
import { VERDICT_TEXT, type Verdict } from './contracts'
import './dash.css'
import './mainnet.css'
import { MainnetPay } from './MainnetPay'
import '../net/network.css'

const API = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{50}$/

type Read = {
  id: string; label: string; payee: string; invoice_name: string; verdict?: string; mode?: string; identity_kind?: string
  identity_providers?: { index: number; name: string }[]; source?: string | null; registry_agents_owned?: number | null
  evidence_hash?: string; checked_at?: string; verified_name?: string | null; payable?: boolean; book?: { version: number | null; status: string | null; proof_anchor: string | null } | null; checks?: { id: string; ok: boolean; detail: string }[]; endpoint?: string; unavailable?: string
}
type Overview = {
  generated_at: string
  registry: { cis8004: string; cis8: string; explorer: string; module_ref?: string | null }
  mainnet_block: { latest_height: number | null; latest_hash: string | null } | null
  payonce_agent: {
    registry: string; token_id: number | null; badge: string | null; owner: string | null; status: string
    registration_tx?: string | null; card_pin_tx?: string | null; token_address?: string | null; agent_uri?: string | null
    history?: { event: string; tx: string; explorer: string; at: string | null }[]
    badge_check?: { url?: string; badge_valid?: boolean | null; issues?: unknown[] }
  }
  census: { generated_at_utc: string | null; agents_total: number; active: number; badge_valid_official: number; distinct_owners: number; distinct_owners_with_business_id: number; verdicts_label?: string; verdicts?: { checked: number; counts: Record<string, number>; generated_at_utc?: string | null } | null } | null
  live_reads: Read[]
  pilot: { name: string; story: string }
}

const short = (a: string | null | undefined, n = 6) => (a ? `${a.slice(0, n)}…${a.slice(-4)}` : '')
const n = (v: number | null | undefined) => (v == null ? '–' : v.toLocaleString('en-US'))
const VERDICT: Record<string, string> = { MATCH: 'Match', CLOSE_MATCH: 'Close match', NO_MATCH: 'No match', UNVERIFIED: 'Not possible' }

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: { accept: 'application/json' } })
  const j = await r.json()
  if (!r.ok && !j?.verdict) throw new Error(j?.error?.message ?? `HTTP ${r.status}`)
  return j as T
}

function TxLink({ tx }: { tx: string }) {
  return <a href={`https://ccdexplorer.io/mainnet/transaction/${tx}`} target="_blank" rel="noreferrer"><code>{short(tx, 8)}</code></a>
}

type Anchor = { root: number; tree_size: number; merkle_root: string; statement_sha256: string; tx: string; block_height: number; at: string; key: string; contract: string; token_id: number; links: { ccdscan: string; explorer: string }; includes?: { kind: string; tx: string; ledger_seq: number }[] }
type MainnetHistory = { anchors: Anchor[]; live: { value_text?: string | null; matches_latest_anchor?: boolean; error?: string } | null; verify: { cli: string; mcp: string } }

type BookTx = { step: string; tx: string; links: { ccdscan: string; explorer: string } }
type Live<T> = { ok: boolean; value?: T; error?: string }
type MainnetBookRead = {
  read_at: string
  book: { contract: string; module_ref: string; registry: string; agent_token: number; seller: string; instance_url: string; payable: { payable_id: number; amount_micro_ccd: string; doc: string; doc_sha256: string }; payee_record: { url: string; kind?: string; proof_anchor?: string }; txs: BookTx[] }
  live: {
    payee_binding: Live<{ status: string; version: number } | null>
    payable_1: Live<{ status: { tag: string } } | null>
    seller_agent: Live<{ status: string; owner: string } | null>
    instance: Live<{ amount_micro_ccd: string }>
  }
}
type GateRead = { decision: string; checks: { id: string; ok: boolean; label: string; detail?: string }[]; note: string; dry_run?: { outcome: string; reject_code?: number | null } }

function MainnetBook() {
  const q = useQuery({ queryKey: ['mainnet-book'], queryFn: () => getJson<MainnetBookRead>('/api/mainnet/book'), staleTime: 30_000 })
  const b = q.data
  const [payer, setPayer] = useState('')
  const [gate, setGate] = useState<GateRead | null>(null)
  const [gateErr, setGateErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const runGate = async (e: React.FormEvent) => {
    e.preventDefault()
    setGate(null); setGateErr(null)
    if (!ADDR.test(payer.trim())) { setGateErr('Enter a Concordium mainnet account address (50 characters).'); return }
    setBusy(true)
    try { setGate(await getJson<GateRead>(`/api/mainnet/pay/check?payer=${payer.trim()}`)) } catch { setGateErr('Reading mainnet again in a moment. Try once more.') } finally { setBusy(false) }
  }
  const ccd = (m?: string) => (m == null ? '–' : `${(Number(m) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })} CCD`)
  return (
    <section className="ds-card mn-card" aria-labelledby="mn-book" id="mn-book-card">
      <h2 className="ds-h2" id="mn-book">PayOnce payee book on mainnet</h2>
      <p className="ds-note">The same verifiable v3 module as on testnet, live on Concordium mainnet. Every payment reads the seller’s agent from the official mainnet registry inside the same call, and the amount goes straight to the bound payee: the contract holds nothing.</p>
      {q.isLoading ? <p role="status">Reading the mainnet book…</p> : null}
      {q.isError ? <p role="alert">Reading mainnet again. <button className="ds-link-btn" onClick={() => void q.refetch()}>Try again</button></p> : null}
      {b ? (
        <dl className="mn-kv" data-testid="mainnet-book">
          <dt>Contract</dt><dd><a href={b.book.instance_url} target="_blank" rel="noreferrer"><code>{b.book.contract}</code></a> · module <code>{short(b.book.module_ref, 8)}</code></dd>
          <dt>Registry read</dt><dd><code>{b.book.registry}</code> agent #{b.book.agent_token}: {b.live.seller_agent.ok && b.live.seller_agent.value ? <b>{b.live.seller_agent.value.status}</b> : '–'}</dd>
          <dt>Payee binding</dt><dd data-testid="mainnet-book-binding">{b.live.payee_binding.ok && b.live.payee_binding.value ? <><b>{b.live.payee_binding.value.status}</b> · version {b.live.payee_binding.value.version} · {b.book.payee_record.kind ?? 'payee record'}{b.book.payee_record.proof_anchor ? <> · anchor <code>{short(b.book.payee_record.proof_anchor, 8)}</code></> : null}</> : '–'}</dd>
          <dt>Payable #{b.book.payable.payable_id}</dt><dd data-testid="mainnet-book-payable">{ccd(b.book.payable.amount_micro_ccd)} · {b.live.payable_1.ok && b.live.payable_1.value ? <b>{b.live.payable_1.value.status.tag}</b> : '–'} · <a href={b.book.payable.doc} target="_blank" rel="noreferrer">invoice</a></dd>
          <dt>Contract balance</dt><dd data-testid="mainnet-book-balance">{b.live.instance.ok && b.live.instance.value ? <b>{ccd(b.live.instance.value.amount_micro_ccd)}</b> : '–'}</dd>
          <dt>Mainnet transactions</dt><dd><ul className="mn-txs">{b.book.txs.map((t) => <li key={t.tx}>{t.step}: <a href={t.links.ccdscan} target="_blank" rel="noreferrer"><code>{short(t.tx, 8)}</code></a></li>)}</ul></dd>
        </dl>
      ) : null}
      <form className="mn-form mn-form--gate" onSubmit={runGate} data-testid="mainnet-gate-form">
        <label htmlFor="mn-payer">Co-signer check for a mainnet payer
          <input id="mn-payer" value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Payer account on mainnet" spellCheck={false} autoComplete="off" />
        </label>
        <button className="ds-btn" type="submit" disabled={busy}>{busy ? 'Reading mainnet…' : 'Run the co-signer checks'}</button>
      </form>
      {gateErr ? <p className="mn-err" role="alert">{gateErr}</p> : null}
      {gate ? (
        <div className={`ds-verdict ds-verdict--${gate.decision === 'approve' ? 'ok' : 'warn'} mn-read`} data-testid="mainnet-gate-result">
          <p className="ds-verdict__line"><b>{gate.decision === 'approve' ? 'Co-signer approves' : 'Co-signer refuses'}</b>. {gate.note}</p>
          <ul className="ds-ticks">{gate.checks.map((c) => <li key={c.id} className={c.ok ? 'is-ok' : 'is-skip'}><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden><circle cx="10" cy="10" r="9" fill="none" strokeWidth="1.6" /><path d={c.ok ? 'M5.5 10.5l3 3 6-7' : 'M5.5 10h9'} fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg><span>{c.label}{c.detail ? <> · <code>{c.detail}</code></> : null}</span></li>)}</ul>
        </div>
      ) : null}
    </section>
  )
}

function HistoryAnchor() {
  const q = useQuery({ queryKey: ['mainnet-history'], queryFn: () => getJson<MainnetHistory>('/api/history?network=mainnet'), staleTime: 60_000 })
  const h = q.data
  const a = h?.anchors?.[0]
  return (
    <section className="ds-card mn-card" aria-labelledby="mn-anchor" id="mn-anchor-card">
      <h2 className="ds-h2" id="mn-anchor">Payment history anchored on mainnet</h2>
      <p className="ds-note">Every PayOnce payment record is post-quantum signed (ML-DSA-65 and SLH-DSA) and folded into an RFC 6962 history tree. The tree root is written into PayOnce’s own entry on the official mainnet Agent Registry, so anyone can read it back from Concordium mainnet.</p>
      {q.isLoading ? <p role="status">Reading the mainnet registry…</p> : null}
      {q.isError ? <p role="alert">Reading the mainnet registry again. <button className="ds-link-btn" onClick={() => void q.refetch()}>Try again</button></p> : null}
      {a ? (
        <dl className="mn-kv" data-testid="mainnet-anchor">
          <dt>History root</dt><dd>#{a.root} · {a.tree_size.toLocaleString('en-US')} records</dd>
          <dt>Merkle root</dt><dd><code>{short(a.merkle_root, 16)}</code></dd>
          <dt>Signed statement</dt><dd><code>sha256 {short(a.statement_sha256, 16)}</code></dd>
          <dt>Mainnet transaction</dt><dd><a href={a.links.explorer} target="_blank" rel="noreferrer"><code>{short(a.tx, 8)}</code></a> · <a href={a.links.ccdscan} target="_blank" rel="noreferrer">CCDScan</a> {a.block_height ? ` · block ${a.block_height.toLocaleString('en-US')}` : ''} · {utcStamp(a.at)}</dd>
          {a.includes?.length ? <><dt>Contains</dt><dd data-testid="mainnet-anchor-includes">{a.includes.map((i) => <span key={i.tx}>the post-quantum signed record of the mainnet test payment <a href={`${API}/api/pq/receipt/${i.tx}`} target="_blank" rel="noreferrer"><code>{short(i.tx, 8)}</code></a> (ledger entry {i.ledger_seq.toLocaleString('en-US')})</span>)}</dd></> : null}
          <dt>Where</dt><dd><code>{a.contract}</code> agent #{a.token_id}, key <code>{a.key}</code> (CIS-8004 setMetadata, fee sponsored by the registry)</dd>
          <dt>Read back now</dt><dd data-testid="mainnet-anchor-live">{h?.live?.matches_latest_anchor ? <><span className="mn-ok" aria-hidden>✓ </span><b>matches</b> the value on mainnet</> : h?.live?.error ? 'reading the registry again in a moment' : '–'}</dd>
          {(h?.anchors?.length ?? 0) > 1 ? (<><dt>Earlier anchors</dt><dd><ul className="mn-txs">{h!.anchors.slice(1).map((x) => <li key={x.tx}>root #{x.root}: <a href={x.links.ccdscan} target="_blank" rel="noreferrer"><code>{short(x.tx, 8)}</code></a></li>)}</ul></dd></>) : null}
          <dt>Check it yourself</dt><dd><code>{h?.verify.cli}</code></dd>
        </dl>
      ) : null}
    </section>
  )
}

function LiveCheck({ proven }: { proven?: { payee: string; name: string } | null }) {
  const [payeeIn, setPayee] = useState('')
  const [nameIn, setName] = useState('')
  const [res, setRes] = useState<Read | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (e: React.FormEvent | null, over?: { payee: string; name: string }) => {
    e?.preventDefault()
    const payee = (over?.payee ?? payeeIn).trim(), name = (over?.name ?? nameIn).trim()
    setErr(null); setRes(null)
    if (!ADDR.test(payee)) { setErr('Enter a Concordium account address (50 characters).'); return }
    if (!name) { setErr('Enter the payee name on the invoice.'); return }
    setBusy(true)
    try {
      const j = await getJson<Record<string, unknown>>(`/api/vop/check?network=mainnet&payee=${payee}&name=${encodeURIComponent(name)}`)
      const subject = (j.subject ?? {}) as Record<string, unknown>
      setRes({
        id: 'live', label: 'Live mainnet check', payee, invoice_name: name, verdict: j.verdict as string, mode: j.mode as string,
        identity_kind: j.identity_kind as string, identity_providers: subject.identity_providers as Read['identity_providers'], source: subject.source as string,
        registry_agents_owned: (subject.registry_agents_owned as { total?: number } | null)?.total ?? null, evidence_hash: j.evidence_hash as string,
        checks: j.checks as Read['checks'], verified_name: (j.verified_name as string | null) ?? null,
        book: subject.book ? { version: ((subject.book as Record<string, unknown>).version as number) ?? null, status: ((subject.book as Record<string, unknown>).status as string) ?? null, proof_anchor: ((subject.book as Record<string, unknown>).proof_anchor as string) ?? null } : null,
      })
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="ds-card mn-card" aria-labelledby="mn-live">
      <h2 className="ds-h2" id="mn-live">Run a live mainnet check</h2>
      <p className="ds-note">Live from Concordium mainnet: the account’s identity provider, the registry agents it owns, and its binding in the mainnet payee book when it has one.</p>
      <form className="mn-form" onSubmit={(e) => void run(e)}>
        <label>Mainnet account<input value={payeeIn} onChange={(e) => setPayee(e.target.value)} placeholder="Mainnet account address" spellCheck={false} autoComplete="off" /></label>
        <label>Payee name on the invoice<input value={nameIn} onChange={(e) => setName(e.target.value)} placeholder="e.g. the supplier’s legal name" /></label>
        <button className="ds-btn" type="submit" disabled={busy}>{busy ? 'Reading mainnet…' : 'Check on mainnet'}</button>
      </form>
      {proven ? (
        <p className="ds-note" data-testid="mn-proven-chip-row">
          PayOnce’s own mainnet account is bound to a name proven by an identity provider; an invoice must carry that exact name.{' '}
          <button type="button" className="ds-chip" data-testid="mn-use-proven-name" disabled={busy} onClick={() => { setPayee(proven.payee); setName(proven.name); void run(null, proven) }}>Use the proven name</button>
        </p>
      ) : null}
      {err ? <p className="mn-err" role="alert">{err}</p> : null}
      {res ? <ReadCard r={res} /> : null}
    </section>
  )
}

function ReadCard({ r }: { r: Read }) {
  if (r.unavailable) return <p className="ds-note">{r.label}: reading mainnet again in a moment.</p>
  const kind = r.identity_kind === 'business' ? 'Business identity' : r.identity_kind === 'person' ? 'Personal identity' : 'Identity'
  const v: Verdict = r.verdict === 'MATCH' || r.verdict === 'CLOSE_MATCH' || r.verdict === 'NO_MATCH' ? r.verdict : 'UNVERIFIED'
  const ticks = (r.checks ?? []).filter((c) => c.id !== 'payee_book' && !/not readable/.test(c.detail)).map((c) => ({ ok: c.ok, notice: !c.ok, text: c.detail }))
  return (
    <div className={`ds-verdict ds-verdict--${VERDICT_TEXT[v].tone} mn-read`} data-testid={`mn-read-${r.id}`}>
      <div className="ds-verdict__stamp">
        <div className="ds-stamp-slot"><Stamp verdict={v} /></div>
        <div className="ds-verdict__text">
          <p className="ds-verdict__line">{r.label}</p>
          <p className="mn-read__sub"><span className={`mn-pill mn-pill--${r.identity_kind === 'business' ? 'biz' : 'person'}`}>{kind}</span></p>
          <dl className="ds-compare">
            <div><dt>Account</dt><dd><a href={`https://ccdexplorer.io/mainnet/account/${r.payee}`} target="_blank" rel="noreferrer">{short(r.payee, 8)}</a></dd></div>
            <div><dt>Invoice name</dt><dd>{r.invoice_name}</dd></div>
          </dl>
        </div>
      </div>
      <dl className="mn-kv">
        <dt>Outcome</dt><dd><b>{VERDICT[r.verdict ?? ''] ?? r.verdict}</b> · {r.mode === 'payee_book' ? 'mainnet payee book <10115,0>' : 'mainnet identity read'}</dd>
        {r.verified_name ? <><dt>Verified name</dt><dd data-testid="mn-verified-name"><b>{r.verified_name}</b></dd></> : null}
        {r.payable ? <><dt>Payable</dt><dd data-testid="mn-payable">yes: the payee is bound on the payee book and can be paid (invoice #2 is already paid, see below)</dd></> : null}
        {r.book?.version ? <><dt>Payee binding</dt><dd>{r.book.status} · version {r.book.version}{r.book.proof_anchor ? <> · proof <code>{short(r.book.proof_anchor, 8)}</code></> : null}</dd></> : null}
        <dt>Identity provider</dt><dd>{(r.identity_providers ?? []).map((p) => `${p.name} (mainnet provider ${p.index})`).join(', ') || '–'}</dd>
        <dt>Registry agents owned</dt><dd>{n(r.registry_agents_owned)}</dd>
        <dt>Evidence hash</dt><dd><code>{short(r.evidence_hash, 12)}</code></dd>
      </dl>
      {ticks.length ? <CheckTicks items={ticks} /> : null}
    </div>
  )
}

export function MainnetPage() {
  useDocumentTitle('Mainnet · PayOnce')
  // mn-hash-scroll: land on #mn-live (and the other section anchors) once the live data has rendered.
  useEffect(() => {
    const id = typeof window !== 'undefined' ? window.location.hash.slice(1) : ''
    if (!/^mn-[a-z-]+$/.test(id)) return
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 600)
    return () => window.clearTimeout(t)
  }, [])
  const q = useQuery({ queryKey: ['mainnet'], queryFn: () => getJson<Overview>('/api/mainnet'), staleTime: 60_000, refetchInterval: 120_000 })
  const d = q.data
  const a = d?.payonce_agent
  const { hash } = useLocation()
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const from = MAINNET_EQUIVALENTS.find((e) => e.id === sp.get('from')) ?? null
  // A deep link such as /app/mainnet?network=mainnet#mn-anchor scrolls to its section once the data has rendered.
  useEffect(() => {
    if (!d || !hash) return
    const go = () => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
    const t = window.setTimeout(go, 120)
    const t2 = window.setTimeout(go, 1500) // sections that read their own live state mount a little later
    return () => { window.clearTimeout(t); window.clearTimeout(t2) }
  }, [d, hash])
  return (
    <div className="ds ds--page mn" data-testid="mainnet" id="mn-top">
      <header className="ds-hero ds-hero--slim">
        <p className="ds-crumb"><Link to="/app">PayOnce</Link> · Mainnet</p>
        <h1 className="ds-h1">PayOnce on Concordium mainnet</h1>
        <p className="ds-lead">The official mainnet Agent Registry, the PayOnce mainnet agent, live mainnet payee checks and the payment history anchored on mainnet, read straight from the chain.</p>
        <p style={{ marginTop: 10 }}><span className="nw-badge" data-testid="mainnet-badge"><i aria-hidden />Concordium mainnet</span></p>
      </header>
      <div className="ds-body ds-body--stack">
        {from ? (
          <section className="ds-card mn-card" data-testid="mainnet-from-note">
            <p className="ds-note"><b>{from.label}</b> is a testnet page. On mainnet, the matching section is {from.id === 'tools' ? 'PayOnce’s mainnet agent' : 'the mainnet invoice and its receipt'} below.{' '}
              <button type="button" className="ds-chip" onClick={() => { setNetwork('testnet'); nav(from.testnetPath) }} data-testid="from-note-view-testnet">View {from.label.toLowerCase()} on testnet</button></p>
          </section>
        ) : null}
        {q.isLoading ? <section className="ds-card"><p role="status">Reading Concordium mainnet…</p></section> : null}
        {q.isError ? <section className="ds-card"><p role="alert">Mainnet data is refreshing. <button className="ds-link-btn" onClick={() => void q.refetch()}>Try again</button></p></section> : null}
        {d ? (
          <>
            <section className="ds-card mn-card" aria-labelledby="mn-reg">
              <h2 className="ds-h2" id="mn-reg">Official mainnet Agent Registry</h2>
              <dl className="mn-kv">
                <dt>CIS-8004 registry</dt><dd><a href={d.registry.explorer} target="_blank" rel="noreferrer"><code>{d.registry.cis8004}</code></a></dd>
                <dt>CIS-8 external keys</dt><dd><code>{d.registry.cis8}</code></dd>
                {d.mainnet_block?.latest_height ? (<><dt>Mainnet block</dt><dd className="tabular">{n(d.mainnet_block.latest_height)}</dd></>) : null}
                {d.census?.verdicts_label ? (<><dt>Verdicts, mainnet live</dt><dd className="tabular" data-testid="mainnet-verdicts">{d.census.verdicts_label}{d.census.verdicts?.generated_at_utc ? ` As of ${utcStamp(d.census.verdicts.generated_at_utc)}.` : ''}</dd></>) : null}
                {d.census ? (<><dt>Registered agents</dt><dd className="tabular">{n(d.census.agents_total)} ({n(d.census.active)} active), {n(d.census.badge_valid_official)} with a valid badge</dd></>) : null}
              </dl>
            </section>

            <section className="ds-card mn-card" aria-labelledby="mn-agent">
              <h2 className="ds-h2" id="mn-agent">PayOnce mainnet agent</h2>
              {a?.token_id ? (
                <dl className="mn-kv">
                  <dt>Agent</dt><dd>#{a.token_id} · {a.status}</dd>
                  <dt>Badge</dt><dd><code>{a.token_address ?? a.badge}</code>{a.badge_check?.badge_valid ? <> · Concordium badge check: <b>valid</b></> : null}</dd>
                  {a.registration_tx ? (<><dt>Registration</dt><dd><TxLink tx={a.registration_tx} /> · <a href={`https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=${a.registration_tx}`} target="_blank" rel="noreferrer">CCDScan</a></dd></>) : null}
                  {a.card_pin_tx ? (<><dt>Card pin</dt><dd><TxLink tx={a.card_pin_tx} /> · <a href={`https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=${a.card_pin_tx}`} target="_blank" rel="noreferrer">CCDScan</a></dd></>) : null}
                  <dt>Owner</dt><dd><a href={`https://ccdexplorer.io/mainnet/account/${a.owner}`} target="_blank" rel="noreferrer"><code>{short(a.owner, 8)}</code></a></dd>
                  {a.history?.length ? (<><dt>Transactions</dt><dd><ul className="mn-txs">{a.history.map((h, i) => <li key={`${h.tx}-${i}`}>{h.event}: <TxLink tx={h.tx} /></li>)}</ul></dd></>) : null}
                  {a.agent_uri ? (<><dt>Agent card</dt><dd><a href={a.agent_uri} target="_blank" rel="noreferrer">{a.agent_uri}</a></dd></>) : null}
                </dl>
              ) : (
                <p className="ds-note">PayOnce registers its mainnet agent on <code>{a?.registry ?? '<10082,0>'}</code> through Concordium’s sponsored registration: the registry sponsors the fee, so registering costs the agent nothing.</p>
              )}
            </section>

            <section className="ds-card mn-card" aria-labelledby="mn-reads">
              <h2 className="ds-h2" id="mn-reads">Live mainnet payee checks</h2>
              <div className="mn-grid">{d.live_reads.map((r) => <ReadCard key={r.id} r={r} />)}</div>
              <p className="ds-note">The mainnet read shows the identity behind the account: a business identity (Global FinReg, mainnet provider 3) or a personal identity. The full Match check adds the payee’s own signed name binding on the PayOnce payee book; the <a href="https://github.com/mohamedwael201193/payonce/blob/main/docs/PATH_TO_PRODUCTION.md" target="_blank" rel="noreferrer">path to production</a> lists the mainnet book deployment.</p>
            </section>

            <LiveCheck proven={(() => { const r = d.live_reads.find((x) => x.verified_name && x.verdict === 'MATCH' && x.payee); return r?.verified_name && r.payee ? { payee: r.payee, name: r.verified_name } : null })()} />

            <MainnetBook />
            <MainnetPay payableId={2} invoiceUrl="/proofs/mainnet/invoice_2.txt" />
            <HistoryAnchor />

            <section className="ds-card mn-card" aria-labelledby="mn-pilot">
              <h2 className="ds-h2" id="mn-pilot">Pilot: {d.pilot.name}</h2>
              <p className="ds-note">{d.pilot.story}</p>
              <div className="mn-actions">
                <a className="ds-btn" href="#mn-live" onClick={(e) => { e.preventDefault(); document.getElementById('mn-live')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>Run a live mainnet check</a>
                <a className="ds-btn ds-btn--ghost" href="https://github.com/mohamedwael201193/payonce/blob/main/docs/PATH_TO_PRODUCTION.md" target="_blank" rel="noreferrer">Read the path to production</a>
              </div>
            </section>
            <p className="ds-note ds-foot">Data: <a href="/api/mainnet">/api/mainnet</a> · Updated {new Date(d.generated_at).toUTCString().replace(' GMT', ' UTC')} · Public data, keyless reads.</p>
          </>
        ) : null}
      </div>
    </div>
  )
}
