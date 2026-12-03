// A receipt that prints: the paper feeds out of a slot, line by line (transform only, ~1.4 s).
// Under prefers-reduced-motion it is shown already printed. Every line is a real value passed in.
import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import './design.css'

export interface ReceiptLine { k: string; v: ReactNode; strong?: boolean }

export function ReceiptPrinter({ title, lines, foot, play = true, testid }: { title: string; lines: ReceiptLine[]; foot?: ReactNode; play?: boolean; testid?: string }) {
  const still = useReducedMotion() || !play
  return (
    <motion.div className="prp" data-testid={testid} initial={still ? 'show' : 'hide'} whileInView="show" viewport={{ once: true, amount: 0.2 }}>
      <div className="prp-slot" aria-hidden><span /></div>
      <div className="prp-clip">
        <motion.div className="prp-paper" variants={{ hide: { y: '-100%' }, show: { y: '0%', transition: { duration: 1.4, ease: [0.22, 1, 0.36, 1] } } }}>
          <p className="prp-title">{title}</p>
          <dl>
            {lines.map((l, i) => (
              <motion.div key={l.k} className={l.strong ? 'is-strong' : ''} variants={{ hide: { opacity: 0 }, show: { opacity: 1, transition: { delay: 0.5 + i * 0.12 } } }}>
                <dt>{l.k}</dt><dd>{l.v}</dd>
              </motion.div>
            ))}
          </dl>
          {foot ? <div className="prp-foot">{foot}</div> : null}
          <div className="prp-tear" aria-hidden />
        </motion.div>
      </div>
    </motion.div>
  )
}
