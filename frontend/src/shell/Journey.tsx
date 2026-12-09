// The primary journey on Overview: "Start: pay an invoice safely", with a stepper (done / next / remaining),
// and the two first-class entry points: try it without a wallet, or use your own Concordium wallet.
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Check, Play, Wallet } from 'lucide-react'
import { useWallet } from '../wallet/WalletContext'
import { IlloCheck, IlloInvoiceShield, IlloPayOnce, IlloPreview, IlloReceipt, IlloWallet } from '../design/Illos'
import { journeyDoneUpTo, useJourneyProgress } from './journeyProgress'
import './journey.css'

export const JOURNEY = [
  { key: 'connect', t: 'Connect wallet', s: 'Your own Concordium wallet, testnet.' },
  { key: 'check', t: 'Check a payee', s: 'Does the account belong to the name on the invoice?' },
  { key: 'preview', t: 'Preview before pay', s: 'See the verdict and what the contract will do.' },
  { key: 'pay', t: 'Pay once', s: 'Sign in your wallet. A second payment is refused.' },
  { key: 'receipt', t: 'Receipt', s: 'Printed from the chain, then verified.' },
] as const

const STEP_TO: Record<(typeof JOURNEY)[number]['key'], string> = {
  connect: '/app/pay',
  check: '/app/pay/check',
  preview: '/app/pay/check#preview',
  pay: '/app/pay',
  receipt: '/app/proof',
}

const STEP_ILLO = { connect: IlloWallet, check: IlloCheck, preview: IlloPreview, pay: IlloPayOnce, receipt: IlloReceipt } as const

export function JourneyStepper({ doneUpTo, compact = false, earlierSteps = [], numbered = false }: { doneUpTo: number; compact?: boolean; earlierSteps?: readonly string[]; numbered?: boolean }) {
  const still = useReducedMotion()
  return (
    <ol className={`jy-steps${compact ? ' jy-steps--compact' : ''}`} aria-label="Pay an invoice safely: steps" data-testid="journey-steps">
      {JOURNEY.map((s, i) => {
        const state = i < doneUpTo ? 'done' : i === doneUpTo ? 'next' : 'todo'
        const earlier = state === 'done' && s.key !== 'connect' && earlierSteps.includes(s.key)
        // A visitor exploring without a wallet sees plain step numbers, not a locked queue.
        const label = numbered ? `Step ${i + 1}` : state === 'done' ? (earlier ? 'Earlier on this account' : 'Done') : state === 'next' ? 'Next' : 'Remaining'
        return (
          <motion.li key={s.key} className={`jy-step is-${state}${earlier ? ' is-earlier' : ''}`} initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 * i, duration: 0.35 }} aria-current={state === 'next' ? 'step' : undefined}>
            <span className="jy-dot jy-dot--illo" aria-hidden>{state === 'done' ? <Check size={16} strokeWidth={3} /> : (() => { const I = STEP_ILLO[s.key]; return <I size={34} /> })()}</span>
            <span className="jy-txt"><Link to={STEP_TO[s.key]} className="jy-link"><b>{s.t}</b></Link><small>{s.s}</small></span>
            <span className="jy-state">{label}</span>
          </motion.li>
        )
      })}
    </ol>
  )
}

export function Journey() {
  const w = useWallet()
  const connected = !!w.session
  const acct = w.session?.account ?? null
  const progress = useJourneyProgress(acct)
  return (
    <section className="jy sx-card" aria-labelledby="jy-h" data-testid="journey">
      <div className="jy__head jy__head--illo">
        <div>
        <p className="jy__k">Start: pay an invoice safely</p>
        <h2 id="jy-h">Your agent is about to pay an invoice. PayOnce checks the payee first.</h2>
        <p className="jy__story">Connect your Concordium wallet, check who owns the receiving account, preview what the contract will do, pay once, and keep a receipt you can verify on chain.</p>
        </div>
        <IlloInvoiceShield size={170} className="jy__illo" />
      </div>
      <div className="jy__entries">
        <Link to="/app/pay" className="jy-entry jy-entry--primary" data-testid="entry-wallet">
          <span className="jy-entry__icon" aria-hidden><Wallet size={22} /></span>
          <span className="jy-entry__txt"><b>Use with your wallet</b><small>{connected ? 'Wallet connected. Continue: check a payee, preview, pay once.' : 'Connect your Concordium wallet and pay a real testnet invoice, once.'}</small></span>
          <ArrowRight size={20} aria-hidden className="jy-entry__arrow" />
        </Link>
        <Link to="/try" className="jy-entry" data-testid="entry-try">
          <span className="jy-entry__icon" aria-hidden><Play size={22} /></span>
          <span className="jy-entry__txt"><b>Try it now (no wallet)</b><small>An interactive tour: live testnet checks through our agent, the 4 verdicts, the receipt and the proof.</small></span>
          <ArrowRight size={20} aria-hidden className="jy-entry__arrow" />
        </Link>
      </div>
      <JourneyStepper doneUpTo={journeyDoneUpTo(connected, progress.done)} earlierSteps={progress.earlier} numbered={!connected && progress.done.length === 0} />
      <p className="jy__seller">
        <span>Selling to agents?</span>
        <Link to="/app/get-paid" className="sx-cta sx-cta--ghost" data-testid="entry-seller">Get verified so agents can pay you <ArrowRight size={16} aria-hidden /></Link>
      </p>
    </section>
  )
}
