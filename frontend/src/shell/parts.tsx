// Shared pieces of the S1 light shell: KPI cards with count-up and sparkline, rubber-stamp badges,
// the black thermal receipt printer, spend-mandate caps.
import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CountUp } from '../design/CountUp'
import { stamp } from './shellData'
import './shell-pages.css'

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral'

/** A tiny inline sparkline drawn from real series values (cumulative counts through the run). */
export function Sparkline({ values, tone = 'ok', label }: { values: number[]; tone?: Tone; label: string }) {
  const w = 120
  const h = 34
  const vals = values.length > 1 ? values : [0, ...values]
  const max = Math.max(1, ...vals)
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * w, h - 3 - (v / max) * (h - 8)] as const)
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const area = `${d} L${w} ${h} L0 ${h} Z`
  return (
    <svg className={`sp sp--${tone}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path d={area} className="sp__area" />
      <path d={d} className="sp__line" pathLength={1} />
    </svg>
  )
}

export function Kpi({ value, total, label, sub, spark, tone = 'neutral', href, testid, delay = 0 }: {
  value: number | null
  total?: number
  label: string
  sub?: ReactNode
  spark?: { values: number[]; label: string }
  tone?: Tone
  href?: string
  testid?: string
  delay?: number
}) {
  const still = useReducedMotion()
  const body = (
    <>
      <p className="kpi__num">
        {value == null ? <span className="kpi__wait" aria-label="Loading">…</span> : <CountUp value={value} />}
        {total != null ? <span className="kpi__den">/{total}</span> : null}
      </p>
      <p className="kpi__label">{label}</p>
      {spark ? <Sparkline values={spark.values} tone={tone === 'neutral' ? 'ok' : tone} label={spark.label} /> : null}
      {sub ? <p className="kpi__sub">{sub}</p> : null}
    </>
  )
  const cls = `kpi kpi--${tone}`
  const anim = { initial: still ? false : { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay, ease: [0.16, 1, 0.3, 1] as const } }
  return href
    ? <motion.a {...anim} className={cls} href={href} data-testid={testid}>{body}</motion.a>
    : <motion.div {...anim} className={cls} data-testid={testid}>{body}</motion.div>
}

/** A rubber stamp that stamps in (scale 1.6 → 1 with a small rotation). */
export function Stamp({ text, tone, delay = 0, size = 'md' }: { text: string; tone: Tone; delay?: number; size?: 'sm' | 'md' | 'lg' }) {
  const still = useReducedMotion()
  const ref = useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = useState(!!still)
  // Stamp once it scrolls into view, or straight away if it is already on screen. Timed fallback so it never stays hidden.
  useEffect(() => {
    if (seen) return
    const el = ref.current
    const show = () => setSeen(true)
    const r = el?.getBoundingClientRect()
    if (r && r.top < window.innerHeight && r.bottom > 0) { show(); return }
    const io = el && 'IntersectionObserver' in window ? new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) show() }, { threshold: 0.2 }) : null
    if (io && el) io.observe(el)
    const t = window.setTimeout(show, 3000)
    return () => { io?.disconnect(); window.clearTimeout(t) }
  }, [seen])
  return (
    <motion.span
      ref={ref}
      className={`rst rst--${tone} rst--${size}`}
      initial={still ? false : { opacity: 1, scale: 1.7, rotate: -14 }}
      animate={seen ? { opacity: 1, scale: 1, rotate: -6 } : { opacity: 1, scale: 1.7, rotate: -14 }}
      transition={{ type: 'spring', stiffness: 420, damping: 22, delay }}
      data-testid="stamp"
    >
      {text}
    </motion.span>
  )
}

export function when(iso: string | null | undefined): string {
  return iso ? stamp(iso) : ''
}

/** dqnamo-style black thermal printer: a black body with a slot; the paper feeds out and ends in a torn edge. */
export function ThermalPrinter({ heading, sub, lines, action, stampText, stampTone = 'ok', testid }: {
  heading: string
  sub?: string
  lines: { k: string; v: ReactNode }[]
  action?: ReactNode
  stampText?: string
  stampTone?: Tone
  testid?: string
}) {
  const still = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const [printed, setPrinted] = useState(!!still)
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
    const t = window.setTimeout(() => setPrinted(true), 1800)
    return () => { window.removeEventListener('scroll', check); window.clearTimeout(t) }
  }, [still, printed])
  const on = !!still || printed
  return (
    <div className="tp" ref={root} data-testid={testid} data-printed={on ? 'yes' : 'no'}>
      <div className="tp-body" aria-hidden>
        <span className="tp-brand">PayOnce</span>
        <span className="tp-vents"><i /><i /><i /></span>
        <span className="tp-led" />
        <div className="tp-slot" />
      </div>
      <div className="tp-clip">
        <motion.div className="tp-paper" initial={false} animate={{ y: on ? '0%' : '-101%' }} transition={{ duration: still ? 0 : 1.3, ease: [0.22, 1, 0.36, 1] }}>
          <p className="tp-h">{heading}</p>
          {sub ? <p className="tp-sub">{sub}</p> : null}
          <div className="tp-rule" aria-hidden />
          <dl>
            {lines.map((l, i) => (
              <motion.div key={l.k} initial={false} animate={{ opacity: on ? 1 : 0 }} transition={{ delay: still ? 0 : 0.5 + i * 0.12 }}>
                <dt>{l.k}</dt><dd>{l.v}</dd>
              </motion.div>
            ))}
          </dl>
          {stampText ? <div className="tp-stamp"><Stamp text={stampText} tone={stampTone} size="sm" delay={still ? 0 : 1.1} /></div> : null}
          <div className="tp-tear" aria-hidden />
        </motion.div>
      </div>
      {action ? <div className="tp-action">{action}</div> : null}
    </div>
  )
}

export function VerifyLink({ to, children = 'Verify receipt' }: { to: string; children?: ReactNode }) {
  return <Link className="sx-cta" to={to} data-testid="verify-receipt">{children}</Link>
}
