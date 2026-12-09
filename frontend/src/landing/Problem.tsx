// The story starts with the problem: invoice fraud changes the account, not the name. An agent that pays from an
// invoice falls for it the same way. One figure, three short facts, a real public number with its source.
import { motion, useReducedMotion } from 'framer-motion'
import { FigSwap } from '../design/Figures'
import { Term } from '../design/Term'
import { EASE, Rise } from './bits'
import { HERO_WHY, IC3_2025_URL } from './Hero'

const IC3 = 'https://www.ic3.gov/annualreport/reports/2025_IC3Report.pdf'

export function Problem() {
  const still = useReducedMotion()
  const facts = [
    { b: 'The name stays, the account changes.', t: 'A fake invoice keeps the supplier’s name and swaps the bank or wallet details. Business email compromise cost US$3.05 billion in reported losses in 2025.', src: true },
    { b: 'Agents read invoices too.', t: 'An AI agent that pays from an invoice can be fooled exactly like a person, only faster and with nobody looking.' },
    { b: 'Banks already check this.', t: <>EU banks must run <Term k="vop">Verification of Payee</Term> before a transfer. PayOnce runs the same check for agents, on chain, before money moves.</> },
  ]
  return (
    <section className="po-problem po-section" id="problem" aria-labelledby="po-problem-h">
      <div className="po-wrap po-problem__grid">
        <div>
          <Rise as="h2" text={'Fraud changes the account,\nnot the name.'} className="po-h2" id="po-problem-h" />
          <ol className="po-problem__facts">
            {facts.map((f, i) => (
              <motion.li key={f.b} initial={still ? false : { opacity: 0, x: -16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, amount: 0.5 }} transition={{ duration: 0.6, ease: EASE, delay: 0.1 + i * 0.1 }}>
                <b>{f.b}</b>
                <span>{f.t}{f.src ? <> (<a href={IC3} target="_blank" rel="noreferrer">FBI IC3, 2025 report</a>)</> : null}</span>
              </motion.li>
            ))}
          </ol>
        </div>
        <div className="po-problem__fig"><FigSwap title="An invoice whose pay-to line was swapped" /></div>
      </div>
    </section>
  )
}

// The public number behind the hook, shown on /how beside the problem.
export function StatBand() {
  return (
    <section className="po-statband" aria-label="Why it matters" data-testid="stat-band">
      <div className="po-wrap po-statband__in">
        <p className="po-statband__why">{HERO_WHY}</p>
        <p className="po-statband__stat" data-testid="hero-stat"><b>$3.05B</b> lost to business email compromise in 2025, from 24,768 complaints. <a href={IC3_2025_URL} target="_blank" rel="noreferrer">FBI IC3 2025 Internet Crime Report</a></p>
      </div>
    </section>
  )
}
