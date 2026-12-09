import { journeyDoneUpTo, markJourney, useJourneyProgress, useMarkJourney } from '../shell/journeyProgress'
import { JourneyStepper } from '../shell/Journey'
// /app dashboard (behind the flag, see flag.ts): one linear flow, Get paid -> Pay.
// R0 Connect · R1 Prove your name · R2 Become a payee · R3 Get paid · R4 Your turn to pay (you are the agent) · R5 Your record.
// Real today: wallet connect, the name proof, check_payee, the relay prepare call, tx status.
// Every PLANNED call (contracts.ts) shows "not live yet" when the API answers 404; nothing is faked.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { receiptPath } from '../app/keys'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { WalletProvider, useWallet } from '../wallet/WalletContext'
import { walletApi, waitForTx, WalletApiError } from '../wallet/api'
import { WalletTooOld, walletErrorText } from '../wallet/types'
import { ChainRefused, payCcdV3 } from '../wallet/payV3'
import { useAccountInfo } from '../wallet/WalletUI'
import { RunConnect } from '../app/run/RunWallet'
import { FAKE_PAYEE } from '../app/run/flow'
import { AGENTS } from '../app/identity'
import { midTruncate } from '../app/Address'
import { useDocumentTitle } from '../app/hooks'
import { NRG, eurOfNrg } from '../lib/feeEur'
import { NotShipped, dashApi, type CheckPayee, type GetPaidJob, type RedirectResult, type RecordItem } from './contracts'
import { HumanGate } from './gates'
import { Services } from './Services'
import { lookalike } from './lookalike'
import { acceptPayeeParamHex, isAccountAddress, NOT_AN_ADDRESS } from './params'
import { ChainBar, CheckTicks, HoldRing, PayeeDiff, Stamp, useTxStatus } from './motion'
import { Overview, VerdictChips, logCheck, readChecks, resetDemoStorage, type CheckLog } from './Overview'
import { CopyAddress } from './CopyAddress'
import { Term } from '../design/Term'
import { PayPreview } from '../shell/PayPreview'
import '../app/run/run.css'
import './dash.css'

export const DEMO_SELLER = AGENTS[0].owner
const EXPLORER_TX = 'https://ccdexplorer.io/testnet/transaction/'
const short = (a: string) => midTruncate(a, 6, 6)
const EUDEMO_MICRO = '10000'
type PayRail = 'ccd' | 'eudemo'
const MIN_PAY_CCD_MICRO = 100_000
const MAX_PAY_CCD_MICRO = 1_000_000
export function ccdAmountLabel(micro: number): string {
  const n = micro / 1_000_000
  const extra = Number.isInteger(n) ? 0 : 1
  return `${n.toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: extra })} CCD`
}
const amountMicroOf = (rail: PayRail, ccdMicro: number) => (rail === 'eudemo' ? EUDEMO_MICRO : String(ccdMicro))
const amountLabelOf = (rail: PayRail, ccdMicro: number) => (rail === 'eudemo' ? '0.01 EUDemo' : ccdAmountLabel(ccdMicro))
const clampPayCcdMicro = (n: number) => {
  if (!Number.isFinite(n)) return MAX_PAY_CCD_MICRO
  return Math.min(MAX_PAY_CCD_MICRO, Math.max(MIN_PAY_CCD_MICRO, Math.round(n)))
}
/** First completed EUDemo VoP run, 28 Nov 2026. Re-reserve was refused -16. */
const EUDEMO_REPLAY_TX = '5fac785d9174277ef182a427242c3fb6fc8fadfaa0e8d68799f075d48c012fbd'
const EUDEMO_EVIDENCE = '/evidence/eudemo-vop-run-2026-11-28.json'

const CCD_STAGE = {
  ack: 'First, acknowledge this payee in your wallet. PayOnce pays the fee.',
  'ack-wait': 'Acknowledged. Waiting for the chain to finalise it (about 10 seconds).',
  pay: 'Approve the payment in your wallet. PayOnce pays the network fee.',
  'pay-wait': 'Sent. The chain takes about 10 seconds to finalise it.',
} as const
const ccdStage = (amount: string) => ({
  ...CCD_STAGE,
  pay: `Approve the payment in your wallet: ${amount} to the payee. PayOnce pays the network fee. The wallet window may open behind this page.`,
})

function rejectOf(e: unknown): { code: number; name?: string } | null {
  const msg = e instanceof Error ? e.message : String(e)
  const m = /reject(?: code)?\s+(-?\d+)/i.exec(msg)
  return m ? { code: Number(m[1]) } : null
}
type OutLegs = { ack?: string; reserve?: string; transfer?: string; confirm?: string; replay?: string; replayCode?: number | null; replayName?: string; replayMsg?: string }

/** The acknowledge_payee transaction of a pay: shown as soon as it is sent, before the payment itself. */
export function AckLeg({ hash }: { hash?: string }) {
  return hash ? <Tx hash={hash} label="acknowledge_payee" /> : null
}

/** The EUDemo legs after the transfer. */
export function PayLegs({ legs }: { legs: Pick<OutLegs, 'reserve' | 'confirm'> }) {
  return (
    <>
      {legs.reserve ? <Tx hash={legs.reserve} label="reserve_plt" /> : null}
      {legs.confirm ? <Tx hash={legs.confirm} label="confirm_plt" /> : null}
    </>
  )
}

/** The CCD rail's note: the fee in CCD and euros, with its source. */
export function CcdRailNote({ amount = '1 CCD' }: { amount?: string }) {
  return (
    <>
      <p className="ds-note" data-testid="fee-free"><b>Free for you: PayOnce sponsors the fee.</b> You send only the {amount}, once. Your wallet shows the sponsor before you sign.</p>
    </>
  )
}

/** Stays visible from the pay click until the transaction is submitted, and on the confirm step. */
export function WalletWindowHint() {
  return (
    <p className="ds-nowallet" data-testid="wallet-window-hint" role="status">
      Approve in your Concordium Wallet window — it may open behind this page. Leave this message on screen until the wallet has submitted the transaction.
    </p>
  )
}

/** An account with no proven name and no payee binding: the check answers "Not possible". */
export const UNPROVEN_ACCOUNT = '3cjnRyk51g6b3ox6Ez64KrFxC69TCjthnxKL2PDTA5q6rvJh8n'
/** One-click examples on "Your turn to pay": one per verdict. `to` null = the PayOnce Labs demo account. */
export const PAY_EXAMPLES = [
  { label: 'The real payee', name: 'PayOnce Labs', to: null, expect: 'Match: you can pay' },
  { label: 'Try a lookalike', name: 'PayOnce Lab', to: null, expect: 'Close match: you decide' },
  { label: 'A different company', name: 'Acme Corp', to: null, expect: 'No match: nothing is paid' },
  { label: 'An unproven account', name: 'PayOnce Labs', to: UNPROVEN_ACCOUNT, expect: 'Not possible: nothing stands behind it' },
] as const

export const STEPS = [
  { key: 'connect', label: 'Connect', group: 'get' },
  { key: 'prove', label: 'Prove your name', group: 'get' },
  { key: 'payee', label: 'Become a payee', group: 'get' },
  { key: 'paid', label: 'Get paid', group: 'get' },
  { key: 'pay', label: 'Your turn to pay', group: 'pay' },
  { key: 'record', label: 'Your record', group: 'pay' },
] as const

type Async<T> = { s: 'idle' } | { s: 'busy'; note: string } | { s: 'done'; v: T } | { s: 'error'; msg: string } | { s: 'pending'; route: string }

function errOf(e: unknown): Async<never> {
  if (e instanceof NotShipped) return { s: 'pending', route: e.route }
  if (e instanceof WalletTooOld || e instanceof ChainRefused) return { s: 'error', msg: e.message }
  if (e instanceof WalletApiError) return { s: 'error', msg: e.message }
  return { s: 'error', msg: walletErrorText(e) }
}

export function Pending({ route }: { route: string }) {
  return <p className="ds-pending" data-testid="not-live"><span aria-hidden>◌</span> Not live yet <code>{route}</code></p>
}

function State<T>({ a, children, onRetry }: { a: Async<T>; children?: (v: T) => React.ReactNode; onRetry?: () => void }) {
  if (a.s === 'busy') return <p className="ds-busy" role="status"><span className="rn-spin" aria-hidden />{a.note}</p>
  if (a.s === 'error') return (
    <div className="ds-err ds-err--row" role="alert">
      <span>{a.msg}</span>
      {onRetry ? <button type="button" className="ds-btn ds-btn--sm ds-btn--ghost" onClick={onRetry} data-testid="retry">Retry</button> : null}
    </div>
  )
  if (a.s === 'pending') return <Pending route={a.route} />
  if (a.s === 'done' && children) return <>{children(a.v)}</>
  return null
}

function Tx({ hash, label }: { hash: string; label?: string }) {
  return (
    <span className="ds-txwrap">
      {label ? <span className="ds-tx__label">{label}</span> : null}
      <a className="ds-tx" href={EXPLORER_TX + hash} target="_blank" rel="noreferrer">View on CCDExplorer <code>{short(hash)}</code> ↗</a>
    </span>
  )
}

/** The explorer page the full-hash link opens (QA R18: label and URL now both say CCDExplorer). */
export const FULLTX_URL = EXPLORER_TX

/** The full transaction hash, copyable text, with a CCDExplorer link (QA: the label said CCDScan). Never shortened. */
export function FullTx({ hash, label }: { hash: string; label: string }) {
  return (
    <div className="ds-fulltx">
      <small>{label}</small>
      <code className="ds-fulltx__hash">{hash}</code>
      <a className="ds-tx" href={EXPLORER_TX + hash} target="_blank" rel="noreferrer">View on CCDExplorer <code>{short(hash)}</code> ↗</a>
    </div>
  )
}

const bindKey = (account: string) => `payonce.dash.bindTx.${account}`
export function rememberBindTx(account: string, hash: string) {
  try { localStorage.setItem(bindKey(account), hash) } catch { /* private mode */ }
}
export function recallBindTx(account: string): string | null {
  try {
    const h = localStorage.getItem(bindKey(account))
    return h && /^[0-9a-f]{64}$/i.test(h) ? h : null
  } catch { return null }
}

/** The new-payee hold in one line, with a "why?" (an outside user asked what it is and why they must wait). */
export function HoldWhy({ secs = 90, done = false }: { secs?: number; done?: boolean }) {
  const wait = secs >= 3600 ? `${Math.round(secs / 3600)} h` : `${secs} s`
  return (
    <details className="ds-holdwhy" data-testid="hold-why" data-state={done ? 'done' : 'running'}>
      <summary>{done ? 'Why is there a hold?' : `A new payee waits ${wait} before any agent pays it. Why?`}</summary>
      <p>So a hijacked or mistaken binding can be spotted and cancelled before any money moves, like a bank’s cooling-off for a new beneficiary. It happens once per binding: later payments to you are instant. On this testnet book the hold is 90 seconds; a production book sets 24 hours or more when it is created.</p>
    </details>
  )
}

/** After Sent: follows the payee book itself (Bound, then the hold, then the real check) so the page shows what the chain did. */
export function BindProgress({ account, name, txHash }: { account: string; name: string; txHash: string | null }) {
  const statusQ = useQuery({
    queryKey: ['bind-status', account],
    queryFn: () => dashApi.payeeStatus(account),
    refetchInterval: (q) => (q.state.data?.status === 'Bound' ? false : 3000),
  })
  const st = statusQ.data
  const hash = txHash || (st?.tx_hash && /^[0-9a-f]{64}$/i.test(st.tx_hash) ? st.tx_hash : null)
  const tx = useTxStatus(hash)
  const endsAt = st?.status === 'Bound' && st.hold_ends_at ? Date.parse(st.hold_ends_at) : null
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (endsAt == null || endsAt <= Date.now()) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [endsAt])
  const holding = endsAt != null && endsAt > now
  const bound = st?.status === 'Bound'
  const checkQ = useQuery({
    queryKey: ['bind-check', account, name],
    enabled: bound && !holding && name.trim().length > 0,
    queryFn: () => dashApi.payeeCheck(account, name),
  })
  return (
    <div className="ds-run" data-testid="bind-progress">
      {bound ? <p className="ds-note" data-testid="bound-label"><b>Bound</b> by your signature.</p> : null}
      {hash ? <FullTx hash={hash} label="accept_payee transaction" /> : null}
      {tx.phase === 'refused' ? (
        <p className="ds-err" role="alert">The chain refused this transaction{tx.reject ? `: ${tx.reject.name} (${tx.reject.code})` : ''}. Nothing changed. Try again.</p>
      ) : !bound ? (
        <p className="ds-note" role="status">{hash ? 'Sent. Waiting for the chain to record it (usually under a minute)…' : 'Looking up your payee record…'}</p>
      ) : holding ? (
        <>
          <HoldRing endsAt={st!.hold_ends_at!} totalSecs={st!.hold_secs || 90} />
          <HoldWhy secs={st!.hold_secs || 90} />
        </>
      ) : checkQ.data ? (
        <VerdictBlock check={checkQ.data} />
      ) : (
        <p className="ds-note" role="status">The hold is over. Running the check…</p>
      )}
    </div>
  )
}

/** Invoice-name checks share one label. legal_name can be ok on a Close match while
    book_name_matches_invoice fails, which used to paint the same row twice (pass + fail). */
const NAME_VS_INVOICE = new Set(['name_match', 'legal_name', 'book_name_matches_invoice'])

export function checksOf(c: CheckPayee) {
  const plain: Record<string, string> = {
    account_exists: 'Account exists',
    account_identity: 'Backed by an identity',
    name_proof: 'Name proven by the payee',
    proof_valid: 'Name proven by the payee',
    name_match: 'Name matches the invoice',
    legal_name: 'Name matches the invoice',
    book_name_matches_invoice: 'Name matches the invoice',
    payee_book_bound: 'Bound by the payee’s signature',
    cooling_off_over: 'Hold finished',
    proof_anchor: 'The proof matches the book',
    proof_belongs_to_payee: 'The proof belongs to this account',
    proof_issuer: 'The proof is from an identity provider',
    book_name_matches_proof: 'The book name matches the proof',
  }
  const rows: { ok: boolean; text: string; wait?: boolean; skip?: boolean; warn?: boolean; notice?: boolean }[] = []
  const bound = c.checks.some((x) => x.id === 'payee_book_bound' && x.ok)
  const seen = new Map<string, number>()
  const push = (ok: boolean, text: string) => {
    const i = seen.get(text)
    if (i == null) { seen.set(text, rows.length); rows.push({ ok, text }); return }
    rows[i].ok = rows[i].ok && ok
  }
  let nameOk: boolean | null = null
  for (const x of c.checks) {
    if (/stand-?in/i.test(`${x.id} ${x.detail ?? ''}`) || /TESTNET STAND-IN/i.test(x.detail ?? '')) {
      rows.push({ ok: false, notice: true, text: x.detail?.replace(/TESTNET STAND-IN:?\s*/i, '').trim() || 'Testnet test name: legal name declared by PayOnce' })
      continue
    }
    if (NAME_VS_INVOICE.has(x.id)) {
      // Close match is not a pass on "Name matches the invoice"
      const exact = x.ok && c.verdict === 'MATCH'
      nameOk = nameOk == null ? exact : nameOk && exact
      continue
    }
    if (x.id === 'cooling_off_over' && !x.ok && bound) { rows.push({ ok: false, wait: true, text: 'Hold running: a new payee waits before agents pay' }); continue }
    if (x.id === 'cooling_off_over' && !x.ok && !bound) { rows.push({ ok: false, skip: true, text: 'Hold not started' }); continue }
    push(x.ok, plain[x.id] ?? x.detail)
  }
  if (nameOk != null && c.verdict === 'CLOSE_MATCH') {
    // A Close match is not a failure and not a pass: one amber row, never a red cross under a "Close match" stamp.
    const after = rows.findIndex((r) => r.text === 'Hold finished' || r.wait || r.skip)
    const row = { ok: false, warn: true, text: 'Name on the invoice: close, not exact' }
    if (after >= 0) rows.splice(after + 1, 0, row)
    else rows.push(row)
  } else if (nameOk != null) {
    const i = rows.findIndex((r) => r.text === 'Name matches the invoice')
    const row = { ok: nameOk, text: 'Name matches the invoice' }
    if (i < 0) {
      const after = rows.findIndex((r) => r.text === 'Hold finished' || r.wait || r.skip)
      if (after >= 0) rows.splice(after + 1, 0, row)
      else rows.push(row)
    } else rows[i].ok = rows[i].ok && nameOk
  }
  return rows
}

export function stampFor(check: CheckPayee): { verdict: CheckPayee['verdict']; word?: string; tone?: 'ok' | 'warn' | 'bad'; sub?: string; shown: string } {
  if (check.verdict === 'MATCH' && !check.payable) {
    const bound = check.checks.some((x) => x.id === 'payee_book_bound' && x.ok)
    const holdOver = check.checks.some((x) => x.id === 'cooling_off_over' && x.ok)
    if (bound && !holdOver) {
      return { verdict: check.verdict, word: 'On hold', tone: 'warn', sub: 'A new payee waits before an agent will pay it', shown: 'HOLD' }
    }
    return { verdict: check.verdict, word: 'Not bound', tone: 'warn', sub: check.verified_name ?? 'Name matches, but this account is not a payee yet', shown: 'NOT_BOUND' }
  }
  if (check.verdict === 'CLOSE_MATCH') {
    return { verdict: check.verdict, word: 'Close match', tone: 'warn', shown: 'CLOSE_MATCH' }
  }
  if (check.verdict === 'NO_MATCH') return { verdict: check.verdict, shown: check.verdict }
  return { verdict: check.verdict, sub: check.verdict === 'MATCH' ? (check.verified_name ?? undefined) : undefined, shown: check.verdict }
}

/** One sentence under the stamp. The API's "Match: the account belongs to…" is about the name only; it must not sit
    under a "Not bound" stamp. */
export function reasonFor(check: CheckPayee): string | null {
  if (check.verdict === 'MATCH' && !check.payable) {
    const bound = check.checks.some((x) => x.id === 'payee_book_bound' && x.ok)
    return bound
      ? 'Agents wait until the hold ends, then pay. Nothing is needed from you.'
      : 'It must sign the payee book and finish the hold before PayOnce will pay it.'
  }
  if (check.verdict === 'CLOSE_MATCH') return 'The names are close, not the same. Confirm with the payee before paying.'
  if (check.verdict === 'NO_MATCH') return 'The account belongs to someone else. There is no override.'
  if (check.verdict === 'UNVERIFIED') return 'No proven name and no payee binding stand behind this account.'
  return null
}

/** The one verdict line: what the answer is and what the agent does. */
export function headlineFor(check: CheckPayee): string {
  const st = stampFor(check)
  if (st.shown === 'HOLD') return 'On hold: a new payee waits before an agent pays it'
  if (st.shown === 'NOT_BOUND') return 'The name matches, but this account is not a payee yet'
  if (check.verdict === 'MATCH') return `Match: safe to pay${check.verified_name ? ` “${check.verified_name}”` : ''}, once`
  if (check.verdict === 'CLOSE_MATCH') return check.verified_name ? `Close match. Did you mean “${check.verified_name}”?` : 'Close match: the agent asks you first'
  if (check.verdict === 'NO_MATCH') return 'No match: the agent pays nothing'
  return 'Not possible: nothing stands behind this account'
}

export function VerdictBlock({ check, onDismiss }: { check: CheckPayee; onDismiss?: () => void }) {
  const st = stampFor(check)
  const why = reasonFor(check)
  const rows = checksOf(check)
  const invoiceName = check.subject?.invoice_name ?? ''
  const compare = (check.verdict === 'CLOSE_MATCH' || check.verdict === 'NO_MATCH') && invoiceName
  return (
    <div className={`ds-verdict ds-verdict--${st.tone ?? (check.verdict === 'MATCH' ? 'ok' : check.verdict === 'NO_MATCH' ? 'bad' : 'warn')}`} data-testid="verdict" data-verdict={st.shown}>
      {onDismiss ? <button type="button" className="ds-verdict__x" aria-label="Dismiss this result" onClick={onDismiss} data-testid="verdict-dismiss">×</button> : null}
      <div className="ds-verdict__stamp">
        <div className="ds-stamp-slot">
          <Stamp verdict={st.verdict} word={st.word} tone={st.tone} sub={st.sub} />
        </div>
        <div className="ds-verdict__text">
          <p className="ds-verdict__line" data-testid="verdict-line">{headlineFor(check)}</p>
          {why ? <p className="ds-note ds-verdict__why">{why}</p> : null}
          {compare ? (
            <dl className="ds-compare" data-testid="verdict-compare">
              <div><dt>On the invoice</dt><dd>{invoiceName}</dd></div>
              <div><dt>{check.verified_name ? 'Verified name' : check.declared_name ? 'Declared name' : 'Registered name'}</dt><dd>{check.verified_name ?? (check.declared_name ? `${check.declared_name} (declared by the seller, not an identity-provider attribute)` : 'none proven')}</dd></div>
            </dl>
          ) : null}
        </div>
      </div>
      <CheckTicks items={rows} />
      {rows.some((r) => r.wait) ? <HoldWhy /> : null}
      {rows.some((r) => r.text === 'Hold finished') ? <HoldWhy done /> : null}
      {check.standin ? <p className="ds-foot" data-testid="standin-foot"><Term k="standin">PayOnce test name</Term>: declared by PayOnce for this testnet account.</p> : null}
    </div>
  )
}

/** First unfinished step after a reload: Connect is 0 (no account). Never past Get paid (3). */
export function firstOpenStep(hasProof: boolean, bound: boolean) {
  if (!hasProof) return 1
  if (!bound) return 2
  return 3
}

/** A tick only on a finished step already behind the active one: never ahead of it, never on the active pill. */
export function railTicked(i: number, step: number, done: boolean) {
  return done && i < step
}

function Rail({ step, done, go, canGo }: { step: number; done: boolean[]; go: (n: number) => void; canGo: (n: number) => boolean }) {
  // QA: the active step showed ✓ while its content was still on screen, and a later step could tick on a reload
  // before the flow had caught up. Ticks stay behind the active pill; the active pill is drawn in place.
  return (
    <ol className="ds-rail" aria-label="Progress">
      {STEPS.map((s, i) => {
        const now = i === step
        const ticked = railTicked(i, step, done[i])
        return (
          <li key={s.key} className={`${now ? 'is-now' : ''} ${ticked ? 'is-done' : ''} ${i === 4 ? 'is-split' : ''}`}>
            <button onClick={() => canGo(i) && go(i)} disabled={!canGo(i)} aria-current={now ? 'step' : undefined}>
              <span className="ds-rail__dot">{ticked ? '✓' : i + 1}</span>
              <span className="ds-rail__label">{s.label}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

function Card({ k, title, children }: { k: string; title: string; children: React.ReactNode }) {
  const still = useReducedMotion()
  return (
    <motion.section key={k} className="ds-card" initial={still ? false : { opacity: 0, y: 16, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={still ? undefined : { opacity: 0, y: -10 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
      <h2 className="ds-h2">{title}</h2>
      {children}
    </motion.section>
  )
}

function Flow() {
  const here = useLocation().pathname
  useDocumentTitle(`${/^\/app\/get-paid/.test(here) ? 'Get verified' : /^\/app\/guide/.test(here) ? 'Guided path' : 'Pay an invoice'} · PayOnce`)
  const w = useWallet()
  const qc = useQueryClient()
  const acct = w.session?.account ?? null
  const bal = useAccountInfo(acct)
  const proofQ = useQuery({ queryKey: ['payee-proof', acct], enabled: !!acct, queryFn: () => dashApi.payeeProof(acct!) })
  const proof = proofQ.data?.proof ?? null
  const [params] = useSearchParams()
  const payParam = params.get('pay') ?? params.get('payee')
  const { pathname } = useLocation()
  // /app/pay opens the payer path ("Your turn to pay"); /app/get-verified opens the payee path.
  const routeStep = /^\/app\/pay\/?$/.test(pathname) ? 4 : null
  const payerRoute = /^\/app\/pay\/?$/.test(pathname)
  const journeyProgress = useJourneyProgress(acct)
  const [step, setStep] = useState(payParam ? 4 : routeStep ?? 0)
  // R20: /app opens on the overview, never mid-wizard. The wizard is entered on purpose (or by a ?pay= link).
  // R21: /app/guide?flow=1 opens the guided wizard straight away (the shell's Check page links here).
  const [view, setView] = useState<'home' | 'flow'>(payParam || routeStep !== null || params.get('flow') === '1' ? 'flow' : 'home')
  const [checks, setChecks] = useState<CheckLog[]>(() => readChecks(acct))
  const [payCcdMicro, setPayCcdMicro] = useState(MAX_PAY_CCD_MICRO)
  // /claim (= /app?dash=1&claim=1): the business-identity path, preset to Company.
  const claim = params.get('claim') === '1' || /^\/app\/(get-verified|get-paid)\/?$/.test(pathname)
  const [kind, setKind] = useState<'person' | 'business'>(claim || params.get('kind') === 'business' ? 'business' : 'person')
  const [prove, setProve] = useState<Async<true>>({ s: 'idle' })
  const [bind, setBind] = useState<Async<string>>({ s: 'idle' })
  const [bindTx, setBindTx] = useState<string | null>(null)
  const [bindAt, setBindAt] = useState(0)
  const bindSt = useTxStatus(bindTx)
  const [bound, setBound] = useState(false)
  const [statusHash, setStatusHash] = useState<string | null>(null)
  const [invoice, setInvoice] = useState('')
  const [job, setJob] = useState<Async<GetPaidJob>>({ s: 'idle' })
  const [redir, setRedir] = useState<Async<RedirectResult>>({ s: 'idle' })
  // "Your turn to pay" opens on a payee known to Match, so the first check works without typing anything.
  const [payTo, setPayTo] = useState(payParam ?? DEMO_SELLER)
  const [payName, setPayName] = useState(payParam ? '' : PAY_EXAMPLES[0].name)
  const [outCheck, setOutCheck] = useState<Async<CheckPayee>>({ s: 'idle' })
  const [outTx, setOutTx] = useState<string | null>(null)
  const [paidInvoice, setPaidInvoice] = useState<{ seller: string; id: number } | null>(null)
  const [outAt, setOutAt] = useState(0)
  const outSt = useTxStatus(outTx)
  const [outPay, setOutPay] = useState<Async<true>>({ s: 'idle' })
  const [payRail, setPayRail] = useState<PayRail>('ccd')
  const [outLegs, setOutLegs] = useState<OutLegs>({})
  const [declined, setDeclined] = useState(false)
  // Exactly once, shown without sending: the same pay_ccd previewed against the contract after it was paid.
  const [lastPay, setLastPay] = useState<{ parameter: string; amount: string } | null>(null)
  const [again, setAgain] = useState<Async<{ refused: boolean; text: string }>>({ s: 'idle' })
  const [record, setRecord] = useState<Async<RecordItem[]>>({ s: 'idle' })
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  // Facts move the flow forward on their own.
  // Restore: land on the first unfinished step once facts arrive (an already-bound account was left on “Prove your name” with “Become a payee” already ticked).
  useEffect(() => { if (!acct || view !== 'flow' || step > 3) return; const open = firstOpenStep(!!proof, bound); if (step < open && step > 0) setStep(open) }, [acct, proof, bound]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (bindSt.phase === 'finalized') setBound(true) }, [bindSt.phase])
  // the last accept_payee stays on screen across a reload
  useEffect(() => { if (acct && !bindTx) { const h = recallBindTx(acct); if (h) setBindTx(h) } }, [acct]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!acct) return
    dashApi.payeeStatus(acct).then((p) => {
      if (!alive.current) return
      if (p.status === 'Bound') setBound(true)
      if (p.tx_hash && /^[0-9a-f]{64}$/i.test(p.tx_hash)) setStatusHash(p.tx_hash)
    }).catch(() => {})
  }, [acct])
  useEffect(() => {
    if (proof && !invoice) setInvoice(`Invoice to: PayOnce reference payer\nFrom: ${proof.name}\nPay to: ${proof.account}\nAmount: 1 CCD`)
  }, [proof]) // eslint-disable-line react-hooks/exhaustive-deps

  useMarkJourney('pay', outSt.phase === 'finalized', acct)
  useEffect(() => { setChecks(readChecks(acct)) }, [acct])
  // After a reload: payments already in this account's record count as earlier steps, so the stepper does not show them as remaining.
  useEffect(() => {
    if (!acct || record.s !== 'done' || !record.v.some((r) => r.role === 'paid' && r.tx_hash)) return
    for (const st of ['check', 'preview', 'pay', 'receipt'] as const) markJourney(st, acct, { earlier: true })
  }, [acct, record])
  const done = [!!acct, !!proof, bound, job.s === 'done' && job.v.stage === 'paid', outSt.phase === 'finalized', record.s === 'done' && record.v.length > 0]

  const proveGen = useRef(0)
  async function proveName() {
    if (!w.session || !acct) return
    const my = ++proveGen.current
    try {
      setProve({ s: 'busy', note: w.session.kind === 'browser' ? 'Anchoring the request on chain… If the wallet already shows Approve, wait until this line changes before tapping it.' : 'Preparing the request…' })
      const req = await walletApi<{ request_id: string; v1?: unknown; v0: { challenge: string; statements: unknown } }>('/api/wallet/payee-proof/request', { method: 'POST', body: { account: acct, kind, wallet: w.session.kind } })
      if (my !== proveGen.current) return
      setProve({ s: 'busy', note: 'Approve in the Concordium Wallet window or tab. Only the name is shared. If nothing happens, look for a wallet tab in the browser.' })
      const out = await Promise.race([
        w.session.requestProof({ v1: req.v1, v0: req.v0 }),
        new Promise<never>((_, rej) => {
          window.setTimeout(() => rej(new Error('The wallet did not answer in 90 seconds. Close the wallet tab and try again.')), 90_000)
        }),
      ])
      if (my !== proveGen.current) return
      setProve({ s: 'busy', note: 'Checking the proof…' })
      const v = await walletApi<{ verified: boolean; checks?: { label: string; status: string; detail?: string }[] }>('/api/wallet/payee-proof/verify', { method: 'POST', body: { request_id: req.request_id, version: out.version, presentation: out.presentation } })
      if (my !== proveGen.current) return
      if (!v.verified) {
        const failed = (v.checks ?? []).filter((c) => c.status !== 'ok').map((c) => `${c.label}${c.detail ? ` (${c.detail})` : ''}`)
        return setProve({ s: 'error', msg: `The proof did not verify${failed.length ? `: ${failed.join('; ')}` : '.'}` })
      }
      await qc.invalidateQueries({ queryKey: ['payee-proof', acct] })
      setProve({ s: 'done', v: true })
      setStep(2)
    } catch (e) {
      if (my !== proveGen.current) return
      setProve(errOf(e))
    }
  }
  function cancelProve() {
    proveGen.current += 1
    setProve({ s: 'idle' })
  }

  async function becomePayee() {
    if (!w.session || !acct) return
    try {
      if (!w.session.sendSponsored) throw new WalletTooOld()
      setBind({ s: 'busy', note: 'Asking the payee book to propose you…' })
      const p = await dashApi.propose(acct)
      if (p.status === 'Bound') { setBind({ s: 'done', v: p.tx_hash ?? 'already-bound' }); return }
      setBind({ s: 'busy', note: 'Preparing a sponsored transaction…' })
      const prep = await dashApi.prepare(acct, 'accept_payee', acceptPayeeParamHex(p.seller, p.version, p.proof_anchor))
      setBind({ s: 'busy', note: 'Sign in your wallet. PayOnce pays the fee.' })
      setBindAt(Date.now())
      const hash = await w.session.sendSponsored(prep.transaction, prep.schema)
      rememberBindTx(acct, hash)
      setBindTx(hash)
      setBind({ s: 'done', v: hash })
    } catch (e) { setBind(errOf(e)) }
  }

  async function getPaid() {
    if (!acct) return
    try {
      setJob({ s: 'busy', note: 'Reading your invoice…' })
      const parsed = await dashApi.parseInvoice(invoice).catch((e) => { if (e instanceof NotShipped) return null; throw e })
      const { job_id } = await dashApi.startGetPaid(acct, parsed)
      for (let i = 0; i < 120 && alive.current; i++) {
        const j = await dashApi.getPaidJob(job_id)
        if (!alive.current) return
        setJob({ s: 'done', v: j })
        if (j.stage === 'paid' || j.stage === 'refused' || j.stage === 'failed') { await qc.invalidateQueries({ queryKey: ['wallet-account', acct] }); return }
        await new Promise((r) => setTimeout(r, 1500))
      }
    } catch (e) { setJob(errOf(e)) }
  }

  async function tryRedirect() {
    if (job.s !== 'done') return
    try {
      setRedir({ s: 'busy', note: 'Telling the agent to pay another account…' })
      setRedir({ s: 'done', v: await dashApi.redirect(job.v.job_id, fakePayee) })
    } catch (e) { setRedir(errOf(e)) }
  }

  // The latest click wins: chips are never disabled, an older answer that lands late is dropped.
  const checkGen = useRef(0)
  const [lastCheck, setLastCheck] = useState<CheckPayee | null>(null)
  const [lastAsk, setLastAsk] = useState<{ name: string; to: string } | null>(null)
  async function checkOut(name = payName, to = payTo) {
    const my = ++checkGen.current
    setLastAsk({ name, to })
    try {
      setDeclined(false)
      if (!isAccountAddress(to.trim())) { setOutCheck({ s: 'error', msg: NOT_AN_ADDRESS }); return }
      setOutCheck({ s: 'busy', note: 'Checking who you are paying…' })
      const v = await dashApi.checkPayee(DEMO_SELLER, to.trim(), name.trim())
      if (my !== checkGen.current) return
      setOutCheck({ s: 'done', v })
      setLastCheck(v)
      const entry: CheckLog = { at: new Date().toISOString(), to: to.trim(), name: name.trim(), verdict: v.verdict, payable: v.payable }
      logCheck(entry, acct)
      setChecks(readChecks(acct))
    } catch (e) {
      if (my !== checkGen.current) return
      const a = errOf(e)
      setOutCheck(a.s === 'error' && /429|busy|slow|did not answer|rate/i.test(a.msg) ? { s: 'error', msg: 'Concordium testnet is slow to answer for a moment. Your check was not run; press Retry.' } : a)
    }
  }
  function dismissCheck() {
    checkGen.current += 1
    setOutCheck({ s: 'idle' }); setLastCheck(null); setOutTx(null); setOutPay({ s: 'idle' }); setOutLegs({}); setAgain({ s: 'idle' }); setPaidInvoice(null)
  }
  function startFlow(n: number) {
    setStep(n)
    setView('flow')
    try { window.scrollTo({ top: 0, behavior: 'smooth' }) } catch { /* jsdom */ }
  }
  async function resetDemo() {
    resetDemoStorage()
    try { await w.disconnect() } catch { /* not connected */ }
    setChecks([]); setLastCheck(null); setOutCheck({ s: 'idle' }); setJob({ s: 'idle' }); setRedir({ s: 'idle' }); setRecord({ s: 'idle' })
    setBindTx(null); setStatusHash(null); setInvoice(''); setStep(0); setView('home')
  }

  async function sponsoredCall(entrypoint: string, parameter: string) {
    const session = w.session
    if (!session?.sendSponsored || !acct) throw new WalletTooOld()
    const prep = await dashApi.prepare(acct, entrypoint, parameter)
    const hash = await session.sendSponsored(prep.transaction, prep.schema)
    const st = await waitForTx(hash)
    if (st.status === 'finalized' && st.reject) {
      const err = new Error(`The chain refused (${st.reject.name ?? 'reject'}, ${st.reject.code}).`)
      ;(err as Error & { reject: typeof st.reject }).reject = st.reject
      throw err
    }
    if (st.status !== 'finalized') throw new Error('Still waiting for the chain.')
    return hash
  }

  async function payOut(approved = false) {
    if (!w.session || !acct || outCheck.s !== 'done') return
    try {
      setOutLegs({})
      let approvalId: string | null = null
      if (approved && outCheck.v.verdict === 'CLOSE_MATCH') {
        // G11: a page click is not evidence. The API answers 409 needs_signed_approval without a wallet-signed id.
        setOutPay({ s: 'busy', note: 'Preparing an approval for your wallet to sign…' })
        const req = await dashApi.approvalRequest(acct, payTo.trim(), payName.trim(), amountMicroOf(payRail, payCcdMicro))
        setOutPay({ s: 'busy', note: 'Sign the approval in your wallet. This is not a payment, and there is no fee.' })
        const signature = await w.session.signMessage(req.message)
        setOutPay({ s: 'busy', note: 'Checking the signature…' })
        await dashApi.approvalVerify(req.approval_id, signature)
        approvalId = req.approval_id
      }
      setOutPay({ s: 'busy', note: 'Building the payment… Approve in your Concordium Wallet window (it may open behind this page).' })
      const t = await dashApi.payLinkTx(payTo.trim(), acct, amountMicroOf(payRail, payCcdMicro), approved, payName.trim() || undefined, approvalId, payRail)
      if (t.invoice) setPaidInvoice({ seller: t.invoice.seller, id: t.invoice.payable_id })
      const ccd = !(payRail === 'eudemo' || t.rail === 'eudemo')
      if (ccd) {
        // Contract v3, sponsored: acknowledge (when needed), then pay_ccd. The payer sends only 1 CCD; PayOnce pays the fee.
        if (t.sponsored) setLastPay({ parameter: t.sponsored.parameter, amount: t.sponsored.amount_micro_ccd })
        setAgain({ s: 'idle' })
        await payCcdV3(w.session, acct, t, (st) => setOutPay({ s: 'busy', note: ccdStage(amountLabelOf(payRail, payCcdMicro))[st] }), (l) => {
          if (l.ack) setOutLegs((x) => ({ ...x, ack: l.ack }))
          if (l.pay) { setOutAt(Date.now()); setOutTx(l.pay) }
        })
        setOutPay({ s: 'done', v: true })
        return
      }
      if (t.acknowledge?.parameter) {
        if (!w.session.sendSponsored) throw new WalletTooOld()
        setOutPay({ s: 'busy', note: 'First, acknowledge this payee in your wallet. PayOnce pays the fee.' })
        const prep = await dashApi.prepare(acct, t.acknowledge.entrypoint, t.acknowledge.parameter)
        const ack = await w.session.sendSponsored(prep.transaction, prep.schema)
        setOutLegs((l) => ({ ...l, ack }))
      }
      if (payRail === 'eudemo' || t.rail === 'eudemo') {
        if (!t.reserve || !t.transfer) throw new Error('The API did not return the EUDemo steps.')
        if (!w.session.sendSponsored) throw new WalletTooOld()
        setOutPay({ s: 'busy', note: 'Reserve this payable in your wallet. PayOnce pays the fee.' })
        const reserve = await sponsoredCall(t.reserve.entrypoint, t.reserve.parameter)
        setOutLegs((l) => ({ ...l, reserve }))
        setOutPay({ s: 'busy', note: 'Approve the EUDemo transfer. The memo names this payable. PayOnce pays the fee.' })
        const prep = await dashApi.prepareToken(acct, { recipient: t.transfer.recipient, amount: t.transfer.amount, memo: t.transfer.memo })
        const transfer = await w.session.sendSponsored(prep.transaction, prep.schema)
        const st = await waitForTx(transfer)
        if (st.reject) throw new Error(`The transfer was refused (${st.reject.name ?? 'reject'}, ${st.reject.code}).`)
        if (st.status !== 'finalized') throw new Error('Still waiting for the transfer.')
        setOutLegs((l) => ({ ...l, transfer }))
        setOutAt(Date.now())
        setOutTx(transfer)
        setOutPay({ s: 'busy', note: 'Confirm the transfer on the book. PayOnce pays the fee.' })
        const conf = await dashApi.pltConfirm(payTo.trim(), t.invoice.payable_id, transfer)
        const confirm = await sponsoredCall(conf.entrypoint, conf.parameter)
        setOutLegs((l) => ({ ...l, confirm }))
        setOutPay({ s: 'busy', note: 'Trying to reserve it again — the chain should refuse.' })
        try {
          const again = await sponsoredCall(t.replay?.entrypoint ?? 'reserve_plt', t.replay?.parameter ?? t.reserve.parameter)
          setOutLegs((l) => ({ ...l, replay: again, replayMsg: 'The chain accepted a second reserve. That should not happen; please report it.' }))
        } catch (e) {
          const r = (e as { reject?: { code: number; name?: string } }).reject ?? rejectOf(e)
          const msg = e instanceof Error ? e.message : String(e)
          setOutLegs((l) => ({ ...l, replayCode: r?.code ?? null, replayName: r?.name, replayMsg: msg }))
        }
        setOutPay({ s: 'done', v: true })
        return
      }
    } catch (e) { setOutPay(errOf(e)) }
  }

  /** Dry run only: the relayer previews pay_ccd against the contract and refuses to co-sign a call the chain would
      reject. Nothing is signed by the wallet and nothing is sent. */
  async function payAgain() {
    if (!acct || !lastPay) return
    try {
      setAgain({ s: 'busy', note: 'Asking the contract, as a dry run…' })
      await dashApi.prepare(acct, 'pay_ccd', lastPay.parameter, lastPay.amount)
      setAgain({ s: 'done', v: { refused: false, text: 'The preview did not refuse. Nothing was sent; please report this.' } })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const code = msg.match(/reject code (-?\d+)/)?.[1]
      setAgain({ s: 'done', v: { refused: true, text: `Refused by the contract${code ? ` (reject code ${code})` : ''}: this invoice is already paid, so a second payment is impossible. Dry run: nothing was signed or sent.` } })
    }
  }

  async function loadRecord() {
    if (!acct) return
    try { setRecord({ s: 'busy', note: 'Loading…' }); setRecord({ s: 'done', v: (await dashApi.record(acct)).items }) } catch (e) { setRecord(errOf(e)) }
  }
  useEffect(() => { if (step === 5) void loadRecord() }, [step, acct]) // eslint-disable-line react-hooks/exhaustive-deps

  // A payer who lands on "Your turn to pay" without a wallet gets the connect buttons right here, not a dead-end note.
  const need = !acct && step > 0 ? (
    <div className="ds-need" data-testid="need-connect">
      <p className="ds-note"><b>Step 1: connect your wallet.</b> PayOnce uses your own Concordium wallet on testnet. Then check the payee, preview, and pay once.</p>
      <RunConnect />
    </div>
  ) : null
  const balance = bal.data?.balance_ccd ?? null
  const fakePayee = useMemo(() => (acct ? lookalike(acct) : null) ?? FAKE_PAYEE, [acct])

  const shownBindHash = bindTx || statusHash || (acct ? recallBindTx(acct) : null)

  let card: React.ReactNode
  switch (step) {
    case 0:
      card = (
        <Card k="c0" title="Connect your wallet">
          <RunConnect />
          <p className="ds-nowallet" data-testid="no-wallet">No wallet yet? <Link to="/#try">Try a check</Link> or <Link to="/demo">watch the live run</Link> first. No account needed.</p>
          <p className="ds-note">No fee to connect, prove your name or become a payee — PayOnce pays those. You need some test CCD only if you later pay someone from this wallet (<a href="https://developer.concordium.software/en/mainnet/net/guides/accounts-wallets.html" target="_blank" rel="noreferrer">Concordium’s testnet faucet</a>). Concordium Wallet (browser) 2.10+ or CryptoX (Android). <a href="https://developer.concordium.software/en/mainnet/net/guides/create-identity.html" target="_blank" rel="noreferrer">No testnet identity? Guide</a></p>
          {acct ? <button className="ds-btn" onClick={() => setStep(proof ? 2 : 1)}>Continue</button> : null}
        </Card>
      )
      break
    case 1:
      card = (
        <Card k="c1" title="Prove your name">
          {need}
          {proof ? (
            <div className="ds-name" data-testid="proven-name"><small>{proof.kind === 'business' ? 'Company' : 'Person'}</small><b>{proof.name}</b><span>Proven from your wallet · {proof.version.toUpperCase()}</span></div>
          ) : (
            <>
              <div className="ds-toggle" role="radiogroup" aria-label="Who gets paid">
                {(['person', 'business'] as const).map((k) => (
                  <button key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'is-on' : ''} onClick={() => setKind(k)}>{k === 'person' ? 'Person' : 'Company'}</button>
                ))}
              </div>
              <button className="ds-btn" disabled={!acct || prove.s === 'busy'} onClick={() => void proveName()}>{kind === 'business' ? 'Prove my company name' : 'Prove my name'}</button>
              {prove.s === 'busy' ? <button className="ds-btn ds-btn--ghost" type="button" onClick={cancelProve}>Cancel and try again</button> : null}
              <State a={prove} />
              <p className="ds-note">{kind === 'business'
                ? 'Shares the company legal name and country only, never the business number. On testnet, first get a Test IDP (Business) identity in the Concordium wallet (Identities → + → Test IDP (Business), enter company details, then create an account from it). Then prove the name here.'
                : 'Shares the name only, never the ID number. The names here are testnet identities.'}</p>
            </>
          )}
          {proof ? <button className="ds-btn" onClick={() => setStep(2)}>Continue</button> : null}
        </Card>
      )
      break
    case 2:
      card = (
        <Card k="c2" title="Become a payee">
          {need}
          <div className="ds-kv">
            <span>Fee</span><b>0 CCD · paid by PayOnce <small className="ds-fee-eur">(about {eurOfNrg(NRG.accept_payee)} on the network)</small></b>
            <span>Your balance</span><b className="tabular">{balance != null ? `${balance} CCD` : '…'}</b>
          </div>
          {bound ? (
            <>
              {acct ? <BindProgress account={acct} name={proof?.name ?? ''} txHash={bindTx} /> : null}
              {acct ? <p className="ds-link">Your link <Link to={`/p/${acct}`}><code>payonce…/p/{short(acct)}</code></Link></p> : null}
              <button className="ds-btn" onClick={() => setStep(3)}>Get paid</button>
            </>
          ) : (
            <>
              <button className="ds-btn" disabled={!acct || !proof || bind.s === 'busy'} onClick={() => void becomePayee()}>Sign once, 0 CCD</button>
              {bindTx ? <ChainBar phase={bindSt.phase} startedAt={bindAt || Date.now()} /> : null}
              {bindTx && acct ? <BindProgress account={acct} name={proof?.name ?? ''} txHash={bindTx} /> : null}
              <State a={bind} />
            </>
          )}
        </Card>
      )
      break
    case 3: {
      const j = job.s === 'done' ? job.v : null
      card = (
        <Card k="c3" title="Get paid">
          {need}
          {!j ? (
            <>
              <div className="ds-explain" data-testid="getpaid-explain">
                <p><b>You are the seller now.</b> The invoice below is from you to PayOnce’s <Term k="agent">payer agent</Term>, a program with its own testnet wallet.</p>
                <ul>
                  <li><b>From: {proof?.name ?? 'your name'}</b> is the name you proved in step 2. The agent checks it against your proof before paying.</li>
                  <li><b>Send it to the payer agent</b>: the agent reads the invoice, runs the payee check, and on a Match pays your account 1 test CCD from its wallet. You sign nothing.</li>
                  <li><b>Skip to step 5</b>: leave getting paid for later and go straight to paying someone yourself.</li>
                </ul>
              </div>
              <label className="ds-field"><span>Your invoice</span><textarea rows={5} value={invoice} onChange={(e) => setInvoice(e.target.value)} /></label>
              <div className="ds-actions">
                <button className="ds-btn" disabled={!acct || job.s === 'busy'} onClick={() => void getPaid()}>Send it to the payer agent</button>
                <button className="ds-btn ds-btn--ghost" onClick={() => setStep(4)}>Skip to step 5: you pay</button>
              </div>
              <State a={job} onRetry={() => void getPaid()} />
            </>
          ) : (
            <div className="ds-run">
              {j.check ? <VerdictBlock check={j.check} /> : null}
              {j.stage === 'hold' && j.hold_ends_at ? <HoldRing endsAt={j.hold_ends_at} totalSecs={90} /> : null}
              {j.stage === 'hold' ? <HoldWhy secs={90} /> : null}
              {j.pay_tx ? <PayTx hash={j.pay_tx} /> : null}
              {j.stage === 'paid' ? <p className="ds-big">+{j.amount_display}<small>from {j.payer_label}</small></p> : null}
              {j.error ? <p className="ds-err">{j.error}</p> : null}
              {j.stage !== 'paid' && redir.s === 'idle' ? <button className="ds-btn ds-btn--ghost" onClick={() => void tryRedirect()}>Try to redirect your payment</button> : null}
              {redir.s === 'done' && acct ? (
                <div className="ds-redir">
                  <PayeeDiff real={acct} asked={fakePayee} illustration />
                  <VerdictBlock check={redir.v.check} />
                  {redir.v.refusal ? <Tx hash={redir.v.refusal.tx_hash} label={`Chain refused (${redir.v.refusal.code})`} /> : <p className="ds-note">Nothing sent.</p>}
                </div>
              ) : <State a={redir} />}
              {j.stage === 'paid' ? <button className="ds-btn" onClick={() => setStep(4)}>Continue: your turn to pay</button> : null}
              {j.stage === 'refused' || j.stage === 'failed' ? <button className="ds-btn ds-btn--ghost" onClick={() => setStep(4)}>Continue: your turn to pay</button> : null}
            </div>
          )}
        </Card>
      )
      break
    }
    case 4:
      card = (
        <Card k="c4" title="Your turn to pay">
          {need}
          <div className="ds-roles" data-testid="roles-switch">
            <p><b>Roles switch.</b> Until now an agent paid <i>you</i>. Now <b>you are the agent</b>: your wallet pays someone else, and PayOnce checks the payee first.</p>
            <ol>
              <li><b>Account</b>: who you are paying. It is filled in with the PayOnce Labs test account.</li>
              <li><b>Name on the invoice</b>: the company you think owns that account.</li>
              <li>Press <b>Check payee</b> (or tap an example). Only a Match lets you pay. Try a lookalike to see the agent stop.</li>
            </ol>
          </div>
          <div className="ds-two">
            <div className="ds-pane">
              <h3>Pay a payee</h3>
              <div className="ds-toggle" role="radiogroup" aria-label="Pay in">
                {(['ccd', 'eudemo'] as const).map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={payRail === r} className={payRail === r ? 'is-on' : ''} onClick={() => { setPayRail(r); setOutPay({ s: 'idle' }); setOutLegs({}); setOutTx(null) }}>{r === 'ccd' ? 'CCD' : 'EUDemo'}</button>
                ))}
              </div>
              {payRail === 'eudemo' ? (
                <p className="ds-note">0.01 EUDemo, once. Reserve, then a token transfer whose memo names the payable, then confirm. PayOnce pays the fees. Both accounts must be on Concordium’s EUDemo allow list (lab accounts are; a new wallet needs to be added first). <a href={EUDEMO_EVIDENCE} target="_blank" rel="noreferrer">A completed run</a> was refused on re-reserve (−16).</p>
              ) : (
                <CcdRailNote amount={ccdAmountLabel(payCcdMicro)} />
              )}
              <label className="ds-field"><span>Account you pay</span><input value={payTo} onChange={(e) => setPayTo(e.target.value)} placeholder="Paste a Concordium account" spellCheck={false} /></label>
              <label className="ds-field"><span>Name on the invoice</span><input value={payName} onChange={(e) => setPayName(e.target.value)} placeholder="PayOnce Labs" /></label>
              {payRail === 'ccd' ? (
                <label className="ds-field" data-testid="pay-amount">
                  <span>Amount (CCD)</span>
                  <input type="number" min={0.1} max={1} step={0.1} value={payCcdMicro / 1_000_000} onChange={(e) => setPayCcdMicro(clampPayCcdMicro(Number(e.target.value) * 1_000_000))} />
                  <small>From 0.1 CCD up to the 1 CCD invoice. A 0.1 CCD invoice is created when you choose 0.1.</small>
                </label>
              ) : null}
              <div className="ds-examples" role="group" aria-label="Examples">
                {PAY_EXAMPLES.map((x) => {
                  const to = x.to ?? DEMO_SELLER
                  return (
                    <button key={x.label} type="button" className={`ds-chip ${payName === x.name && payTo === to ? 'is-on' : ''}`} title={x.expect}
                      onClick={() => { setPayTo(to); setPayName(x.name); setOutTx(null); setOutPay({ s: 'idle' }); setOutLegs({}); setAgain({ s: 'idle' }); void checkOut(x.name, to) }}>{x.label}</button>
                  )
                })}
              </div>
              <button className="ds-btn" disabled={!payTo.trim() || !payName.trim()} onClick={() => void checkOut()}>{outCheck.s === 'busy' ? 'Checking…' : 'Check payee'}</button>
              <div className={`ds-result${outCheck.s === 'busy' ? ' is-busy' : ''}`} data-testid="check-result" aria-busy={outCheck.s === 'busy'}>
              {outCheck.s === 'busy' && lastCheck ? <><p className="ds-busy ds-busy--float" role="status"><span className="rn-spin" aria-hidden />Checking who you are paying…</p><VerdictBlock check={lastCheck} /></> : null}
              {outCheck.s === 'idle' && !lastCheck ? <p className="ds-note ds-result__hint">Tap an example or press Check payee. The answer appears here.</p> : null}
              <State a={outCheck.s === 'busy' && lastCheck ? { s: 'idle' } : outCheck} onRetry={() => void checkOut(lastAsk?.name ?? payName, lastAsk?.to ?? payTo)}>{(c) => (
                <>
                  <VerdictBlock check={c} onDismiss={dismissCheck} />
                  <PayPreview verdict={c.verdict} payable={c.payable} seller={DEMO_SELLER} payee={lastAsk?.to ?? payTo} name={lastAsk?.name ?? payName} paid={outPay.s === 'done'} payableId={outPay.s === 'done' ? paidInvoice?.id ?? null : null} />
                  {c.payable && outPay.s !== 'done' ? <button className="ds-btn" disabled={!acct || outPay.s === 'busy'} onClick={() => void payOut()} data-testid="pay-btn">Pay {amountLabelOf(payRail, payCcdMicro)}</button> : null}
                  {(outPay.s === 'busy' && !outTx) || (!c.payable && (c.verdict === 'CLOSE_MATCH' || c.verdict === 'MATCH') && !declined && !outTx) ? <WalletWindowHint /> : null}
                  {outPay.s === 'done' ? <p className="ds-note" data-testid="paid-state"><b>Paid once.</b> {paidInvoice ? <Link to={receiptPath({ seller: paidInvoice.seller, id: paidInvoice.id }, { tx: outTx ?? undefined, book: 'demo' })}>Open your receipt</Link> : 'Open the receipt to verify it on the chain.'}</p> : null}
                  {c.payable && !acct ? <p className="ds-note" data-testid="pay-needs-wallet">Connect your wallet above to pay. The check and the preview work without it.</p> : null}
                  {c.verdict === 'UNVERIFIED' && !c.payable ? <p className="ds-note">The book cannot record an acknowledgment for this payee, so the chain would refuse a payment. Nothing to sign.</p> : null}
                  {!c.payable && (c.verdict === 'CLOSE_MATCH' || c.verdict === 'MATCH') && !declined && !outTx && !acct ? <p className="ds-note" data-testid="gate-needs-wallet">Connect your wallet above to sign and pay. If it locked after a reload, unlock it and connect again.</p> : null}
                  {!c.payable && (c.verdict === 'CLOSE_MATCH' || c.verdict === 'MATCH') && !declined && !outTx ? (
                    <HumanGate
                      outcome={c.verdict === 'CLOSE_MATCH' ? 'close_match' : 'match_unbound'}
                      why={c.verdict === 'CLOSE_MATCH' ? 'The agent stops here. Only you can approve a close match, with your wallet signature.' : (reasonFor(c) ?? 'The agent cannot confirm this payee on its own.')}
                      facts={[
                        { label: 'Name on invoice', value: payName.trim() },
                        { label: c.verified_name ? 'Proven name' : c.declared_name ? 'Declared name' : 'Proven name', value: c.verified_name ?? (c.declared_name ? `${c.declared_name} (declared)` : 'none') },
                        { label: 'Account', value: short(payTo.trim()) },
                        { label: 'Amount', value: `${amountLabelOf(payRail, payCcdMicro)}, once` },
                      ]}
                      confirmLabel={c.verdict === 'CLOSE_MATCH' ? `Sign and pay ${amountLabelOf(payRail, payCcdMicro)} anyway` : `Pay ${amountLabelOf(payRail, payCcdMicro)} anyway`}
                      busy={outPay.s === 'busy' || !acct}
                      onApprove={() => void payOut(true)}
                      onDecline={() => setDeclined(true)}
                    />
                  ) : null}
                  {declined ? <p className="ds-note">You decided not to pay. Nothing was sent.</p> : null}
                  <AckLeg hash={outLegs.ack} />
                  {outTx ? <><ChainBar phase={outSt.phase} startedAt={outAt} /><Tx hash={outTx} label={payRail === 'eudemo' ? 'EUDemo transfer' : 'Payment'} /></> : null}
                  <PayLegs legs={outLegs} />
                  {outLegs.replayCode === -16 || (outLegs.replayMsg && outLegs.replayCode != null) ? (
                    <p className="ds-note" data-testid="eudemo-replay">{outLegs.replay ? <Tx hash={outLegs.replay} label={`Re-reserve refused (${outLegs.replayCode}${outLegs.replayName ? `, ${outLegs.replayName}` : ''})`} /> : <>Re-reserve refused{outLegs.replayCode != null ? ` (${outLegs.replayCode}${outLegs.replayName ? `, ${outLegs.replayName}` : ''})` : ''}. The payable is already paid.</>}</p>
                  ) : outLegs.replayMsg ? <p className="ds-err">{outLegs.replayMsg}</p> : null}
                  {payRail === 'eudemo' && outPay.s === 'done' && outLegs.replayCode !== -16 ? (
                    <p className="ds-note">The first completed run was refused on re-reserve (−16): <Tx hash={EUDEMO_REPLAY_TX} label="recorded refusal" />.</p>
                  ) : null}
                  {outTx && outPay.s === 'busy' ? null : <State a={outPay} />}
                  {payRail === 'ccd' && outPay.s === 'done' && lastPay ? (
                    <div className="ds-again" data-testid="pay-again">
                      <button className="ds-btn ds-btn--ghost" disabled={again.s === 'busy'} onClick={() => void payAgain()}>Try paying this same invoice again</button>
                      <State a={again}>{(r) => <p className={r.refused ? 'ds-note' : 'ds-err'} data-testid="pay-again-result">{r.text}</p>}</State>
                    </div>
                  ) : null}
                </>
              )}</State>
              </div>
            </div>
            <div className="ds-pane">
              <h3>A paid service</h3>
              <Services />
            </div>
          </div>
          {paidInvoice && (outSt.phase === 'finalized' || outPay.s === 'done') && !outSt.reject ? (
            <div className="ds-next" data-testid="to-receipt">
              <p className="ds-note"><b>Paid once.</b> The receipt is printed from the chain and anyone can verify it.</p>
              <Link className="ds-btn" to={receiptPath({ seller: paidInvoice.seller, id: paidInvoice.id }, { tx: outTx ?? undefined, book: 'demo' })}>Open your receipt</Link>
            </div>
          ) : null}
          <button className="ds-btn ds-btn--ghost" onClick={() => setStep(5)}>Your record</button>
        </Card>
      )
      break
    default:
      card = (
        <Card k="c5" title="Your record">
          {need}
          {bound || shownBindHash ? (
            <div className="ds-run">
              <p className="ds-note" data-testid="bound-label"><b>Bound</b> by your signature.</p>
              {shownBindHash ? <FullTx hash={shownBindHash} label="accept_payee transaction" /> : <p className="ds-note">Looking up the bind transaction…</p>}
            </div>
          ) : null}
          <State a={record}>{(items) => items.length === 0 ? (bound || shownBindHash ? null : <p className="ds-note">Nothing yet.</p>) : (
            <ul className="ds-record">{items.map((r) => (
              <li key={`${r.at}-${r.role}-${r.counterparty}-${r.tx_hash ?? 'none'}`}><span className={`ds-dot ds-dot--${r.role}`} /><b>{r.role === 'received' ? '+' : r.role === 'paid' ? '−' : '×'}{r.amount_display}</b><CopyAddress value={r.counterparty} /><span>{r.verdict.replace('_', ' ').toLowerCase()}</span>{r.tx_hash ? <Tx hash={r.tx_hash} label="tx" /> : <span>nothing sent</span>}</li>
            ))}</ul>
          )}</State>
          <p className="ds-note"><Link to="/app/proof/judges">Verify it yourself</Link>, no keys needed.</p>
        </Card>
      )
  }

  const next = (() => { const i = done.findIndex((d) => !d); return i < 0 ? 5 : i })()
  return (
    <div className={`ds ds--${view}`} data-testid="dash" data-view={view}>
      <header className="ds-hero">
        <div className="ds-hero__top">
          {view === 'flow' ? <Link to="/app" className="ds-back" data-testid="to-overview">← Overview</Link> : <span className="ds-hero__kicker">{claim ? 'Company payee' : 'Guided path'}</span>}
          <Link to="/app/pay/check" className="ds-back" data-testid="to-check">Check a payee</Link>
          <button type="button" className="ds-reset" onClick={() => void resetDemo()} data-testid="reset-demo" title="Clear saved progress in this browser and disconnect the wallet">Start over</button>
        </div>
        {claim ? (
          <>
            <h1 className="ds-h1">Prove your company. Get paid by agents.</h1>
            <p className="ds-lead">Prove your company’s legal name with a <Term k="idp">Test IDP (Business)</Term> identity, become a payee, and an agent pays you only on a Match, exactly once.</p>
          </>
        ) : view === 'home' ? (
          <>
            <h1 className="ds-h1">Pay the right account, once.</h1>
            <p className="ds-lead">PayOnce checks that the account an AI agent is about to pay belongs to the name on the invoice. That is <Term k="vop">Verification of Payee</Term>, on chain.</p>
            <VerdictChips dark />
          </>
        ) : (
          <>
            <h1 className="ds-h1">{STEPS[step]?.group === 'pay' ? 'Your turn to pay.' : 'Get paid.'}</h1>
            <p className="ds-lead">{STEPS[step]?.group === 'pay' ? 'You are the payer now. Check first, then pay.' : 'Your wallet, your name, real testnet money.'}</p>
          </>
        )}
        {view === 'flow' ? (payerRoute ? <JourneyStepper compact doneUpTo={journeyDoneUpTo(!!acct, journeyProgress.done)} earlierSteps={journeyProgress.earlier} /> : <Rail step={step} done={done} go={setStep} canGo={(n) => n < 3 || n === 4 || bound} />) : null}
      </header>
      <div className="ds-body ds-body--wide">
        {view === 'home'
          ? <Overview acct={acct} done={done} next={next} claim={claim} proofKind={proof?.kind ?? null} checks={checks} onStart={startFlow} />
          : <AnimatePresence mode="wait">{card}</AnimatePresence>}
      </div>
    </div>
  )
}

function PayTx({ hash }: { hash: string }) {
  const st = useTxStatus(hash)
  const [at] = useState(Date.now())
  return <><ChainBar phase={st.phase} startedAt={at} /><Tx hash={hash} label="Payment" /></>
}

/** A static fixture a judge can see without a wallet: bound, hold still running. */
export const HOLD_PREVIEW_CHECK: CheckPayee = {
  verdict: 'MATCH', payable: false, verified_name: 'PayOnce Labs', identity_kind: 'business', standin: false,
  reasons: ['The new-payee hold is still running. Agents will not pay until it finishes.'],
  checks: [
    { id: 'account_exists', ok: true, detail: '' },
    { id: 'account_identity', ok: true, detail: '' },
    { id: 'payee_book_bound', ok: true, detail: '' },
    { id: 'cooling_off_over', ok: false, detail: '' },
    { id: 'legal_name', ok: true, detail: '' },
  ],
  subject: { contract: '<13173,0>', seller: DEMO_SELLER, payee: DEMO_SELLER, invoice_name: 'PayOnce Labs', book: { status: 'Bound' }, proof_anchor: null },
  evidence_hash: 'preview', checked_at: '',
}

export function HoldPreview() {
  const endsAt = useMemo(() => new Date(Date.now() + 90_000).toISOString(), [])
  return (
    <div className="ds ds-hold-preview" data-testid="hold-preview">
      <p className="ds-note">What the new-payee hold looks like while it runs (a live preview: the ring counts down in your browser; nothing is waiting on chain):</p>
      <HoldRing endsAt={endsAt} totalSecs={90} />
      <VerdictBlock check={HOLD_PREVIEW_CHECK} />
    </div>
  )
}

export function DashPage() {
  return <WalletProvider><Flow /></WalletProvider>
}
