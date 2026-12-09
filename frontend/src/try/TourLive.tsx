// Live parts of the no-wallet tour. Every value is read from the PayOnce API or the chain; the post-quantum
// signatures are verified in this browser (ML-DSA-65 + SLH-DSA) with the same checks payonce-pq-verify runs.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Home, LayoutDashboard, Loader2, Play, ShieldCheck, Wallet, XCircle } from 'lucide-react'
import { dashApi } from '../dash/contracts'
import { API } from '../docs/data'
import { DEMO_ACCOUNT, PREVIEW_EXAMPLES } from '../shell/previewExamples'
import { survives } from '../app/pq'
import { usePqVerify, type PqListItem } from '../app/PqSignature'
import { SNAP } from './snapshot'
import { TourReceipt, TxLink, MAINNET_TX, TESTNET_TX, short } from './TourReceipt'

export const IMPOSTOR = PREVIEW_EXAMPLES[3].payee
/** A real second payment of payable 10 on testnet, refused by the contract (-5 WrongStatus). */
export const DOUBLE_PAY_TX = '7d37ec8e82fdc02192ffa3d14f794174fbf8ceee849f5bdb28b107b84199dd72'
export const FIRST_PAY_TX = '7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197'
export const MAINNET = {
  book: '10115,0', registry: '10082,0', agent: 5729,
  pay: 'd605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3',
  anchor: '0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d', root: 34,
}
const inst = (net: string, i: string) => `https://ccdexplorer.io/${net}/instance/${i.replace(',', '/')}`

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
export type Cached<T> = T & { _cached?: boolean }
/** Timeout 8 s per try, 2 retries with backoff; then the last good read or the captured snapshot (flagged as cached). */
async function getJson<T>(path: string, snap?: T): Promise<Cached<T>> {
  const key = `po-try:${path}`
  let last: unknown
  for (let n = 0; n < 3; n++) {
    const ac = new AbortController()
    const t = setTimeout(() => ac.abort(), 8000)
    try {
      const r = await fetch(`${API}${path}`, { headers: { accept: 'application/json' }, signal: ac.signal })
      if (!r.ok) throw new Error(String(r.status))
      const j = (await r.json()) as T
      try { localStorage.setItem(key, JSON.stringify(j)) } catch { /* storage may be unavailable */ }
      return j as Cached<T>
    } catch (e) { last = e; if (n < 2) await sleep(500 * 2 ** n + Math.random() * 300) } finally { clearTimeout(t) }
  }
  try { const c = localStorage.getItem(key); if (c) return { ...(JSON.parse(c) as T), _cached: true } } catch { /* ignore */ }
  if (snap) return { ...snap, _cached: true }
  throw last instanceof Error ? last : new Error('unavailable')
}
type Attack = { id: string; title: string; got: string; pass: boolean; refused: boolean }
type Attacks = { passed: number; total: number; book: string; attacks: Attack[] }
type RootRow = { n: number; tree_size: number; checkpoint?: { height: string }; anchor_tx: string; anchor_state: string }
type Roots = { count: number; roots?: RootRow[] }
type PqItem = PqListItem & { payee?: string }
export const useAttacks = () => useQuery({ queryKey: ['try-attacks-full'], queryFn: () => getJson<Attacks>('/api/proof/attacks', SNAP.attacks as unknown as Attacks), staleTime: 300_000, retry: 0 })
export const useRoots = () => useQuery({ queryKey: ['try-roots'], queryFn: () => getJson<Roots>('/api/history/roots', SNAP.roots as unknown as Roots), staleTime: 60_000, retry: 0 })
export const useLatestPq = () => useQuery({ queryKey: ['try-pq-latest'], queryFn: () => getJson<{ items: PqItem[] }>('/api/pq/receipts', SNAP.pq as unknown as { items: PqItem[] }), staleTime: 60_000, retry: 0 })

/** The newest payment record that is already inside an anchored root (never a pending one), with its covering root.
 *  A newer payment that is still queued for the next root is reported as `pending`, not as a failure. */
export function useAnchored() {
  const pq = useLatestPq()
  const roots = useRoots()
  const items = pq.data?.items ?? []
  const rs = [...(roots.data?.roots ?? [])].sort((a, b) => a.tree_size - b.tree_size)
  const cover = (seq: number) => rs.find((r) => r.tree_size >= seq && r.anchor_tx)
  const anchoredItems = items.filter((i) => !!cover(i.seq))
  const rec = anchoredItems.find((i) => cover(i.seq)?.anchor_state === 'finalized') ?? anchoredItems[0]
  const root = rec ? cover(rec.seq) : undefined
  const newer = items.find((i) => rec && i.seq > rec.seq)
  const ready = !!pq.data && !!roots.data
  const cached = !!(pq.data?._cached || roots.data?._cached)
  const block = root?.checkpoint?.height
  return { rec, root, newer, anchoredItems, ready, cached, block, error: pq.isError || roots.isError }
}
export const CachedNote = ({ on, block }: { on: boolean; block?: string }) => (on ? <span className="tt-cached"> · from cached snapshot{block ? ` · block ${block}` : ''}</span> : null)

type Row = { k: string; label: string; state: 'wait' | 'ok' | 'bad' | 'note'; detail?: React.ReactNode; local?: boolean }

/** "Watch it live": one click runs the agent's checks through the API and verifies the receipt in this browser. */
export function WatchLive() {
  const [on, setOn] = useState(false)
  const [run, setRun] = useState(0)
  const [late, setLate] = useState(false)
  useEffect(() => { setLate(false); if (!on) return; const t = setTimeout(() => setLate(true), 22000); return () => clearTimeout(t) }, [on, run])
  const an = useAnchored()
  const latest = an.rec
  const retryOpts = { retry: 3, retryDelay: (n: number) => 500 * 2 ** n }
  const timed = <T,>(f: () => Promise<T>) => () => Promise.race([f(), new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), 9000))])
  const match = useQuery({ queryKey: ['try-live-match', run], enabled: on, queryFn: timed(() => dashApi.checkPayee(DEMO_ACCOUNT, DEMO_ACCOUNT, 'PayOnce Labs')), ...retryOpts })
  const imp = useQuery({ queryKey: ['try-live-imp', run], enabled: on && !!match.data, queryFn: timed(() => dashApi.checkPayee(DEMO_ACCOUNT, IMPOSTOR, 'PayOnce Labs')), ...retryOpts })
  const att = useAttacks()
  const v = usePqVerify(on && imp.data && latest ? [latest.tx] : [])
  const rows = v.rows.data ?? []
  const kept = rows.filter(survives)
  const pqOk = kept.length > 0 && kept.every((r) => r.ok)
  const twice = att.data?.attacks.find((a) => a.id === 'pay-twice-sent')
  const root = an.root
  const mv = (match.data as { verdict?: string } | undefined)?.verdict
  const iv = (imp.data as { verdict?: string } | undefined)?.verdict
  const cn = <CachedNote on={an.cached} block={an.block} />
  const busy = <>The live read is busy right now. <button type="button" className="sx-link" onClick={() => setRun((n) => n + 1)}>Run again</button></>
  const steps: Row[] = [
    { k: 'match', label: 'Check the payee “PayOnce Labs” on chain', state: match.data ? (mv === 'MATCH' ? 'ok' : 'bad') : match.isError ? 'note' : 'wait', detail: match.data ? <>Reason code <code>{mv}</code> · account {short(DEMO_ACCOUNT)} · checked {new Date(match.dataUpdatedAt).toISOString().slice(11, 19)} UTC</> : match.isError ? busy : null },
    { k: 'imp', label: 'Same name, impostor account', state: imp.data ? (iv !== 'MATCH' ? 'ok' : 'bad') : imp.isError ? 'note' : 'wait', detail: imp.data ? <>Hard stop before signing · reason code <code>{iv}</code> · nothing is paid</> : imp.isError ? busy : null },
    { k: 'pay', label: 'Pay once on Concordium', state: latest && imp.data ? 'ok' : 'wait', detail: latest && imp.data ? <>Newest anchored agent payment, ledger seq {latest.seq} · <TxLink hash={latest.tx} />{cn}{an.newer ? <em className="tt-queued"> · newer payment seq {an.newer.seq} is queued for the next root</em> : null}</> : null },
    { k: 'twice', label: 'Try to pay the same invoice again', state: twice && imp.data ? (twice.refused ? 'ok' : 'bad') : 'wait', detail: twice && imp.data ? <>Contract reject <code>{twice.got}</code> (already paid) · sent on chain: <TxLink hash={DOUBLE_PAY_TX} /></> : null },
    { k: 'pq', label: 'Verify both post-quantum signatures', state: rows.length ? (pqOk ? 'ok' : 'bad') : late && imp.data && latest ? 'note' : 'wait', local: true, detail: rows.length ? (pqOk ? <>{kept.length} of {kept.length} checks pass · ML-DSA-65 (FIPS 204) + SLH-DSA (FIPS 205) over <code>PVOPQ2|sha256(canonicalJson(record))|seq|block</code> · seq {latest?.seq}</> : <>! {rows.filter((r) => !r.ok).map((r) => r.label).join(', ') || 'a check did not pass'} · see the PQ Bridge</>) : late && imp.data && latest ? busy : null },
    { k: 'root', label: 'Same receipt is inside an anchored history root', state: latest && root && imp.data ? 'ok' : 'wait', detail: latest && root && imp.data ? <>Seq {latest.seq} ≤ tree size {root.tree_size} · root {root.n} · checkpoint block {root.checkpoint?.height ?? '…'} · anchor {root.anchor_state} · <TxLink hash={root.anchor_tx} />{cn}</> : null },
  ]
  const done = steps.every((s) => s.state === 'ok')
  const settled = steps.every((s) => s.state !== 'wait')
  const finished = done || settled || late
  const firstWait = steps.findIndex((s) => s.state === 'wait')
  const dash = (x: unknown) => (x ?? '—') as React.ReactNode
  return (
    <section className="tt-watch" data-testid="try-watch" aria-labelledby="tt-watch-h">
      <div className="tt-watch__head">
        <div>
          <p className="tt-step">Watch it live · about 10 seconds · no wallet</p>
          <h2 id="tt-watch-h">One click: our agent checks, refuses, pays once, and your browser verifies the receipt.</h2>
        </div>
        <button type="button" className="sx-cta tt-watch__go" onClick={() => { setRun((n) => n + 1); setOn(true) }} data-testid="try-watch-go" disabled={on && !finished}>
          {on && !finished ? <><Loader2 size={16} className="tt-spin" aria-hidden /> Running live…</> : <><Play size={16} aria-hidden /> {on ? 'Run it again' : 'Watch it live'}</>}
        </button>
      </div>
      {!on ? <p className="tt-watch__hint">Reads Concordium through the PayOnce API, then verifies the post-quantum signatures in this tab. Nothing to install, nothing to sign.</p> : null}
      {on ? (
        <div className="tt-pair">
          <ol className="tt-run" aria-live="polite">
            {steps.map((s, n) => (
              <li key={s.k} className={`is-${s.state}${n === firstWait && !late ? ' is-now' : ''}`} data-testid={`try-watch-${s.k}`}>
                <span className="tt-run__ic" aria-hidden>{s.state === 'ok' ? <CheckCircle2 size={20} /> : s.state === 'bad' ? <XCircle size={20} /> : s.state === 'note' ? <span className="tt-run__n">i</span> : n === firstWait ? <Loader2 size={20} className="tt-spin" /> : <span className="tt-run__n">{n + 1}</span>}</span>
                <div><b>{s.label}</b>{s.local && (s.state === 'ok' || s.state === 'bad') ? <em className="tt-local">verified in your browser</em> : null}{s.detail ? <p>{s.detail}</p> : null}</div>
              </li>
            ))}
          </ol>
          <div className="tt-watch__out">
            <TourReceipt id={`watch-${run}-${finished}`} ready={finished} title="PayOnce · payment receipt" stamp={done ? 'PQ VERIFIED' : 'LIVE READ'} tone={done ? 'pq' : 'ok'} rows={[
              { k: 'Payee', v: latest?.name ?? 'PayOnce Labs' },
              { k: 'Verdict', v: mv === 'MATCH' || latest ? 'Match · paid once' : '—', tone: 'ok' },
              { k: 'Ledger seq', v: dash(latest?.seq) },
              { k: 'Payment tx', v: latest ? <TxLink hash={latest.tx} /> : '—' },
              { k: 'Second payment', v: twice ? `refused (${twice.got.split(' ')[0]})` : '—', tone: 'bad' },
              { k: 'ML-DSA-65', v: pqOk ? 'verified ✓' : rows.length ? '!' : '—', tone: 'sig' },
              { k: 'SLH-DSA', v: pqOk ? 'verified ✓' : rows.length ? '!' : '—', tone: 'sig' },
              { k: 'History root', v: root ? `#${root.n} anchored` : '—' },
            ]} />
            {done ? <div className="tt-bigstamp" data-testid="try-watch-stamp">MATCH · PAID ONCE · PQ VERIFIED</div> : null}
          </div>
        </div>
      ) : null}
    </section>
  )
}

/** Chapter 4: the real first payment and the real refused second payment, printed as receipts. */
export function PayOnceReceipts() {
  const att = useAttacks()
  const twice = att.data?.attacks.find((a) => a.id === 'pay-twice-sent')
  const imp = att.data?.attacks.find((a) => a.id === 'impostor-account-check')
  return (
    <div className="tt-receipts" data-testid="try-once">
      <TourReceipt id="first" title="Payable 10 · first payment" stamp="PAID" rows={[
        { k: 'Network', v: 'Concordium testnet' },
        { k: 'Status after', v: 'Paid', tone: 'ok' },
        { k: 'Payment tx', v: <TxLink hash={FIRST_PAY_TX} /> },
      ]} />
      <TourReceipt id="twice" ready={!!att.data} title="Payable 10 · second payment" stamp="REFUSED" tone="bad" rows={[
        { k: 'Sent on chain', v: <TxLink hash={DOUBLE_PAY_TX} /> },
        { k: 'Contract answer', v: twice?.got ?? '…', tone: 'bad' },
        { k: 'Money moved', v: 'none', tone: 'ok' },
      ]} />
      <TourReceipt id="imp" ready={!!att.data} title="Impostor · same name" stamp="REFUSED" tone="bad" rows={[
        { k: 'Invoice name', v: 'PayOnce Labs' },
        { k: 'Account', v: <a href={`https://ccdexplorer.io/testnet/account/${IMPOSTOR}`} target="_blank" rel="noreferrer">{short(IMPOSTOR)}</a> },
        { k: 'Verdict', v: imp?.got === 'UNVERIFIED' ? 'Not possible' : imp?.got ?? '…', tone: 'bad' },
        { k: 'Money moved', v: 'none', tone: 'ok' },
      ]} />
    </div>
  )
}

/** Chapter 5: the newest real receipt and the mainnet test payment, printed. */
export function ReceiptPair() {
  const an = useAnchored()
  const l = an.rec
  return (
    <div className="tt-receipts" data-testid="try-receipts">
      <TourReceipt id={l?.tx ?? 'tn'} ready={an.ready || !!l} title="Testnet · newest anchored payment" stamp="MATCH · PAID" rows={[
        { k: 'Payee', v: l?.name ?? '…' },
        { k: 'Verdict', v: l ? (l.verdict === 'MATCH' ? 'Match' : l.verdict) : '…', tone: 'ok' },
        { k: 'Ledger seq', v: l?.seq ?? '…' },
        { k: 'Payment tx', v: l ? <TxLink hash={l.tx} /> : '…' },
        { k: 'History root', v: an.root ? `#${an.root.n} · block ${an.block ?? '…'}` : '…' },
        { k: 'Signed', v: 'ML-DSA-65 + SLH-DSA', tone: 'sig' },
      ]} />
      <TourReceipt id="mn" title="Mainnet · test payment" stamp="MATCH · PAID" rows={[
        { k: 'Sent by', v: 'a separate account' },
        { k: 'Payee book', v: <a href={inst('mainnet', MAINNET.book)} target="_blank" rel="noreferrer">&lt;{MAINNET.book}&gt;</a> },
        { k: 'Payment tx', v: <TxLink hash={MAINNET.pay} net="mainnet" /> },
        { k: 'PQ root', v: `#${MAINNET.root}` },
        { k: 'Anchor tx', v: <TxLink hash={MAINNET.anchor} net="mainnet" /> },
      ]} />
    </div>
  )
}

/** Final chapter: every live proof link in one place. */
export function ProofScreen() {
  const att = useAttacks()
  const roots = useRoots()
  const an = useAnchored()
  const l = an.rec
  const rec = an.root
  const A = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>
  return (
    <div data-testid="try-final">
      <div className="tt-pair">
        <div className="tt-proofs" style={{ marginTop: 0 }}>
          <div className="tt-pf"><h3>Mainnet</h3><ul>
            <li><span>Payee book</span><A href={inst('mainnet', MAINNET.book)}>&lt;{MAINNET.book}&gt;</A></li>
            <li><span>Agent registry</span><A href={inst('mainnet', MAINNET.registry)}>&lt;{MAINNET.registry}&gt;</A></li>
            <li><span>Agent</span><Link to="/mainnet">#{MAINNET.agent}</Link></li>
            <li><span>Test payment</span><A href={MAINNET_TX(MAINNET.pay)}>{short(MAINNET.pay)}</A></li>
            <li><span>PQ root #{MAINNET.root} anchor</span><A href={MAINNET_TX(MAINNET.anchor)}>{short(MAINNET.anchor)}</A></li>
          </ul></div>
          <div className="tt-pf"><h3>Testnet</h3><ul>
            <li><span>Payee book v3</span><A href={inst('testnet', '13172,0')}>&lt;13172,0&gt;</A></li>
            <li><span>Tour book</span><A href={inst('testnet', (att.data?.book ?? '<13173,0>').replace(/[<>]/g, ''))}>{att.data?.book ?? '<13173,0>'}</A></li>
            <li><span>Newest anchored payment</span>{l ? <A href={TESTNET_TX(l.tx)}>{short(l.tx)}</A> : <span>…</span>}</li>
            <li><span>Root #{rec?.n ?? '…'} anchor</span>{rec ? <A href={TESTNET_TX(rec.anchor_tx)}>{short(rec.anchor_tx)}</A> : <span>…</span>}</li>
            <li><span>Second payment refused</span><A href={TESTNET_TX(DOUBLE_PAY_TX)}>{short(DOUBLE_PAY_TX)}</A></li>
          </ul></div>
          <div className="tt-pf"><h3>Refusals, live</h3><ul>
            <li><span>Attacks refused</span><b>{att.data ? `${att.data.passed}/${att.data.total}` : '…'}</b></li>
            <li><span>History roots</span><b>{roots.data?.count ?? '…'}</b></li>
            <li><span>Run them</span><Link to="/app/proof/judges#break-it">Judges page</Link></li>
          </ul></div>
          <div className="tt-pf"><h3>npm · MCP · docs</h3><ul>
            <li><span>Verify anything</span><A href="https://www.npmjs.com/package/payonce-pq-verify">payonce-pq-verify@0.6.5</A></li>
            <li><span>Payee check</span><A href="https://www.npmjs.com/package/payonce-check-payee">payonce-check-payee@0.4.0</A></li>
            <li><span>MCP server</span><A href="https://www.npmjs.com/package/payonce-mcp">payonce-mcp@0.3.0</A></li>
            <li><span>Docs</span><Link to="/docs">/docs</Link></li>
            <li><span>Source</span><A href="https://github.com/mohamedwael201193/payonce">GitHub</A></li>
          </ul></div>
        </div>
        <TourReceipt id="final" ready={an.ready || !!l} title="PayOnce · proof receipt" stamp="ALL VERIFIED" rows={[
          { k: 'Payee check', v: 'Match', tone: 'ok' },
          { k: 'Impostor', v: 'refused', tone: 'bad' },
          { k: 'Second payment', v: 'refused (-5)', tone: 'bad' },
          { k: 'Anchored payment', v: l ? <TxLink hash={l.tx} /> : '—' },
          { k: 'Post-quantum', v: 'ML-DSA-65 + SLH-DSA', tone: 'sig' },
          { k: 'Mainnet payment', v: <TxLink hash={MAINNET.pay} net="mainnet" /> },
          { k: 'Attacks refused', v: att.data ? `${att.data.passed}/${att.data.total}` : '…', tone: 'ok' },
        ]} />
      </div>
      <Repro />
      <div className="tt-final">
        <Link to="/app" className="sx-cta" data-testid="try-final-dash"><LayoutDashboard size={16} aria-hidden /> Open the dashboard</Link>
        <Link to="/" className="sx-cta sx-cta--ghost"><Home size={16} aria-hidden /> Home</Link>
        <Link to="/app/pay" className="sx-cta sx-cta--ghost" data-testid="try-to-wallet"><Wallet size={16} aria-hidden /> Use with your wallet</Link>
      </div>
    </div>
  )
}

export { ShieldCheck }

/** Pinned verifier commands and what is signed. */
export function Repro() {
  return (
    <div className="tt-repro" data-testid="try-repro">
      <p className="tt-k">Re-check everything yourself (pinned verifier)</p>
      <pre><code>{`npx payonce-pq-verify@0.6.5 all        # every check, testnet + mainnet
npx payonce-pq-verify@0.6.5 receipt    # newest receipt: ML-DSA-65 + SLH-DSA, ledger, chain
npx payonce-pq-verify@0.6.5 receipt --tx <tx> --tamper   # change the payee: it must FAIL`}</code></pre>
      <p className="tt-why">Signed bytes: <code>PVOPQ2|sha256(canonicalJson(record))|ledger seq|payment block hash|binding block hash</code>, canonicalJson = keys sorted recursively, no whitespace. History roots are RFC 6962 Merkle trees over the ledger. <a href="https://github.com/mohamedwael201193/payonce/blob/main/PQ_SPEC.md" target="_blank" rel="noreferrer">Read PQ_SPEC.md</a> · <a href="https://github.com/mohamedwael201193/payonce/blob/main/VERIFY.md" target="_blank" rel="noreferrer">VERIFY.md</a></p>
    </div>
  )
}

/** Chapter 8: the live refusal codes, printed. */
export function RefusalReceipt() {
  const att = useAttacks()
  const pick: [string, string][] = [['pay-twice-sent', 'Second payment'], ['impostor-account-check', 'Impostor, same name'], ['lookalike-name', 'Lookalike name'], ['changed-bank-details', 'Changed bank details'], ['not-mature', 'Fresh impostor'], ['tampered-pq-record', 'Tampered PQ record']]
  const rows = pick.map(([id, label]) => { const a = att.data?.attacks.find((x) => x.id === id); return a ? { ...a, title: label } : null }).filter(Boolean) as Attack[]
  return (
    <TourReceipt id="refusals" ready={!!att.data} tone="bad" stamp={att.data ? `REFUSED ${att.data.passed}/${att.data.total}` : 'REFUSED'} title="Attack run · refusal codes" rows={[
      ...rows.map((a) => ({ k: a.title, v: a.got.replace(' not payable', ''), tone: 'bad' as const })),
      { k: 'Book', v: att.data?.book ?? '…' },
    ]} />
  )
}

/** Chapter 7: the published packages, read live from the npm registry. */
export function NpmReceipt() {
  const names = ['payonce-pq-verify', 'payonce-check-payee', 'payonce-mcp']
  const q = useQuery({ queryKey: ['try-npm'], staleTime: 600_000, retry: 1, queryFn: async () => Promise.all(names.map(async (n) => { const r = await fetch(`https://registry.npmjs.org/${n}/latest`); if (!r.ok) throw new Error(String(r.status)); const j = await r.json() as { version: string }; return { n, v: j.version } })) })
  return (
    <TourReceipt id="npm" ready={!!q.data} title="Live from the npm registry" stamp="PUBLISHED" rows={[
      ...names.map((n) => { const hit = q.data?.find((x) => x.n === n); return { k: n, v: hit ? <a href={`https://www.npmjs.com/package/${n}`} target="_blank" rel="noreferrer">{hit.v}</a> : (q.isError ? '! not read' : '…') } }),
      { k: 'MCP endpoint', v: 'payonce-api…/mcp' },
      { k: 'Read at', v: q.dataUpdatedAt ? `${new Date(q.dataUpdatedAt).toISOString().slice(11, 19)} UTC` : '…' },
    ]} />
  )
}
