import { markJourney } from '../shell/journeyProgress'
// /app first: an overview, then the actions. A first visit sees "Start here" with three paths, the books,
// the checks it ran and the agent's real payments; the guided wizard is entered on purpose, never restored mid-way.
// /claim shows the company checklist instead, with the button on the first step that is not done.
import { Link } from 'react-router-dom'
import { useReducedMotion, motion } from 'framer-motion'
import { useAgentRun, inboxRows, stamp } from '../landing/AgentInbox'
import { FigTray, VerdictGlyph } from '../design/Figures'
import { glyphOf } from '../design/VerdictChips'
import { ReceiptPrinter } from '../design/ReceiptPrinter'
import { CountUp } from '../design/CountUp'
import { Term } from '../design/Term'
import { spotMove } from '../design/spot'
import { midTruncate } from '../app/Address'
import { CopyAddress } from './CopyAddress'
import type { CheckPayee } from './contracts'
import '../design/design.css'

export const CHECKS_KEY = 'po.dash.checks'
export type CheckLog = { at: string; to: string; name: string; verdict: CheckPayee['verdict']; payable: boolean; sid?: string; earlier?: boolean }

export function checksKey(account?: string | null): string {
  return account ? `${CHECKS_KEY}:${account}` : `${CHECKS_KEY}:anon`
}

function sessionId(): string {
  try {
    let s = sessionStorage.getItem('po.dash.sid')
    if (!s) {
      s = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      sessionStorage.setItem('po.dash.sid', s)
    }
    return s
  } catch { return 'anon' }
}

export function readChecks(account?: string | null): CheckLog[] {
  try {
    const v = JSON.parse(localStorage.getItem(checksKey(account)) ?? '[]')
    if (!Array.isArray(v)) return []
    const sid = sessionId()
    return v.slice(0, 6).map((c: CheckLog) => ({
      ...c,
      earlier: !!c.earlier || (!!c.sid && c.sid !== sid),
    }))
  } catch { return [] }
}
export function logCheck(c: CheckLog, account?: string | null) {
  markJourney('check', account)
  try {
    const entry = { ...c, sid: sessionId(), earlier: false }
    const prev = readChecks(account).map(({ earlier: _e, ...rest }) => rest)
    localStorage.setItem(checksKey(account), JSON.stringify([entry, ...prev].slice(0, 6)))
  } catch { /* private mode */ }
}
/** Everything the demo remembers in this browser, except the dashboard flag itself. */
export function resetDemoStorage() {
  try {
    const drop: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? ''
      if (k.startsWith('payonce.') || k.startsWith('po.dash') || k.startsWith('po.milestone') || k === 'po.receipt-seen') drop.push(k)
    }
    drop.forEach((k) => localStorage.removeItem(k))
  } catch { /* private mode */ }
}

const VERDICT_WORD: Record<CheckPayee['verdict'], string> = { MATCH: 'Match', CLOSE_MATCH: 'Close match', NO_MATCH: 'No match', UNVERIFIED: 'Not possible' }
export { VerdictChips, glyphOf } from '../design/VerdictChips'
export const GUIDE = [
  { n: 0, t: 'Connect a wallet', s: 'Concordium Wallet for Web 2.10+ or CryptoX. Free.' },
  { n: 1, t: 'Prove your name', s: 'Your wallet shares only the name (a person) or the legal name (a company).' },
  { n: 2, t: 'Become a payee', s: 'Sign once into the payee book. 0 CCD, PayOnce pays the fee.' },
  { n: 3, t: 'Get paid', s: 'Send an invoice to the payer agent. It checks your name, then pays you 1 test CCD.' },
  { n: 4, t: 'Your turn to pay', s: 'Now you are the payer: check a payee, then pay. No wallet needed to check.' },
  { n: 5, t: 'Your record', s: 'Every check and payment, with its transaction.' },
] as const

type Props = {
  acct: string | null
  done: boolean[]
  next: number
  claim: boolean
  proofKind: 'person' | 'business' | null
  checks: CheckLog[]
  onStart: (step: number) => void
}

export function Overview({ acct, done, next, claim, proofKind, checks, onStart }: Props) {
  const firstRun = !acct && checks.length === 0
  return (
    <div className="ov" data-testid="overview">
      {claim ? <ClaimChecklist acct={acct} done={done} proofKind={proofKind} onStart={onStart} /> : firstRun ? <StartHere onStart={onStart} /> : null}
      <div className="ov-grid">
        <section className="ov-tile p-spot" onPointerMove={spotMove} aria-labelledby="ov-checks">
          <header><h2 id="ov-checks">Your checks</h2>{checks.length ? <button type="button" className="ov-link" onClick={() => onStart(4)}>New check</button> : null}</header>
          {checks.length ? (
            <ul className="ov-list" data-testid="ov-checks">
              {checks.map((c) => (
                <li key={c.at}>
                  <VerdictGlyph kind={glyphOf(c.verdict)} size={22} />
                  <span><b>{VERDICT_WORD[c.verdict]}</b><small>“{c.name}” to {midTruncate(c.to, 5, 4)}</small>{c.earlier ? <small data-testid="check-earlier">Earlier on this account</small> : null}</span>
                  <time dateTime={c.at}>{new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                </li>
              ))}
            </ul>
          ) : (
            <div className="ov-empty">
              <FigTray size={150} />
              <p>No checks yet. A check reads the chain and answers right away. No wallet needed.</p>
              <button type="button" className="ds-btn" onClick={() => onStart(4)}>Run your first check</button>
            </div>
          )}
        </section>
        <AgentPayments />
        <section className="ov-tile p-spot" onPointerMove={spotMove} aria-labelledby="ov-books">
          <header><h2 id="ov-books">Books</h2></header>
          <p className="ov-sub">A <Term k="book">payee book</Term> is the contract that lists who may be paid.</p>
          <dl className="ov-books">
            <div><dt>Payee book <code>&lt;13173,0&gt;</code></dt><dd>Your testnet book. You bind and pay here.</dd></div>
            <div><dt>Live book <code>&lt;13172,0&gt;</code></dt><dd>The agent’s real testnet payments.</dd></div>
          </dl>
          {acct ? <p className="ov-acct"><span>Connected</span> <CopyAddress value={acct} /></p> : <p className="ov-acct"><span>No wallet connected.</span></p>}
        </section>
        <section className="ov-tile ov-tile--guide" aria-labelledby="ov-guide">
          <header><h2 id="ov-guide">Guided path, with your wallet</h2><span className="ov-meta">about 3 minutes</span></header>
          <ol className="ov-guide">
            {GUIDE.map((g) => {
              const state = done[g.n] && g.n < next ? 'done' : g.n === next ? 'next' : 'later'
              return (
                <li key={g.n} className={`is-${state}`}>
                  <span className="ov-guide__n" aria-hidden>{state === 'done' ? '✓' : g.n + 1}</span>
                  <span><b>{g.t}</b><small>{g.s}</small></span>
                  {state === 'next' ? <button type="button" className="ds-btn ds-btn--sm" onClick={() => onStart(g.n)} data-testid="guide-next">{g.n === 0 ? 'Start' : 'Continue'}</button> : null}
                  {state === 'done' ? <button type="button" className="ov-link" onClick={() => onStart(g.n)}>Open</button> : null}
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    </div>
  )
}

function StartHere({ onStart }: { onStart: (n: number) => void }) {
  const still = useReducedMotion()
  const paths = [
    { k: 'check', t: 'Check a payee', s: 'Pick an example and see Match, Close match, No match or Not possible, live from the chain.', time: '10 seconds, no wallet', act: <button type="button" className="ds-btn" onClick={() => onStart(4)} data-testid="start-check">Check a payee</button> },
    { k: 'watch', t: 'Watch the agent pay', s: 'A real run: one invoice paid exactly once, a lookalike account refused.', time: '40 seconds, no wallet', act: <Link className="ds-btn ds-btn--ghost" to="/demo">Watch the run</Link> },
    { k: 'claim', t: 'Get paid as a company', s: 'Prove your company’s legal name with Test IDP (Business), then let an agent pay you.', time: '3 minutes, wallet', act: <Link className="ds-btn ds-btn--ghost" to="/app/guide?claim=1">Start the checklist</Link> },
  ]
  return (
    <section className="ov-start" aria-labelledby="ov-start-h" data-testid="start-here">
      <div className="ov-start__head">
        <h2 id="ov-start-h">Start here</h2>
        <p>Three ways in. The first needs nothing at all.</p>
      </div>
      <ol className="ov-paths">
        {paths.map((p, i) => (
          <motion.li key={p.k} className="p-spot" onPointerMove={spotMove} initial={still ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 * i, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
            <span className="ov-paths__n" aria-hidden>{i + 1}</span>
            <h3>{p.t}</h3>
            <p>{p.s}</p>
            <small>{p.time}</small>
            {p.act}
          </motion.li>
        ))}
      </ol>
    </section>
  )
}

function AgentPayments() {
  const loaded = useAgentRun()
  const rows = loaded ? inboxRows(loaded.run) : []
  // Newest payment first: the agent pays the inbox in order, so the last one paid leads.
  const paid = rows.filter((r) => r.outcome === 'paid').sort((a, b) => b.order - a.order)
  const runAt = loaded ? loaded.run.finished_at ?? loaded.run.started_at : null
  const refused = rows.filter((r) => r.outcome === 'refused').length
  const top = paid[0]
  return (
    <section className="ov-tile ov-tile--pay p-spot" onPointerMove={spotMove} aria-labelledby="ov-pay">
      <header><h2 id="ov-pay">Agent payments</h2><Link className="ov-link" to="/app/proof/agent">Full run</Link></header>
      {!loaded ? <p className="ov-sub">Loading the agent’s last run…</p> : (
        <>
          <p className="ov-sub" data-testid="ov-run-at">
            {loaded.source === 'live' ? 'Latest run' : 'Recorded run'}{runAt ? <>, <time dateTime={runAt}>{stamp(runAt)}</time></> : null}. Newest payment first.
          </p>
          <ul className="ov-kpi" aria-label="The payer agent’s last run" data-testid="ov-kpis">
            <li className="is-ok"><b><CountUp value={paid.length} /></b><span>paid, exactly once each</span></li>
            <li className="is-bad"><b><CountUp value={refused} /></b><span>stopped before any money moved</span></li>
          </ul>
          {top ? (
            <ReceiptPrinter
              testid="ov-receipt"
              title={`Paid once to ${top.supplier}`}
              lines={[
                { k: 'Invoice', v: top.subject.length > 28 ? `${top.subject.slice(0, 27)}…` : top.subject },
                { k: 'Check', v: 'Match' },
                { k: 'Amount', v: top.amount ?? '—', strong: true },
                { k: 'Second payment', v: 'refused by contract' },
              ]}
              foot={top.href ? <Link to={top.href}>Open the receipt</Link> : null}
            />
          ) : null}
          {paid.length > 1 ? (
            <ul className="ov-list ov-list--slim">
              {paid.slice(1, 4).map((r) => <li key={r.key}><VerdictGlyph kind="match" size={20} /><span><b>{r.supplier}</b><small>{r.amount}</small></span>{r.href ? <Link to={r.href}>Receipt</Link> : null}</li>)}
            </ul>
          ) : null}
        </>
      )}
    </section>
  )
}

const WALLET_GUIDE = 'https://developer.concordium.software/en/mainnet/net/guides/create-identity.html'

function ClaimChecklist({ acct, done, proofKind, onStart }: { acct: string | null; done: boolean[]; proofKind: 'person' | 'business' | null; onStart: (n: number) => void }) {
  const business = proofKind === 'business'
  const items = [
    { t: 'Get a Test IDP (Business) identity', ok: business, go: 0, cta: 'I have it: connect my wallet' },
    { t: 'Connect the account made from it', ok: !!acct, go: 0, cta: 'Connect wallet' },
    { t: 'Prove the company’s legal name', ok: business, go: 1, cta: 'Prove the name' },
    { t: 'Become a payee (sign once, 0 CCD)', ok: done[2], go: 2, cta: 'Sign once' },
    { t: 'Get paid by the agent', ok: done[3], go: 3, cta: 'Send an invoice' },
  ]
  const first = items.findIndex((x) => !x.ok)
  return (
    <section className="ov-claim" aria-labelledby="ov-claim-h" data-testid="claim-checklist">
      <div className="ov-claim__head">
        <h2 id="ov-claim-h">Your checklist</h2>
        <p>{first < 0 ? 'All done. Agents can pay your company, once per invoice.' : `${first} of ${items.length} done. Next: ${items[first].t.charAt(0).toLowerCase() + items[first].t.slice(1)}.`}</p>
      </div>
      <ol className="ov-check">
        {items.map((x, i) => (
          <li key={x.t} className={x.ok ? 'is-done' : i === first ? 'is-next' : ''} data-testid={`claim-step-${i}`}>
            <span className="ov-guide__n" aria-hidden>{x.ok ? '✓' : i + 1}</span>
            <div>
              <b>{x.t}</b>
              {i === 0 ? (
                <details className="ov-where" open={first === 0}>
                  <summary>Where is Test IDP (Business) in the wallet?</summary>
                  <ol>
                    <li>Open Concordium Wallet for Web (browser extension, 2.10 or newer) and make sure it is on <b>Testnet</b>.</li>
                    <li>Go to <b>Identities</b> and press <b>+</b> (request a new identity).</li>
                    <li>In the list of identity providers, pick <b>Test IDP (Business)</b>. It sits next to the personal test provider.</li>
                    <li>Fill in your company details. On testnet any test values work; nothing is checked by a person.</li>
                    <li>When the identity shows as confirmed, go to <b>Accounts</b>, create an account and choose that identity.</li>
                  </ol>
                  <p>Menu names can differ slightly between wallet versions. <a href={WALLET_GUIDE} target="_blank" rel="noreferrer">Concordium’s identity guide</a></p>
                </details>
              ) : null}
            </div>
            {i === first ? <button type="button" className="ds-btn ds-btn--sm" onClick={() => onStart(x.go)} data-testid="claim-cta">{x.cta}</button> : null}
          </li>
        ))}
      </ol>
      {first < 0 ? <button type="button" className="ds-btn ds-btn--ghost" onClick={() => onStart(5)}>See your record</button> : null}
    </section>
  )
}
