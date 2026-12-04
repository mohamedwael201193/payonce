// A receipt that prints: the paper feeds out of a slot, line by line (transform only, ~1.4 s).
// Under prefers-reduced-motion it is shown already printed. Every line is a real value passed in.
import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import './design.css'

export interface ReceiptLine { k: string; v: ReactNode; strong?: boolean }

export function ReceiptPrinter({ title, lines, foot, play = true, testid }: { title: string; lines: ReceiptLine[]; foot?: ReactNode; play?: boolean; testid?: string }) {
  const reduce = useReducedMotion()
  const still = reduce || !play
  const root = useRef<HTMLDivElement>(null)
  // The receipt prints once it is on screen. IntersectionObserver is unreliable on some layouts, so a scroll/resize
  // check backs it up; if neither fires, a 2.5 s fallback prints it anyway. It is never left as an empty slot.
  const [printed, setPrinted] = useState(still)
  useEffect(() => {
    if (still || printed) return
    const el = root.current
    if (!el) return
    const check = () => {
      const r = el.getBoundingClientRect()
      if (r.top < window.innerHeight * 0.95 && r.bottom > 0) setPrinted(true)
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    const t = window.setTimeout(() => setPrinted(true), 2500)
    return () => {
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
      window.clearTimeout(t)
    }
  }, [still, printed])
  const on = still || printed
  return (
    <div className="prp" data-testid={testid} ref={root} data-printed={on ? 'yes' : 'no'}>
      <div className="prp-slot" aria-hidden><span /></div>
      <div className="prp-clip">
        <motion.div className="prp-paper" initial={false} animate={{ y: on ? '0%' : '-100%' }} transition={{ duration: still ? 0 : 1.2, ease: [0.22, 1, 0.36, 1] }}>
          <p className="prp-title">{title}</p>
          <dl>
            {lines.map((l, i) => (
              <motion.div key={l.k} className={l.strong ? 'is-strong' : ''} initial={false} animate={{ opacity: on ? 1 : 0 }} transition={{ delay: still ? 0 : 0.45 + i * 0.1 }}>
                <dt>{l.k}</dt><dd>{l.v}</dd>
              </motion.div>
            ))}
          </dl>
          {foot ? <div className="prp-foot">{foot}</div> : null}
          <div className="prp-tear" aria-hidden />
        </motion.div>
      </div>
    </div>
  )
}
