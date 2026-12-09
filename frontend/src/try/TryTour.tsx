// /try: the no-wallet interactive tour. The checks here are live testnet checks through the PayOnce API
// (GET /api/check-payee and GET /api/vop/preview); attack and baseline numbers come from the live scorecard
// and the recorded baselines. The tour ends at the door to the real wallet product.
import { brandName } from '../lib/brand'
import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Wallet, Home, LayoutDashboard, X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useDocumentTitle } from '../app/hooks'
import { dashApi, type CheckPayee } from '../dash/contracts'
import { PREVIEW_EXAMPLES, DEMO_ACCOUNT } from '../shell/previewExamples'
import { DECISION, PREVIEW_PAYER, STEP_LABEL, decisionKey, outcomeText, useContractPreview } from '../shell/contractPreview'
import { Stamp } from '../shell/parts'
import { HirePayOnce } from '../shell/Hire'
import { HeadToHead } from '../landing/HeadToHead'
import baselines from '../landing/baselines.json'
import { PqTourVerify } from './PqTourVerify'
import { VerdictNext } from '../landing/ClaimNudge'
import { TryBreak } from '../vault/TryBreak'
import '../vault/vault.css'
import './try.css'
import { TourReceipt, short } from './TourReceipt'
import { WatchLive, PayOnceReceipts, ReceiptPair, ProofScreen, Repro, RefusalReceipt, useAttacks, NpmReceipt } from './TourLive'

const CHAPTERS = [
  { k: 'story', t: 'The story' },
  { k: 'verdicts', t: 'The 4 verdicts' },
  { k: 'preview', t: 'Preview before pay' },
  { k: 'once', t: 'Pay once' },
  { k: 'receipt', t: 'Receipt' },
  { k: 'quantum', t: 'Quantum / PQ Bridge' },
  { k: 'agents', t: 'MCP, SDK, x402' },
  { k: 'proof', t: 'Attacks and baselines' },
  { k: 'vault', t: 'Break the Vault' },
  { k: 'done', t: 'All the proof' },
] as const

const WORD: Record<string, string> = { MATCH: 'Match', CLOSE_MATCH: 'Close match', NO_MATCH: 'No match', UNVERIFIED: 'Not possible' }
const toneOf = (v: string) => (v === 'MATCH' ? 'ok' : v === 'CLOSE_MATCH' ? 'warn' : v === 'NO_MATCH' ? 'bad' : 'neutral') as 'ok' | 'warn' | 'bad' | 'neutral'

function Chips({ pick, setPick }: { pick: number; setPick: (n: number) => void }) {
  return (
    <div className="tt-chips" role="group" aria-label="Pick an invoice">
      {PREVIEW_EXAMPLES.map((e, i) => (
        <button key={e.label} type="button" className={`tt-chip${i === pick ? ' is-on' : ''}`} onClick={() => setPick(i)} aria-pressed={i === pick}>{e.label}</button>
      ))}
    </div>
  )
}

function LiveVerdicts({ pick, setPick, onPending }: { pick: number; setPick: (n: number) => void; onPending: (b: boolean) => void }) {
  const ex = PREVIEW_EXAMPLES[pick]
  const q = useQuery({
    queryKey: ['try-check', ex.payee, ex.name],
    queryFn: () => dashApi.checkPayee(DEMO_ACCOUNT, ex.payee, ex.name),
    staleTime: 60_000,
    retry: 1,
  })
  const c = q.data as CheckPayee | undefined
  const waiting = !c && !q.isError
  useEffect(() => { onPending(waiting); return () => onPending(false) }, [waiting, onPending])
  const vk = c?.verdict ?? ''
  return (
    <div className="tt-pair">
    <div className="tt-live" data-testid="try-verdicts">
      <Chips pick={pick} setPick={setPick} />
      <div className="tt-answer" aria-live="polite">
        <p className="tt-k">Invoice name <b>“{ex.name}”</b> · live check on Concordium testnet</p>
        {q.isError ? <p>The check did not answer. <button type="button" className="sx-link" onClick={() => void q.refetch()}>Retry</button></p>
          : !c ? <p className="tt-wait">Checking the payee on chain…</p>
            : <>
              <div className="tt-stamp"><Stamp key={c.verdict + pick} text={WORD[c.verdict] ?? c.verdict} tone={toneOf(c.verdict)} size="lg" /></div>
              {c.verified_name && c.verified_name !== ex.name ? <p className="tt-names">Invoice says <b>{ex.name}</b>. The account is registered to <b>{c.verified_name}</b>.</p> : null}
              <ul className="tt-checks">
                {(c.checks ?? []).filter((x) => !/stand-?in|not proven/i.test(x.detail || '')).slice(0, 5).map((x) => <li key={x.id} className={x.ok ? 'is-ok' : 'is-no'}>{x.detail || x.id}</li>)}
              </ul>
              <VerdictNext verdict={c.verdict} />
            </>}
      </div>
    </div>
    <TourReceipt id={`${pick}-${vk}`} ready={!!c} title="PayOnce · payee check" tone={vk === 'MATCH' ? 'ok' : 'bad'} stamp={vk === 'MATCH' ? 'MATCH · PAYABLE' : 'REFUSED'} rows={[
      { k: 'Invoice name', v: ex.name },
      { k: 'Account', v: <a href={`https://ccdexplorer.io/testnet/account/${ex.payee}`} target="_blank" rel="noreferrer">{short(ex.payee)}</a> },
      ...(c?.verified_name ? [{ k: 'Registered to', v: c.verified_name }] : []),
      { k: 'Verdict', v: vk ? vk.replace('_', ' ') : '…', tone: vk === 'MATCH' ? 'ok' : 'bad' },
      { k: 'Decision', v: vk === 'MATCH' ? 'pay once' : vk === 'CLOSE_MATCH' ? 'hold, ask a person' : 'hard stop before signing', tone: vk === 'MATCH' ? 'ok' : 'bad' },
      { k: 'Network', v: 'Concordium testnet' },
      { k: 'Checked at', v: q.dataUpdatedAt ? `${new Date(q.dataUpdatedAt).toISOString().slice(11, 19)} UTC` : '…' },
    ]} />
    </div>
  )
}

function LivePreview({ pick, setPick, onPending }: { pick: number; setPick: (n: number) => void; onPending: (b: boolean) => void }) {
  const ex = PREVIEW_EXAMPLES[pick]
  const q = useContractPreview(DEMO_ACCOUNT, ex.payee, ex.name, { payer: PREVIEW_PAYER })
  const d = q.data
  const waiting = !d && !q.isError
  useEffect(() => { onPending(waiting); return () => onPending(false) }, [waiting, onPending])
  const dk = d ? decisionKey(d) : undefined
  const dec = dk ? DECISION[dk] : null
  return (
    <div className="tt-live" data-testid="try-preview">
      <Chips pick={pick} setPick={setPick} />
      <div className="tt-two">
        <div className="tt-answer">
          <p className="tt-k">Verdict for “{brandName(ex.name)}”</p>
          {d ? <div className="tt-stamp"><Stamp key={d.verdict + pick} text={WORD[d.verdict] ?? d.verdict} tone={toneOf(d.verdict)} /></div> : <p className="tt-wait">Asking the contract, as a dry run…</p>}
          {dec ? <p className={`pvstep__dec is-${dec.tone}`}><span>Decision</span> <b>{dec.label}</b></p> : null}
          {d?.why ? <p className="tt-why">{d.why}</p> : null}
          <VerdictNext verdict={d?.verdict} />
        </div>
        <div className="tt-answer">
          <p className="tt-k">What the contract would do</p>
          <ul className="pv__runs">
            {(d?.contract?.dry_runs ?? []).map((r, i) => { const o = outcomeText(r); return <li key={`${r.step}-${i}`} className={`is-${o.tone}`}><span>{STEP_LABEL[r.step] ?? r.step}</span><b>{o.text}</b></li> })}
          </ul>
          <p className="tt-why">Node dry runs (InvokeInstance) on book {d?.contract?.book ?? '<13173,0>'}: the real contract on the current state. Nothing is signed or sent.</p>
        </div>
      </div>
      <div className="tt-receipts">
        <TourReceipt id={`pv-${pick}-${d?.verdict ?? ''}`} ready={!!d} tone={d?.verdict === 'MATCH' ? 'ok' : 'bad'} stamp={d?.verdict === 'MATCH' ? 'DRY RUN · PAYABLE' : 'DRY RUN · STOPPED'} title="Contract preview · dry run" rows={[
          { k: 'Invoice name', v: ex.name },
          { k: 'Verdict', v: d?.verdict?.replace('_', ' ') ?? '…', tone: d?.verdict === 'MATCH' ? 'ok' : 'bad' },
          { k: 'Decision', v: dec?.label ?? '…' },
          ...((d?.contract?.dry_runs ?? []).map((r, n) => { const o = outcomeText(r); return { k: `${n + 1}. ${(STEP_LABEL[r.step] ?? r.step).replace(/^(Registering|Recording) the /, '')}`.slice(0, 26), v: o.text, tone: (o.tone === 'ok' ? 'ok' : 'bad') as 'ok' | 'bad' } })),
          { k: 'Book', v: d?.contract?.book ?? '…' },
          { k: 'Signed or sent', v: 'nothing', tone: 'ok' },
        ]} />
      </div>
    </div>
  )
}

function Attacks() {
  const q = useAttacks()
  const b = baselines as unknown as { score: Record<string, { scenarios_correct: number; scenarios: number }> }
  return (
    <div className="tt-proof" data-testid="try-proof">
      <div className="tt-pair"><div>
      <div className="tt-nums" style={{ marginTop: 0 }}>
        <div><b>{q.data ? `${q.data.passed}/${q.data.total}` : '…'}</b><span>attacks refused, dry-run catalogue (live)</span></div>
        <div><b>{b.score.payonce.scenarios_correct}/{b.score.payonce.scenarios}</b><span>scenarios right vs the baselines</span></div>
      </div>
      <HeadToHead compact />
      </div><RefusalReceipt /></div>
      <p className="tt-links"><Link to="/app/proof/judges#break-it">Run all attacks yourself</Link> · <Link to="/proof#baselines">All baselines</Link></p>
    </div>
  )
}

export function TryTour() {
  useDocumentTitle('Try PayOnce, no wallet needed')
  const still = useReducedMotion()
  const [i, setI] = useState(0)
  // One invoice runs through the story: chapter 2 and chapter 3 show the same name, so the verdicts never contradict each other.
  const [pick, setPick] = useState(0)
  const [busy, setBusy] = useState(false)
  // True while this chapter's live check has not answered: Next stays locked until its result is on screen.
  const [checking, setChecking] = useState(false)
  const lastClick = useRef(0)
  const ch = CHAPTERS[i]
  const lock = useRef(0)
  const go = (n: number) => {
    const next = Math.max(0, Math.min(CHAPTERS.length - 1, n))
    if (next === i || busy) return
    if (next > i && checking) return
    const now = Date.now()
    if (now - lastClick.current < 300) return
    lastClick.current = now
    if (still) { setI(next); return }
    const token = ++lock.current
    setBusy(true)
    setI(next)
    window.setTimeout(() => { if (lock.current === token) setBusy(false) }, 400)
  }
  // Enter anywhere that is not a control behaves exactly like the Next button (same lock, same debounce).
  const goRef = useRef(go)
  goRef.current = go
  const iRef = useRef(i)
  iRef.current = i
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t && t.closest && t.closest('button, a, input, textarea, select, [role=button]')) return
      goRef.current(iRef.current + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const controls = (
        <div className="tt-ctl">
          <div className="tt-ctl__l">
            <button type="button" className="sx-cta sx-cta--ghost" onClick={() => go(i - 1)} disabled={busy || i === 0}><ArrowLeft size={16} aria-hidden /> Back</button>
            {i > 0 ? <button type="button" className="tt-restart" onClick={() => { lastClick.current = 0; setI(0); window.scrollTo({ top: 0 }) }} data-testid="try-restart">Back to start</button> : null}
          </div>
          {i < CHAPTERS.length - 1
            ? <button type="button" className="sx-cta" onClick={() => go(i + 1)} disabled={busy || checking} data-testid="try-next" aria-busy={busy || checking}>{checking ? 'Waiting for the check…' : <>Next: {CHAPTERS[i + 1].t}</>} <ArrowRight size={16} aria-hidden /></button>
            : null}
        </div>
  )
  return (
    <div className="po-app tt" data-testid="try-tour">
      <header className="tt-top">
        <div className="tt-left">
          <Link to="/" className="tt-brand" aria-label="PayOnce home">PayOnce</Link>
          <nav className="tt-menu" aria-label="Site">
            <Link to="/"><Home size={14} aria-hidden /> Home</Link>
            <Link to="/app"><LayoutDashboard size={14} aria-hidden /> Dashboard</Link>
          </nav>
        </div>
        <div className="tt-right">
          <Link to="/app/pay" className="tt-open tt-open--ghost" aria-label="Use with your wallet"><Wallet size={16} aria-hidden /> <span className="tt-open__full">Use with your wallet</span><span className="tt-open__short">Wallet</span></Link>
          <Link to="/" className="tt-open tt-exit" aria-label="Exit the tour" data-testid="try-exit"><X size={16} aria-hidden /> <span className="tt-open__full">Exit tour</span><span className="tt-open__short">Exit</span></Link>
        </div>
        <div className="tt-progress">
          <nav className="tt-nav" aria-label="Tour chapters">
            {CHAPTERS.map((c, n) => (
              <button key={c.k} type="button" title={`${n + 1}. ${c.t}`} className={`tt-dot${n === i ? ' is-now' : n < i ? ' is-done' : ''}`} onClick={() => { if (n < i || !checking) go(n) }} disabled={busy} aria-label={`${n + 1} of ${CHAPTERS.length}: ${c.t}`} aria-current={n === i ? 'step' : undefined} />
            ))}
          </nav>
          <p className="tt-now">{i + 1}/{CHAPTERS.length} <span>· {ch.t}</span></p>
        </div>
      </header>
      <main className="tt-main" id="main">
        {i === 0 ? <WatchLive /> : null}
        <AnimatePresence mode="wait">
          <motion.section key={ch.k} className="tt-card" initial={still ? false : { opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={still ? undefined : { opacity: 0, x: -24 }} transition={{ duration: 0.35 }} aria-labelledby="tt-h">
            <p className="tt-step">Chapter {i + 1} of {CHAPTERS.length} · {ch.t}</p>
            {ch.k === 'story' ? <>
              <h1 id="tt-h">Your agent is about to pay an invoice. PayOnce checks the payee first.</h1>
              <p className="tt-lead">A prompt can be talked into anything. An invoice can name anyone. PayOnce checks that the receiving account belongs to the name on the invoice, before the money moves, and pays only on a Match, exactly once.</p>
              <ol className="tt-story">
                <li><b>1</b> An invoice arrives with a name and an account.</li>
                <li><b>2</b> PayOnce compares the account with the name, on chain.</li>
                <li><b>3</b> Match pays once. Anything else stops or asks a person.</li>
              </ol>
            </> : null}
            {ch.k === 'verdicts' ? <>
              <h1 id="tt-h">Four answers, like EU banks give.</h1>
              <p className="tt-lead">Pick an invoice. The check runs live against Concordium testnet through our agent.</p>
              <LiveVerdicts pick={pick} setPick={setPick} onPending={setChecking} />
            </> : null}
            {ch.k === 'preview' ? <>
              <h1 id="tt-h">Preview before you pay.</h1>
              <p className="tt-lead">Before signing, see the verdict, the decision, and what the contract would do, as a dry run. It is the same invoice you picked in the last chapter: change it here to try another.</p>
              <LivePreview pick={pick} setPick={setPick} onPending={setChecking} />
            </> : null}
            {ch.k === 'once' ? <>
              <h1 id="tt-h">Paid once means once.</h1>
              <p className="tt-lead">The book records each invoice. When it is paid, the contract marks it Paid, and any second payment reverts. Agents also get a spend mandate: a per-purchase cap and a total budget, signed by the buyer.</p>
              <div className="tt-nums"><div><b>1</b><span>payment per invoice</span></div><div><b>0.1 CCD</b><span>per-purchase cap in the agent’s mandate</span></div><div><b>1 CCD</b><span>total budget</span></div></div>
              <PayOnceReceipts />
              <p className="tt-links"><Link to="/demo">Watch the 60-second run</Link></p>
            </> : null}
            {ch.k === 'receipt' ? <>
              <h1 id="tt-h">A receipt printed from the chain.</h1>
              <p className="tt-lead">Each payment gets a receipt with its transactions. Anyone can re-check it against the chain, with no keys.</p>
              <ReceiptPair />
              <p className="tt-links"><Link className="sx-link" to="/app/receipt/3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr/5025">Open a full receipt page and re-check it</Link> · <Link to="/mainnet">Mainnet page</Link></p>
            </> : null}
            {ch.k === 'quantum' ? <>
              <h1 id="tt-h">Proof that still holds after Q-day.</h1>
              <p className="tt-lead">Every PayOnce verdict receipt gets a post-quantum signature (ML-DSA-65 + SLH-DSA), anchored on Concordium. Pick a receipt and verify it here, in your browser.</p>
              <PqTourVerify />
              <Repro />
              <p className="tt-links"><Link to="/app/proof/quantum">All PQ receipts in the PQ Bridge</Link> · <a href="https://www.npmjs.com/package/payonce-pq-verify" target="_blank" rel="noreferrer">payonce-pq-verify on npm</a></p>
            </> : null}
            {ch.k === 'vault' ? <>
              <h1 id="tt-h">Break the Vault.</h1>
              <p className="tt-lead">100 testnet CCD. One post-quantum lock. The contract releases it only for a hash-based signature from our published root, checked on chain. Tamper with our published release and see the vault refuse it.</p>
              <TryBreak compact />
              <p className="tt-links"><a href="https://testnet.ccdscan.io/?dcount=1&dentity=contract&daddress=13231" target="_blank" rel="noreferrer">The vault contract on CCDScan</a> · <a href="https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=0b59b6f08ad5df7af621e76ae02b7a24c0a2f58bb62b4246fd9f841fedc045cb" target="_blank" rel="noreferrer">Our published release of lock 1</a></p>
            </> : null}
            {ch.k === 'agents' ? <>
              <h1 id="tt-h">Give your agent the check.</h1>
              <p className="tt-lead">Three ways in: an MCP server, the npm package, and a paid x402 check.</p>
              <HirePayOnce />
              <div className="tt-receipts"><NpmReceipt /></div>
            </> : null}
            {ch.k === 'proof' ? <>
              <h1 id="tt-h">Try to break it.</h1>
              <p className="tt-lead">Every attack runs against the live contract as a dry run. The baselines compare PayOnce with other ways to approve a supplier.</p>
              <Attacks />
            </> : null}
            {ch.k === 'done' ? <>
              <h1 id="tt-h">Everything you just saw, with the proof.</h1>
              <p className="tt-lead">Every link opens the real transaction or contract on a Concordium explorer, mainnet and testnet. Nothing here needs a wallet.</p>
              <ProofScreen />
            </> : null}
            {controls}
          </motion.section>
        </AnimatePresence>
      </main>
    </div>
  )
}
