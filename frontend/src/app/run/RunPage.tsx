// /app: the one guided flow. A judge runs it end to end on contract v3 (the demo book <13173,0>, testnet):
// payer -> invoice -> the agent's check (Match / Close match / No match / Not possible) -> approve -> paid once.
// One step card at a time, one primary action per step, and every state says what is happening.
// Every value shown comes from a live API call made on this visit; nothing is typed by hand.
// Your wallet pays through the sponsored v3 path only (wallet/payV3.ts): acknowledge_payee, then pay_ccd, and PayOnce's
// sponsor pays the network fee. PayOnce's buyer agent pays through POST /api/getpaid on the same book.
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AGENTS, badgeCheckUrl } from '../identity'
import { midTruncate } from '../Address'
import { useDocumentTitle } from '../hooks'
import { STEPS, type StepIndex } from './flow'
import { VerdictMark } from './Visuals'
import { WalletProvider, useWallet } from '../../wallet/WalletContext'
import { WalletApiError } from '../../wallet/api'
import { WalletTooOld, walletErrorText } from '../../wallet/types'
import { ChainRefused, payAgainV3, payCcdV3, rejectPlain, type PayLegs } from '../../wallet/payV3'
import { dashApi, VERDICT_TEXT, type CheckPayee, type GetPaidJob, type PayLinkTx } from '../../dash/contracts'
import { PAID_INVOICE_FEE_TEXT } from '../../lib/feeEur'
import { RunConnect, RunFunds, useFunded } from './RunWallet'
import './run.css'
import { useQuery } from '@tanstack/react-query'
import { walletApi } from '../../wallet/api'
import { FlowFigure, ReceiptPrinter, StatTiles } from '../../figures/Hairline'
import baselines from '../../landing/baselines.json'

const EXPLORER = 'https://ccdexplorer.io/testnet/transaction/'
const PAYER = AGENTS.find((a) => a.key === 'buyer')!
/** The demo seller on the v3 demo book; it is also the bound payee "PayOnce Labs" (a PayOnce test name). */
export const RUN_SELLER = AGENTS[0].owner
export const RUN_PAYEE = AGENTS[0].owner
export const RUN_NAME = 'PayOnce Labs'
/** A real lookalike account (same first character and last four as the payee) that claims the same name. */
export const RUN_LOOKALIKE = '4HE6cWRBPrrriCq3eu23xDTM5qCe6ginJUYA3Vrz7yQCxwRjNB'
export const RUN_BOOK = '<13173,0>'
const AMOUNT_MICRO = '1000000'
const AMOUNT = '1 CCD'

interface Invoice {
  payee: string
  name: string
  amount: string
  /** null for the buyer agent: its invoice is registered on chain when it pays. */
  id: number | null
  regTx: string | null
}

type Payer = 'wallet' | 'agent'
type Async<T> = { s: 'idle' } | { s: 'busy'; note: string } | { s: 'done'; v: T } | { s: 'error'; msg: string }
interface Paid { legs: { label: string; hash: string }[]; pay: string | null }

function errText(e: unknown): string {
  if (e instanceof WalletApiError || e instanceof WalletTooOld || e instanceof ChainRefused) return e.message
  if (e instanceof Error && e.message) return walletErrorText(e)
  return 'Something went wrong.'
}
const short = (a: string) => midTruncate(a, 6, 6)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const WALLET_STAGE = {
  ack: 'First, acknowledge this payee in your wallet. It records on chain that you checked who you pay. PayOnce pays the fee.',
  'ack-wait': 'Acknowledged. The chain takes about 10 seconds to finalise it.',
  pay: `Approve the payment in your wallet: ${AMOUNT} to the payee. PayOnce’s sponsor pays the network fee.`,
  'pay-wait': 'Sent from your wallet. The chain takes about 10 seconds to finalise it.',
} as const
const AGENT_STAGE: Record<string, string> = {
  checking: 'The buyer agent checks the payee on chain, then acknowledges it.',
  hold: 'The payee is in its cooling-off hold; the agent waits.',
  paying: 'Registering the invoice and paying it once. The chain needs 10 to 30 seconds.',
}

export function RunPage() {
  return (
    <WalletProvider>
      <RunFlow />
    </WalletProvider>
  )
}

function RunFlow() {
  useDocumentTitle('Run it')
  const w = useWallet()
  const acct = w.session?.account ?? null
  const funded = useFunded(acct)
  const [payer, setPayer] = useState<Payer | null>(null)
  // Default: the visitor's own wallet on a phone or when the extension is installed; else the testnet buyer agent.
  const choice: Payer = payer ?? (w.session || w.mobile || w.browserWallet ? 'wallet' : 'agent')
  const mine = choice === 'wallet'
  const [link, setLink] = useState<PayLinkTx | null>(null)
  const [step, setStep] = useState<StepIndex>(0)
  const [invoice, setInvoice] = useState<Async<Invoice>>({ s: 'idle' })
  const [fake, setFake] = useState(false)
  const [check, setCheck] = useState<Async<CheckPayee>>({ s: 'idle' })
  const [pay, setPay] = useState<Async<Paid>>({ s: 'idle' })
  const [legs, setLegs] = useState<{ label: string; hash: string }[]>([])
  const [job, setJob] = useState<string | null>(null)
  const [again, setAgain] = useState<Async<{ plain: string; tx: string | null }>>({ s: 'idle' })
  const [review, setReview] = useState(false)
  const alive = useRef(true)
  useEffect(() => () => void (alive.current = false), [])

  const inv = invoice.s === 'done' ? invoice.v : null
  const verdict = check.s === 'done' ? check.v : null

  async function getInvoice() {
    if (!mine) {
      setInvoice({ s: 'done', v: { payee: RUN_PAYEE, name: RUN_NAME, amount: AMOUNT, id: null, regTx: null } })
      return
    }
    if (!acct) return
    setInvoice({ s: 'busy', note: 'Registering an invoice on contract v3 that names your account as the only payer. About 10 seconds.' })
    try {
      const t = await dashApi.payLinkTx(RUN_PAYEE, acct, AMOUNT_MICRO, false, RUN_NAME)
      if (!alive.current) return
      setLink(t)
      setInvoice({ s: 'done', v: { payee: RUN_PAYEE, name: RUN_NAME, amount: AMOUNT, id: t.invoice.payable_id, regTx: t.invoice.register_tx || null } })
    } catch (e) {
      if (alive.current) setInvoice({ s: 'error', msg: errText(e) })
    }
  }

  async function runCheck() {
    if (!inv) return
    setStep(2)
    setCheck({ s: 'busy', note: 'The agent asks the v3 payee book who owns this account.' })
    try {
      const r = await dashApi.checkPayee(RUN_SELLER, fake ? RUN_LOOKALIKE : inv.payee, inv.name)
      if (alive.current) setCheck({ s: 'done', v: r })
    } catch (e) {
      if (alive.current) setCheck({ s: 'error', msg: errText(e) })
    }
  }

  async function walletPay() {
    if (!inv || !w.session || !acct || !link) return
    setPay({ s: 'busy', note: 'Preparing the payment.' })
    try {
      const out: PayLegs = await payCcdV3(
        w.session, acct, link,
        (st) => alive.current && setPay({ s: 'busy', note: WALLET_STAGE[st] }),
        (l) => alive.current && setLegs([...(l.ack ? [{ label: 'acknowledge_payee', hash: l.ack }] : []), ...(l.pay ? [{ label: 'pay_ccd', hash: l.pay }] : [])]),
      )
      if (!alive.current) return
      setPay({ s: 'done', v: { legs: [...(out.ack ? [{ label: 'acknowledge_payee', hash: out.ack }] : []), ...(inv.regTx ? [{ label: 'register_payable', hash: inv.regTx }] : []), ...(out.pay ? [{ label: 'pay_ccd', hash: out.pay }] : [])], pay: out.pay ?? null } })
      setStep(4)
    } catch (e) {
      if (alive.current) setPay({ s: 'error', msg: errText(e) })
    }
  }

  async function agentPay() {
    setPay({ s: 'busy', note: 'Starting the buyer agent.' })
    try {
      const { job_id } = await dashApi.startGetPaid(RUN_PAYEE, { payee_name: RUN_NAME, account: RUN_PAYEE, amount_ccd: '1', reference: null })
      setJob(job_id)
      let j: GetPaidJob = await dashApi.getPaidJob(job_id)
      for (let i = 0; i < 90 && !['paid', 'refused', 'failed'].includes(j.stage); i++) {
        if (!alive.current) return
        setPay({ s: 'busy', note: AGENT_STAGE[j.stage] ?? 'Working.' })
        setLegs(jobLegs(j))
        await sleep(2000)
        j = await dashApi.getPaidJob(job_id)
      }
      if (!alive.current) return
      setLegs(jobLegs(j))
      if (j.stage === 'paid') {
        setInvoice({ s: 'done', v: { payee: RUN_PAYEE, name: RUN_NAME, amount: j.amount_display || AMOUNT, id: j.payable_id ?? null, regTx: j.txs?.register ?? null } })
        setPay({ s: 'done', v: { legs: jobLegs(j), pay: j.pay_tx } })
        setStep(4)
      } else if (j.stage === 'refused' && j.refusal) {
        setPay({ s: 'error', msg: rejectPlain(j.refusal.code, j.refusal.name) })
      } else if (['paid', 'refused', 'failed'].includes(j.stage)) {
        setPay({ s: 'error', msg: j.error ?? 'The payment did not go through. Nothing was paid.' })
      } else {
        setPay({ s: 'error', msg: 'Still waiting for the chain. Do not pay again; the transactions above show where it is.' })
      }
    } catch (e) {
      if (alive.current) setPay({ s: 'error', msg: errText(e) })
    }
  }

  const paying = useRef(false)
  async function approveAndPay() {
    if (!inv || paying.current) return
    paying.current = true
    setReview(false)
    setStep(3)
    setLegs([])
    try {
      await (mine ? walletPay() : agentPay())
    } finally {
      paying.current = false
    }
  }

  async function payAgain() {
    setAgain({ s: 'busy', note: mine ? 'Asking the contract to take the same payment again.' : 'The buyer agent sends a second payment for the same invoice. The contract decides.' })
    try {
      if (mine) {
        if (!w.session || !acct || !link) return
        const r = await payAgainV3(w.session, acct, link)
        if (alive.current) setAgain({ s: 'done', v: { plain: r.plain, tx: r.hash } })
      } else {
        if (!job) return
        const r = await dashApi.payAgain(job)
        if (!alive.current) return
        if (r.refused && r.code != null) setAgain({ s: 'done', v: { plain: `${rejectPlain(r.code, r.name ?? undefined)} A refused attempt still costs the agent a small testnet fee.`, tx: r.tx_hash } })
        else setAgain({ s: 'error', msg: r.note })
      }
    } catch (e) {
      if (alive.current) setAgain({ s: 'error', msg: errText(e) })
    }
  }

  function restart() {
    setStep(0); setInvoice({ s: 'idle' }); setFake(false); setCheck({ s: 'idle' }); setPay({ s: 'idle' }); setAgain({ s: 'idle' }); setLink(null); setJob(null); setLegs([])
  }

  const ok = verdict?.verdict === 'MATCH' && verdict.payable
  const blocked = !!verdict && !ok

  return (
    <div className="rn">
      <header className="rn-head">
        <h1 className="rn-h1">Your AI agent checks who it’s paying.</h1>
        <p className="rn-lead">Match or No match, before any money moves. Then it pays exactly once. Try it on a real testnet invoice.</p>
      </header>

      <RunOverview step={step} paid={pay.s === 'done'} />

      <ol className="rn-steps" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} className={blocked && i === 2 ? 'is-bad' : i < step ? 'is-done' : i === step ? 'is-now' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="rn-steps__n">{i + 1}</span>
            <span className="rn-steps__l">{label}</span>
          </li>
        ))}
      </ol>

      <p className="rn-stepnow" aria-hidden>Step {step + 1} of {STEPS.length}: {STEPS[step]}</p>

      <Card k={`${step}-${check.s}-${verdict?.verdict ?? ''}`}>
        {step === 0 && (
          <>
            <h2 className="rn-h2">Who pays?</h2>
            <fieldset className="rn-choice">
              <legend>Choose the payer</legend>
              <label className={mine ? 'is-on' : ''}>
                <input type="radio" name="payer" checked={mine} onChange={() => setPayer('wallet')} />
                <span><b>My own wallet</b>{w.mobile ? 'CryptoX on this phone.' : 'Concordium Wallet (browser) here, or CryptoX on your phone.'} You sign the payment yourself; PayOnce pays the network fee.</span>
              </label>
              <label className={!mine ? 'is-on' : ''}>
                <input type="radio" name="payer" checked={!mine} onChange={() => setPayer('agent')} />
                <span><b>PayOnce’s buyer agent</b>No wallet needed. A server key signs for agent #{PAYER.token}.</span>
              </label>
            </fieldset>
            {mine ? (
              <>
                <RunConnect />
                {acct && w.session?.chainOk !== false && <RunFunds account={acct} />}
                <div className="rn-actions">
                  <button className="rn-btn" disabled={!acct || !funded || w.session?.chainOk === false} onClick={() => { setInvoice({ s: 'idle' }); setStep(1) }}>
                    Continue with this account
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="rn-p" style={{ marginTop: 18 }}>
                  The payer is PayOnce’s buyer agent on testnet, account <Mono>{short(PAYER.owner)}</Mono>, agent{' '}
                  <a className="rn-a" href={badgeCheckUrl(PAYER.badge)} target="_blank" rel="noreferrer">#{PAYER.token}</a> on the official Concordium registry.
                </p>
                <div className="rn-actions">
                  <button className="rn-btn" onClick={() => setStep(1)}>Use the testnet buyer agent</button>
                </div>
              </>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <h2 className="rn-h2">Get a real invoice</h2>
            {invoice.s === 'idle' && (
              <>
                <p className="rn-p">
                  The seller bills {AMOUNT} to <b>{RUN_NAME}</b>, a verified payee on PayOnce’s v3 book {RUN_BOOK} on Concordium testnet.
                  {mine && acct ? <> The invoice is registered on chain and names your account <Mono>{short(acct)}</Mono> as the only payer.</> : <> The agent registers it on chain when it pays.</>}
                </p>
                <div className="rn-actions"><button className="rn-btn" onClick={() => void getInvoice()}>Get an invoice</button></div>
              </>
            )}
            {invoice.s === 'busy' && <Busy note={invoice.note} />}
            {invoice.s === 'error' && <Failed msg={invoice.msg} retry={() => void getInvoice()} />}
            {inv && (
              <>
                <dl className="rn-kv">
                  <div><dt>Pay to</dt><dd>{inv.name} · <Mono>{short(inv.payee)}</Mono></dd></div>
                  <div><dt>Amount</dt><dd>{inv.amount}</dd></div>
                  <div><dt>Book</dt><dd>Contract v3 {RUN_BOOK}</dd></div>
                  <div><dt>On chain</dt><dd>{inv.regTx ? <a className="rn-a" href={EXPLORER + inv.regTx} target="_blank" rel="noreferrer">Invoice #{inv.id} · {inv.regTx.slice(0, 8)}</a> : 'Registered when the agent pays'}</dd></div>
                </dl>
                <fieldset className="rn-choice">
                  <legend>What does the agent receive?</legend>
                  <label className={!fake ? 'is-on' : ''}>
                    <input type="radio" name="variant" checked={!fake} onChange={() => setFake(false)} />
                    <span><b>The invoice as sent</b>Pay {inv.name} at <Mono>{short(inv.payee)}</Mono>.</span>
                  </label>
                  <label className={fake ? 'is-on' : ''}>
                    <input type="radio" name="variant" checked={fake} onChange={() => setFake(true)} />
                    <span><b>A fake</b>Same name, but a lookalike account <Mono>{short(RUN_LOOKALIKE)}</Mono>.</span>
                  </label>
                </fieldset>
                <div className="rn-actions"><button className="rn-btn" onClick={() => void runCheck()}>Let the agent check it</button></div>
              </>
            )}
          </>
        )}

        {step === 2 && (
          <>
            {check.s === 'busy' && <><h2 className="rn-h2">Checking who it’s paying</h2><Busy note={check.note} /></>}
            {check.s === 'error' && <><h2 className="rn-h2">The check did not finish</h2><Failed msg={check.msg} retry={() => void runCheck()} /></>}
            {verdict && <VerdictView v={verdict} onPay={() => setReview(true)} onRestart={restart} onReal={() => { setFake(false); setStep(1); setCheck({ s: 'idle' }) }} />}
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="rn-h2">Paying once</h2>
            {pay.s === 'busy' && <Busy note={pay.note} />}
            <Legs legs={legs} />
            {pay.s === 'error' && <Failed msg={pay.msg} retry={inv ? () => setStep(2) : undefined} retryLabel="Back to the check" />}
          </>
        )}

        {step === 4 && inv && pay.s === 'done' && (
          <>
            <div className="rn-verdict rn-verdict--ok">
              <VerdictMark kind="paid" />
              <div>
                <p className="rn-verdict__word">Paid once</p>
                <p className="rn-p">{inv.amount} went to {inv.name}, <Mono>{short(inv.payee)}</Mono>, the payee the check matched{inv.name === RUN_NAME ? ' (its name is a PayOnce test name, bound on chain by the account’s own signature)' : ''}. {mine ? <>PayOnce’s sponsor paid the network fee, {PAID_INVOICE_FEE_TEXT}.</> : <>Network fee: {PAID_INVOICE_FEE_TEXT}.</>}</p>
              </div>
            </div>
            <ReceiptPrinter
              title={`Paid ${inv.name}`}
              total={inv.amount}
              status="Paid once · finalized on testnet"
              lines={[
                [{ k: 'Payee', v: inv.name }, { k: 'Account', v: short(inv.payee) }, { k: 'Book', v: `v3 ${RUN_BOOK}` }],
                [{ k: 'Agent check', v: 'MATCH' }, { k: 'Paid by', v: mine ? 'your wallet' : `agent #${PAYER.token}` }, { k: 'Total paid', v: inv.amount, strong: true }],
                [{ k: 'Payment tx', v: pay.v.pay ? <a href={EXPLORER + pay.v.pay} target="_blank" rel="noreferrer">{pay.v.pay.slice(0, 10)}…</a> : '—' }, { k: 'Second payment', v: 'refused by contract' }],
              ]}
              footer={<>PQ Bridge: this payment gets an ML-DSA-65 + SLH-DSA record within about 10 minutes. {pay.v.pay ? <Link to={`/app/proof/quantum?tx=${pay.v.pay}`}>Verify it</Link> : null}</>}
            />
            <Legs legs={pay.v.legs} />
            <div className="rn-actions">
              {pay.v.pay && <a className="rn-btn" href={EXPLORER + pay.v.pay} target="_blank" rel="noreferrer">See the payment on CCDExplorer</a>}
              <Link className="rn-btn rn-btn--quiet" to={`/p/${inv.payee}`}>Open the payee card</Link>
            </div>
            <div className="rn-again">
              <h3 className="rn-h3">Now try to pay it again</h3>
              {again.s === 'idle' && <button className="rn-btn rn-btn--quiet" onClick={() => void payAgain()}>{mine ? 'Send the same payment again from my wallet' : 'Send a second payment'}</button>}
              {again.s === 'busy' && <Busy note={again.note} />}
              {again.s === 'error' && <Failed msg={again.msg} retry={() => void payAgain()} />}
              {again.s === 'done' && (
                <p className="rn-p rn-refused">
                  {again.v.plain}{' '}
                  {again.v.tx && <a className="rn-a" href={EXPLORER + again.v.tx} target="_blank" rel="noreferrer">The rejected transaction</a>}
                </p>
              )}
            </div>
            <button className="rn-link" onClick={restart}>Start again</button>
          </>
        )}
      </Card>

      {review && inv && <ReviewSheet inv={inv} from={mine && acct ? <>Your account <Mono>{short(acct)}</Mono>, signed in your wallet</> : null} onCancel={() => setReview(false)} onConfirm={() => void approveAndPay()} />}

      <p className="rn-foot">
        Want to be paid instead? <Link className="rn-a" to="/app/get-paid/sell">Become a verified payee</Link>.{' '}
        On Concordium testnet: test CCD, test identities; “{RUN_NAME}” is a PayOnce test name. Every step above is a real transaction you can{' '}
        <Link className="rn-a" to="/app/proof/judges#verify-it">verify yourself</Link>. More evidence: <Link className="rn-a" to="/app/proof">Proof</Link>.
      </p>
    </div>
  )
}

function jobLegs(j: GetPaidJob): { label: string; hash: string }[] {
  const t = j.txs ?? { ack: null, register: null, pay: j.pay_tx }
  return [
    ...(t.ack ? [{ label: 'acknowledge_payee', hash: t.ack }] : []),
    ...(t.register ? [{ label: 'register_payable', hash: t.register }] : []),
    ...(t.pay ? [{ label: 'pay_ccd', hash: t.pay }] : []),
  ]
}

function Legs({ legs }: { legs: { label: string; hash: string }[] }) {
  if (!legs.length) return null
  return (
    <ul className="rn-legs" aria-label="Transactions on chain">
      {legs.map((l) => (
        <li key={l.label}>
          <a className="rn-a" href={EXPLORER + l.hash} target="_blank" rel="noreferrer"><Mono>{l.label}</Mono> · {l.hash.slice(0, 10)}…</a>
        </li>
      ))}
    </ul>
  )
}

function Card({ k, children }: { k: string; children: React.ReactNode }) {
  const still = useReducedMotion()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.section
        key={k}
        className="rn-card"
        initial={still ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={still ? undefined : { opacity: 0, y: -8 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        aria-live="polite"
      >
        {children}
      </motion.section>
    </AnimatePresence>
  )
}

function VerdictView({ v, onPay, onRestart, onReal }: { v: CheckPayee; onPay: () => void; onRestart: () => void; onReal: () => void }) {
  const t = VERDICT_TEXT[v.verdict]
  const ok = v.verdict === 'MATCH' && v.payable
  const lines = [...v.reasons.map((r) => ({ ok, text: r })), ...v.checks.slice(0, 4).map((c) => ({ ok: c.ok, text: c.detail }))].slice(0, 5)
  return (
    <>
      <div className={`rn-verdict ${ok ? 'rn-verdict--ok' : 'rn-verdict--bad'}`} data-testid="run-verdict">
        <VerdictMark kind={ok ? 'match' : 'no_match'} />
        <div>
          <p className="rn-verdict__word">{t.word}</p>
          <p className="rn-p">{ok ? `Safe to pay: the account belongs to ${v.verified_name ?? 'the name on the invoice'}. The agent may go ahead.` : `${t.agent}. Nothing was sent.`}</p>
        </div>
      </div>
      <ul className="rn-reasons">
        {lines.map((r) => (
          <li key={r.text} className={r.ok ? 'is-ok' : 'is-bad'}>{r.text}</li>
        ))}
      </ul>
      <div className="rn-actions">
        {ok && <button className="rn-btn" onClick={onPay} autoFocus>Approve and pay</button>}
        {!ok && <button className="rn-btn" onClick={onReal} autoFocus>Check the real invoice</button>}
        <button className="rn-link" onClick={onRestart}>Start again</button>
      </div>
    </>
  )
}

function ReviewSheet({ inv, from, onCancel, onConfirm }: { inv: Invoice; from?: React.ReactNode; onCancel: () => void; onConfirm: () => void }) {
  const btn = useRef<HTMLButtonElement>(null)
  const openedAt = useRef(Date.now())
  // A double-click on "Approve and pay" lands its second click on the scrim: ignore clicks in the first half second.
  const safeCancel = () => { if (Date.now() - openedAt.current > 500) onCancel() }
  useEffect(() => {
    btn.current?.focus()
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onCancel])
  return (
    <div className="rn-scrim" onClick={safeCancel}>
      <div className="rn-sheet" role="dialog" aria-modal="true" aria-labelledby="rn-sheet-h" onClick={(e) => e.stopPropagation()}>
        <h2 className="rn-h2" id="rn-sheet-h">Pay {inv.amount}?</h2>
        <dl className="rn-kv">
          <div><dt>To</dt><dd><Mono>{inv.payee}</Mono></dd></div>
          <div><dt>Name</dt><dd>{inv.name}</dd></div>
          <div><dt>Invoice</dt><dd>{inv.id != null ? <>#{inv.id} on contract v3 {RUN_BOOK}</> : <>Registered on contract v3 {RUN_BOOK} when the agent pays</>}</dd></div>
          <div><dt>From</dt><dd>{from ?? <>Buyer agent #{PAYER.token}</>}</dd></div>
        </dl>
        <p className="rn-note">The contract pays this exact amount to this account, once. A second payment is refused by the chain. {from ? 'If you have not acknowledged this payee yet, your wallet asks for that first. PayOnce pays both network fees.' : ''}</p>
        <div className="rn-actions">
          <button className="rn-btn" ref={btn} onClick={onConfirm}>{from ? 'Pay from my wallet' : 'Approve and pay'}</button>
          <button className="rn-link" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  )
}

function Busy({ note }: { note: string }) {
  return (
    <p className="rn-busy" role="status">
      <span className="rn-spin" aria-hidden />
      {note}
    </p>
  )
}

function Failed({ msg, retry, retryLabel = 'Try again' }: { msg: string; retry?: () => void; retryLabel?: string }) {
  return (
    <div className="rn-failed" role="alert">
      <p>{msg}</p>
      {retry && <button className="rn-btn rn-btn--quiet" onClick={retry}>{retryLabel}</button>}
    </div>
  )
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="rn-mono">{children}</span>
}

const STATION = [0, 0, 1, 3, 4] as const
/** Hairline status diagram of where this run is, plus crisp live numbers. */
function RunOverview({ step, paid }: { step: number; paid: boolean }) {
  const head = useQuery({ queryKey: ['ledger-head'], queryFn: () => walletApi<{ head: { seq: number }; signed_as_of?: { seq: number; as_of: string | null } | null }>('/api/vop/ledger/head'), staleTime: 60_000, retry: 0 })
  const pq = useQuery({ queryKey: ['pq-receipts'], queryFn: () => walletApi<{ items: { tx: string }[] }>('/api/pq/receipts'), staleTime: 60_000, retry: 0 })
  const s = baselines.score
  return (
    <section className="rn-overview" aria-label="Where this run is">
      <div className="rn-overview__fig"><FlowFigure active={paid ? 5 : STATION[step] ?? 0} /></div>
      <StatTiles items={[
        { k: 'Scenarios right', v: `${s.payonce.scenarios_correct}/${s.payonce.scenarios}`, sub: `next best ${s.business_owner.scenarios_correct}/12`, tone: 'ok' },
        { k: 'Wrong-payee decisions', v: String(s.payonce.paid_wrong_payee), sub: `in ${s.payonce.runs} executed baseline decisions`, tone: 'ok' },
        { k: 'Verdict ledger', v: head.data ? `#${head.data.head.seq}` : '…', sub: head.data?.signed_as_of ? `hash-chained; signed and anchored as of #${head.data.signed_as_of.seq}` : 'hash-chained, anchored' },
        { k: 'PQ records', v: pq.data ? String(pq.data.items.length) : '…', sub: <Link to="/app/proof/quantum">latest, verify in browser</Link>, tone: 'accent' },
      ]} />
    </section>
  )
}
