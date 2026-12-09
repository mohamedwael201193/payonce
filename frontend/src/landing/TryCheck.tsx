// The 60-second judge path and the one-click check, right under the hero.
// TryCheck calls the real API (GET /api/p/:account/check): no canned result, and an honest error when it cannot be reached.
import { brandName } from '../lib/brand'
import { motion, useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { bringIntoView } from './scroll'
import { Link } from 'react-router-dom'
import { dashApi, type CheckPayee, type Verdict } from '../dash/contracts'
import { midTruncate } from '../app/Address'
import { EASE, Rise } from './bits'
import { FigLens, VerdictGlyph } from '../design/Figures'
import { spotMove } from '../design/spot'
import { Term } from '../design/Term'
import { VerdictNext } from './ClaimNudge'
import { WalletApiError } from '../wallet/api'

/** The PayOnce demo seller: bound on the v3 demo book, registered name "PayOnce Labs" (a labelled testnet stand-in). */
export const TRY_ACCOUNT = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB'
const REGISTERED = 'PayOnce Labs'

/** devmo: a real testnet business identity ("Verified by Test IDP (Business)", EG). Offered only once its company proof is bound on chain. */
export const REAL_ACCOUNT = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue'
const REAL_NAME = 'devmo'

type Payee = { account: string; registered: string; real: boolean; outside?: boolean }
const STANDIN: Payee = { account: TRY_ACCOUNT, registered: REGISTERED, real: false }
const REAL: Payee = { account: REAL_ACCOUNT, registered: REAL_NAME, real: true }
/** Outside user #1: a person outside the team who claimed a payee name from their own wallet (accept_payee 8d863161…). */
const OUTSIDE: Payee = { account: '4YxsSQCc2z27UJaaBDSM8Vc4JyeU7NEk3XnYdXWRvQaCrw8QZk', registered: 'John Doe', real: false, outside: true }

export const examplesFor = (p: Payee) => p.outside
  ? [{ label: 'The name they claimed', name: 'John Doe' }, { label: 'A near copy', name: 'Jon Doe' }, { label: 'A different company', name: 'Northwind Office Supplies' }]
  : p.real
  ? [{ label: 'The proven company name', name: REAL_NAME }, { label: 'A near copy', name: 'devm0' }, { label: 'A different company', name: 'Northwind Office Supplies' }]
  : [{ label: 'The registered name', name: REGISTERED }, { label: 'A near copy', name: 'PayOnce Lab' }, { label: 'A different company', name: 'Northwind Office Supplies' }]

/** True only when the chain says devmo is bound by a business-IDP proof (not a stand-in). */
export const isRealBusiness = (r: Pick<CheckPayee, 'verdict' | 'identity_kind' | 'standin'>) => r.verdict === 'MATCH' && r.identity_kind === 'business' && !r.standin

type Tone = 'ok' | 'warn' | 'bad'
export function stampText(r: Pick<CheckPayee, 'verdict' | 'payable' | 'verified_name'>): { word: string; line: string; tone: Tone; glyph: 'tick' | 'cross' | 'near' | 'ask' } {
  const v: Verdict = r.verdict
  if (v === 'MATCH' && r.payable) return { word: 'Match', line: 'The agent pays once.', tone: 'ok', glyph: 'tick' }
  if (v === 'MATCH') return { word: 'Not payable yet', line: 'The name fits, but the payee is not bound and matured yet. The agent waits.', tone: 'warn', glyph: 'ask' }
  if (v === 'CLOSE_MATCH') return { word: 'Close match', line: r.verified_name ? `Did you mean “${r.verified_name}”? The agent asks you first.` : 'Nearly the same name. The agent asks you first.', tone: 'warn', glyph: 'near' }
  if (v === 'NO_MATCH') return { word: 'No match', line: 'The agent pays nothing.', tone: 'bad', glyph: 'cross' }
  return { word: 'Not possible', line: 'Nothing proves who owns this account, so the agent refuses. Nothing is offered to sign.', tone: 'warn', glyph: 'ask' }
}

const D = (still: boolean, delay = 0): Record<string, never> => ({ initial: still ? false : { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 0.55, ease: EASE, delay: still ? 0 : delay } }) as never

function Stamp({ tone, glyph }: { tone: Tone; glyph: 'tick' | 'cross' | 'near' | 'ask' }) {
  const still = !!useReducedMotion()
  return (
    <motion.svg className={`po-stamp po-stamp--${tone}`} width="76" height="76" viewBox="0 0 72 72" aria-hidden
      initial={still ? false : { scale: 1.5, rotate: -14, opacity: 0 }} animate={{ scale: 1, rotate: -4, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 18 }}>
      <motion.circle cx="36" cy="36" r="32" fill="none" strokeWidth="3" {...D(still)} />
      {glyph === 'tick' ? <motion.path d="M22 37 L32 47 L51 26" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" {...D(still, 0.25)} /> : null}
      {glyph === 'cross' ? <><motion.path d="M25 25 L47 47" fill="none" strokeWidth="5" strokeLinecap="round" {...D(still, 0.25)} /><motion.path d="M47 25 L25 47" fill="none" strokeWidth="5" strokeLinecap="round" {...D(still, 0.4)} /></> : null}
      {glyph === 'near' ? <><motion.path d="M22 30 Q29 24 36 30 T50 30" fill="none" strokeWidth="4.5" strokeLinecap="round" {...D(still, 0.25)} /><motion.path d="M22 42 Q29 36 36 42 T50 42" fill="none" strokeWidth="4.5" strokeLinecap="round" {...D(still, 0.4)} /></> : null}
      {glyph === 'ask' ? <><motion.path d="M28 28 Q28 21 36 21 Q44 21 44 28 Q44 33 36 36 L36 41" fill="none" strokeWidth="4.5" strokeLinecap="round" {...D(still, 0.25)} /><motion.path d="M36 49 L36 50" fill="none" strokeWidth="6" strokeLinecap="round" {...D(still, 0.55)} /></> : null}
    </motion.svg>
  )
}

type State = { s: 'idle' } | { s: 'busy'; name: string } | { s: 'done'; name: string; r: CheckPayee } | { s: 'error'; name: string; msg: string }

/** One click, one real check: pick a name (or type one) and the agent says what it would do. */
export function TryCheck({ variant = 'section' }: { variant?: 'section' | 'hero' }) {
  const hero = variant === 'hero'
  const [name, setName] = useState(REGISTERED)
  const [st, setSt] = useState<State>({ s: 'idle' })
  const [slow, setSlow] = useState(false)
  const [payee, setPayee] = useState<Payee>(STANDIN)
  const [realReady, setRealReady] = useState(false)
  const [empty, setEmpty] = useState(false)
  useEffect(() => {
    let live = true
    // Warm the answer for the pre-filled name, so the first click returns from the server's cache.
    void dashApi.payeeCheck(TRY_ACCOUNT, REGISTERED).catch(() => {})
    dashApi.payeeCheck(REAL_ACCOUNT, REAL_NAME).then((r) => { if (live && r && isRealBusiness(r)) setRealReady(true) }).catch(() => {})
    return () => { live = false }
  }, [])
  // Hero only: once the answer is in, keep the result card fully on screen (the frame grows by its height).
  const resRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (st.s !== 'done') return
    const t = window.setTimeout(() => { if (resRef.current) bringIntoView(resRef.current, 24) }, 180)
    return () => window.clearTimeout(t)
  }, [hero, st])
  const pick = (p: Payee) => { setPayee(p); setName(p.registered); setSt({ s: 'idle' }) }
  const ACC = payee.account
  const EXAMPLES = examplesFor(payee)
  // The latest click wins; nothing is ever disabled while a check runs.
  const gen = useRef(0)
  const run = async (n: string) => {
    const asked = n.trim()
    if (!asked) { setEmpty(true); return }
    setEmpty(false)
    const my = ++gen.current
    setName(asked)
    setSt({ s: 'busy', name: asked })
    setSlow(false)
    const t = window.setTimeout(() => setSlow(true), 3000)
    try {
      const r = await dashApi.payeeCheck(ACC, asked)
      if (my === gen.current) setSt({ s: 'done', name: asked, r })
    } catch (e) {
      if (my !== gen.current) return
      const busy = e instanceof WalletApiError && /busy|slow|429|rate/i.test(e.message)
      setSt({ s: 'error', name: asked, msg: busy ? 'Concordium testnet is slow to answer for a moment. Your check was not run.' : 'Could not reach the test-network API just now. No result was invented.' })
    } finally {
      window.clearTimeout(t)
    }
  }
  const out = st.s === 'done' ? stampText(st.r) : null
  return (
    <div className={`po-try${hero ? ' po-try--hero' : ''}`} id="try" data-testid={hero ? 'hero-check' : undefined}>
      <div className="po-try__invoice" aria-label="An invoice to check">
        <div className="po-try__top"><b>{hero ? 'Check a payee, live' : 'Invoice'}</b><span>0.5 CCD · testnet</span></div>
        {hero ? null : <div className="po-try__line"><i /><i /></div>}
        <label className="po-try__field">
          <small>Name on the invoice</small>
          <input value={name} onChange={(e) => { setName(e.target.value); if (e.target.value.trim()) setEmpty(false) }} onKeyDown={(e) => { if (e.key === 'Enter') void run(name) }} maxLength={80} spellCheck={false} aria-label="Name on the invoice" />
        </label>
        <div className="po-try__chips po-try__payees" role="group" aria-label="Payee">
          <button type="button" className={!payee.real && !payee.outside ? 'is-on' : ''} onClick={() => pick(STANDIN)}>Test payee · test name</button>
          {realReady ? <button type="button" className={payee.real ? 'is-on' : ''} onClick={() => pick(REAL)}>A real business · devmo</button> : null}
          <button type="button" className={payee.outside ? 'is-on' : ''} onClick={() => pick(OUTSIDE)}>An outside user · own wallet</button>
        </div>
        <div className="po-try__pay"><small>Pay to</small><code>{midTruncate(ACC, 8, 6)}</code></div>
        <div className="po-try__chips" role="group" aria-label="Examples">
          {EXAMPLES.map((e) => (
            <button key={e.name} type="button" className={name === e.name ? 'is-on' : ''} onClick={() => void run(e.name)}>{e.label}</button>
          ))}
        </div>
        {empty || !name.trim() ? <p className="po-try__help" role="status" data-testid="try-help">Type the name that is on the invoice, for example {payee.registered}.</p> : null}
        <button className="po-btn po-btn--solid po-try__go" type="button" onClick={() => void run(name)}>
          {st.s === 'busy' ? 'Checking the chain…' : 'Check payee'}
        </button>
      </div>
      <div ref={resRef} className="po-try__result" aria-live="polite">
        {st.s === 'idle' ? <p className="po-try__hint">{hero ? 'Pick an example. The answer comes from the Concordium testnet, live.' : 'Pick an example. The agent checks the name against the account on the Concordium test network, then says what it would do.'}</p> : null}
        {st.s === 'busy' ? <p className="po-try__hint" role="status">{slow ? 'Waking the test-network API. The first check can take up to 20 seconds.' : 'Asking the registry…'}</p> : null}
        {st.s === 'error' ? (
          <div className="po-try__err" role="alert">
            <span>{st.msg}</span>
            <button type="button" className="po-try__retry" onClick={() => void run(st.name)} data-testid="try-retry">Retry</button>
          </div>
        ) : null}
        {st.s === 'done' && out ? (
          <motion.div key={`${st.name}-${st.r.checked_at}`} className={`po-try__verdict po-try__verdict--${out.tone}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} data-testid="try-verdict">
            <button type="button" className="po-try__x" aria-label="Dismiss this result" onClick={() => { gen.current += 1; setSt({ s: 'idle' }) }}>×</button>
            <Stamp tone={out.tone} glyph={out.glyph} />
            <div>
              <h3>{out.word}: <span>{out.line}</span></h3>
              {st.r.verdict === 'NO_MATCH' || st.r.verdict === 'CLOSE_MATCH' ? (
                <dl className="po-try__cmp" data-testid="try-compare">
                  <div><dt>On the invoice</dt><dd>{brandName(st.name)}</dd></div>
                  <div><dt>Registered name</dt><dd>{st.r.verified_name ?? payee.registered}</dd></div>
                </dl>
              ) : null}
              <p className="po-try__fine">
                A real check against <code>{midTruncate(ACC, 6, 4)}</code> on the test network.
                {payee.real && !st.r.standin ? <> The name comes from a zero-knowledge proof issued by <Term k="idp">Test IDP (Business)</Term>, anchored on chain.</> : null}{' '}
                <Link to={`/p/${ACC}?name=${encodeURIComponent(st.name)}`}>Open this payee ↗</Link>
              </p>
              <VerdictNext verdict={st.r.verdict} />
              {st.r.standin ? <p className="po-try__foot" data-testid="try-standin">* <Term k="standin">PayOnce test name</Term>: a test name on testnet.</p> : null}
            </div>
          </motion.div>
        ) : null}
      </div>
    </div>
  )
}

const PATH = [
  { n: 1, title: 'Try a check', time: 'about 10 s', text: 'Pick a name in the live check at the top of the home page. The chain answers Match, Close match or No match.', to: '/#try', label: 'Try a check', alt: { to: '/try', label: 'or take the 60 s tour' } },
  { n: 2, title: 'Run every attack live', time: 'about 20 s', text: 'One button sends every attack to the real contract as a dry run. Nothing is signed, nothing is paid.', to: '/app/proof/judges#break-it', label: 'Run everything', alt: { to: '/demo', label: 'or watch the live run' } },
  { n: 3, title: 'Verify it yourself', time: 'about 20 s', text: 'One command re-checks a payment and its post-quantum signed record against the chain. No account, no keys.', to: '#judges', label: 'Copy the command', alt: { to: '/app/pay', label: 'then pay from your wallet (3 min)' } },
] as const

/** Three numbered steps. The path is the same on every device: top to bottom. */
export function JudgePath() {
  const ref = useRef<HTMLOListElement>(null)
  const seen = useInView(ref, { once: true, amount: 0.3 })
  const still = useReducedMotion()
  return (
    <ol className="po-path po-path--3" ref={ref} aria-label="A 60-second path through PayOnce">
      {PATH.map((p, i) => (
        <motion.li key={p.n} initial={still ? false : { opacity: 0, y: 16 }} animate={seen || still ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 0.5, ease: EASE, delay: i * 0.09 }}>
          <span className="po-path__n" aria-hidden>{p.n}</span>
          <div>
            <h3>{p.title} <em>{p.time}</em></h3>
            <p>{p.text}</p>
            <p className="po-path__links">
              {p.to.startsWith('#')
                ? <a href={p.to} className="po-path__go">{p.label}</a>
                : <Link to={p.to} className="po-path__go">{p.label}</Link>}
              <Link to={p.alt.to} className="po-path__alt">{p.alt.label}</Link>
            </p>
          </div>
        </motion.li>
      ))}
    </ol>
  )
}

const VERDICTS = [
  { kind: 'match', word: 'Match', act: 'The agent pays, exactly once.', eg: '“PayOnce Labs” to the account PayOnce Labs bound.' },
  { kind: 'close', word: 'Close match', act: 'The agent stops and asks you.', eg: '“PayOnce Lab”: one letter off the registered name.' },
  { kind: 'no', word: 'No match', act: 'The agent pays nothing. No override.', eg: '“Northwind Office Supplies” on someone else’s account.' },
  { kind: 'unverified', word: 'Not possible', act: 'Nothing stands behind the account, so the agent asks.', eg: 'An account with no proven name and no binding.' },
] as const

/** The four answers, each drawn as the stamp it lands as. */
export function VerdictCards() {
  const still = useReducedMotion()
  return (
    <ol className="po-vcards" aria-label="The four answers" data-testid="verdict-cards">
      {VERDICTS.map((v, i) => (
        <motion.li key={v.kind} className={`po-vcard po-vcard--${v.kind} p-spot`} onPointerMove={spotMove}
          initial={still ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.6, ease: EASE, delay: i * 0.08 }}>
          <VerdictGlyph kind={v.kind} size={40} />
          <h3>{v.word}</h3>
          <p>{v.act}</p>
          <small>{v.eg}</small>
        </motion.li>
      ))}
    </ol>
  )
}

/** The four verdicts, then one real check to try. */
export function TrySection() {
  return (
    <section className="po-tryse po-section" id="verdicts" aria-labelledby="po-verdicts-h">
      <div className="po-wrap">
        <Rise as="h2" text={'Four answers.\nOnly one of them pays.'} className="po-h2" id="po-verdicts-h" />
        <p className="po-sec-lead">Every payment starts with one check: the name on the invoice against the account’s proven owner, read from the Concordium chain. <a href="#try" onClick={(e) => { const el = document.getElementById('try'); if (el) { e.preventDefault(); el.scrollIntoView({ block: 'center' }) } }}>Try a check above</a>, no wallet needed.</p>
        <VerdictCards />
      </div>
    </section>
  )
}

/** The judges’ path, at the end of the story. */
export function JudgePathSection() {
  return (
    <section className="po-tryse po-section po-pathse" id="start" aria-labelledby="po-path-h">
      <div className="po-wrap">
        <div className="po-pathse__head">
          <FigLens size={180} />
          <div>
            <Rise as="h2" text={'Judging? Sixty seconds,\nno wallet.'} className="po-h2" id="po-path-h" />
            <p className="po-sec-lead">Four steps, each one checkable without us. The judges page has the live attack runner, 41 attacks, one button.</p>
          </div>
        </div>
        <JudgePath />
      </div>
    </section>
  )
}
