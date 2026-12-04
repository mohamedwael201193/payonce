import { motion, useInView, useReducedMotion } from 'framer-motion'
import { useRef } from 'react'
import { CopyButton, EASE, Rise } from './bits'
import data from './baselines.json'

/** Executed baselines (docs/proof/baselines-latest.json): the same live scenarios through six payment policies. */
export const MODES = [
  { key: 'naive', label: 'Naive agent', short: 'Naive agent', note: 'pays every invoice' },
  { key: 'wallet_binding', label: 'VeriFlow-style: badge wallet binding', short: 'VeriFlow-style', note: 'valid registry badge + payTo is the agent’s own account' },
  { key: 'business_owner', label: 'Business owner', short: 'Business owner', note: 'wallet binding + a business identity owns the wallet' },
  { key: 'escrow_payout_hold', label: 'ClearToPay-style: vetted supplier + payout hold', short: 'ClearToPay-style, vetted', note: 'best case: pays only supplier payout accounts the buyer onboarded; no name check' },
  { key: 'escrow_self_registered', label: 'ClearToPay-style: self-registered supplier + payout hold', short: 'ClearToPay-style, self-registered', note: 'a supplier registers its own account; no name check, no vetting' },
  { key: 'payonce', label: 'PayOnce', short: 'PayOnce', note: 'the account belongs to the name on the invoice' },
] as const
type Mode = (typeof MODES)[number]['key']
type Row = { id: string; title: string; truth: string; decisions: Record<Mode, string>; payonce_verdict: string }

const COMMAND = 'node api/scripts/baselines.mjs'
const VERDICT_WORD: Record<string, string> = { MATCH: 'Match', CLOSE_MATCH: 'Close match', NO_MATCH: 'No match', UNVERIFIED: 'Not possible' }

function Cell({ row, mode, on, delay }: { row: Row; mode: Mode; on: boolean; delay: number }) {
  const still = useReducedMotion()
  const decided = row.decisions[mode]
  const right = decided === row.truth
  const word = mode === 'payonce' ? (VERDICT_WORD[row.payonce_verdict] ?? row.payonce_verdict) : decided === 'pay' ? 'Pays' : 'Refuses'
  return (
    <td className={`po-base__cell ${right ? 'is-right' : 'is-wrong'}`} data-testid={`base-${row.id}-${mode}`} data-mode={MODES.find((m) => m.key === mode)?.label}>
      <motion.span
        initial={still ? false : { opacity: 0, scale: 0.6 }}
        animate={on || still ? { opacity: 1, scale: 1 } : {}}
        transition={{ duration: 0.35, ease: EASE, delay: still ? 0 : delay }}
      >
        <svg viewBox="0 0 16 16" aria-hidden>
          {right ? <path d="M3 8.5l3 3 7-7" /> : <path d="M4 4l8 8M12 4l-8 8" />}
        </svg>
        <b>{word}</b>
        {!right && decided === 'pay' ? <small>wrong payee</small> : null}
      </motion.span>
    </td>
  )
}

export function Baselines() {
  const ref = useRef<HTMLDivElement>(null)
  const on = useInView(ref, { once: true, amount: 0.05 })
  const rows = data.rows as Row[]
  const score = data.score as Record<Mode, { scenarios_correct: number; scenarios: number; runs_correct: number; runs: number; paid_wrong_payee: number }>
  return (
    <section className="po-base po-section" id="baselines" aria-label="Executed baselines">
      <div className="po-wrap" ref={ref}>
        <p className="po-eyebrow">Executed baselines · live testnet · {data.repeats} repeats each</p>
        <Rise as="h2" text={'A valid badge proves the wallet.\nNot the company you meant to pay.'} className="po-h2" />
        <p className="po-base__lead">
          The same {rows.length} invoices, sent through six agents. One pays anything. One checks the registry badge and that the money goes to the agent’s own account (VeriFlow’s check). One also asks that a verified business owns that account. Two follow ClearToPay: a payout account behind a payout-change hold, either only for suppliers the buyer vetted (best case for it) or for any supplier that registered itself. PayOnce checks that the account belongs to the company named on the invoice. Decisions only: no baseline ever pays.
        </p>
        <div className="po-base__score" role="list">
          {MODES.map((m) => (
            <div key={m.key} role="listitem" className={`po-base__tile ${m.key === 'payonce' ? 'is-us' : ''}`}>
              <span>{m.label}</span>
              <strong className="tabular" data-testid={`score-${m.key}`}>{score[m.key].scenarios_correct}/{score[m.key].scenarios}</strong>
              <small>{m.key === 'escrow_payout_hold' || m.key === 'escrow_self_registered' ? `${score[m.key].paid_wrong_payee} auto-payments that should have stopped (wrong name, close match) in ${score[m.key].runs} runs` : `${score[m.key].paid_wrong_payee} payments to a wrong payee in ${score[m.key].runs} runs`}</small>
              <i aria-hidden><motion.b initial={{ scaleX: 0 }} animate={{ scaleX: on ? score[m.key].scenarios_correct / score[m.key].scenarios : 0 }} transition={{ duration: 1.1, ease: EASE, delay: 0.2 }} /></i>
              <em>{m.note}</em>
            </div>
          ))}
        </div>
        <div className="po-base__tablewrap">
          <table className="po-base__table">
            <thead>
              <tr><th scope="col">Invoice</th>{MODES.map((m) => <th key={m.key} scope="col" title={m.label}>{m.short}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  <th scope="row"><span className="po-mono">{r.id}</span>{r.title}<small>{r.truth === 'pay' ? 'Should pay' : 'Should not pay on its own'}</small></th>
                  {MODES.map((m, k) => <Cell key={m.key} row={r} mode={m.key} on={on} delay={0.15 + i * 0.06 + k * 0.03} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="po-base__foot">
          <span className="po-base__cmd" data-dark>
            <code className="po-mono">$ {COMMAND}</code>
            <CopyButton text={COMMAND} label="Copy" />
          </span>
          <span>Keyless. Run {new Date(data.generated_at).toISOString().slice(0, 16).replace('T', ' ')} UTC · runs sha256 <span className="po-mono">{data.runs_sha256.slice(0, 12)}…</span> · S1 uses the PayOnce test name “PayOnce Labs”; B1–B3 use devmo, a real testnet business identity bound from its own wallet.</span>
        </div>
      </div>
    </section>
  )
}
