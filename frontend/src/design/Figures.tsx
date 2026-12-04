// Hairline figures, drawn for PayOnce (original line art, 1.5px ink strokes with one accent fill).
// Each draws its lines once when it scrolls into view; under prefers-reduced-motion it is simply there.
import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import './design.css'

type P = { className?: string; title?: string; size?: number }

function Fig({ children, className, title, w = 240, h = 160, size }: P & { children: ReactNode; w?: number; h?: number }) {
  const still = useReducedMotion()
  // The svg owns the in-view trigger (paths are poor IntersectionObserver targets); paths follow by variants.
  return (
    <motion.svg className={`pf ${className ?? ''}`} viewBox={`0 0 ${w} ${h}`} width={size ?? w} height={size ? (size * h) / w : h}
      role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} fill="none" strokeLinecap="round" strokeLinejoin="round"
      initial={still ? 'show' : 'hide'} whileInView="show" viewport={{ once: true, amount: 0.3 }}>
      {children}
    </motion.svg>
  )
}

/** A line that draws itself once its figure is in view. */
function L({ d, delay = 0, accent = false, dash = false, w = 1.5 }: { d: string; delay?: number; accent?: boolean; dash?: boolean; w?: number }) {
  const v = dash
    ? { hide: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.4, delay } } }
    : { hide: { pathLength: 0, opacity: 0 }, show: { pathLength: 1, opacity: 1, transition: { duration: 0.9, delay, ease: [0.65, 0, 0.35, 1] } } }
  return <motion.path d={d} className={accent ? 'pf-a' : 'pf-i'} strokeWidth={w} strokeDasharray={dash ? '3 5' : undefined} variants={v as never} />
}
function Fill({ d, delay = 0.6 }: { d: string; delay?: number }) {
  return <motion.path d={d} className="pf-fill" variants={{ hide: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.5, delay } } }} />
}

/** The problem: an invoice whose "pay to" line was quietly swapped. */
export function FigSwap(p: P) {
  return (
    <Fig {...p}>
      <L d="M40 18h120l20 20v104H40z" />
      <L d="M160 18v20h20" delay={0.2} />
      <L d="M58 46h60M58 60h84" delay={0.3} />
      <L d="M58 86h28" delay={0.4} />
      <L d="M58 100h96" delay={0.5} />
      <L d="M54 110l108-20" accent w={2} delay={1} />
      <Fill d="M96 116h72a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H96a6 6 0 0 1-6-6v-8a6 6 0 0 1 6-6z" delay={1.2} />
      <L d="M100 126h56" delay={1.3} />
      <L d="M196 70c18 6 26 20 22 38" dash />
      <L d="M214 102l4 7 6-5" delay={1.4} />
    </Fig>
  )
}

/** How it works: invoice name, the check, the account. */
export function FigCheck(p: P) {
  return (
    <Fig {...p}>
      <L d="M14 40h64v80H14z" />
      <L d="M24 56h40M24 68h30" delay={0.2} />
      <L d="M84 80h26" dash />
      <L d="M138 80m-24 0a24 24 0 1 0 48 0a24 24 0 1 0-48 0" delay={0.4} />
      <L d="M155 97l14 14" delay={0.6} w={2.5} />
      <L d="M128 80l7 7 13-14" accent w={2} delay={1} />
      <L d="M172 80h20" dash />
      <L d="M196 50h34v60h-34z" delay={0.8} />
      <Fill d="M203 60h20v10h-20z" delay={1.2} />
      <L d="M203 82h20M203 92h14" delay={1} />
    </Fig>
  )
}

/** An empty in-tray: nothing checked yet. */
export function FigTray(p: P) {
  return (
    <Fig {...p} w={200} h={140}>
      <L d="M30 82l20-50h100l20 50" />
      <L d="M30 82v32h140V82h-40l-8 14H78l-8-14z" delay={0.3} />
      <L d="M70 20h60v46H70z" dash />
      <L d="M82 34h36M82 46h24" delay={0.6} />
      <Fill d="M136 14a10 10 0 1 1 0 20a10 10 0 0 1 0-20z" delay={1} />
      <L d="M132 24l3 3 6-6" delay={1.1} />
    </Fig>
  )
}

/** For judges: a lens over a chain of blocks. */
export function FigLens(p: P) {
  return (
    <Fig {...p} w={220} h={140}>
      <L d="M16 70h26v26H16zM62 70h26v26H62zM108 70h26v26h-26zM154 70h26v26h-26z" />
      <L d="M42 83h20M88 83h20M134 83h20" delay={0.4} dash />
      <L d="M121 60m-34 0a34 34 0 1 0 68 0a34 34 0 1 0-68 0" delay={0.5} />
      <L d="M145 84l26 26" delay={0.8} w={3} />
      <L d="M112 83l6 6 12-12" accent w={2} delay={1.1} />
    </Fig>
  )
}

/** The PQ record: a seal made of two interlocked rings (two signature families). */
export function FigSeal(p: P) {
  return (
    <Fig {...p} w={180} h={140}>
      <L d="M70 70m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0" />
      <L d="M110 70m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0" accent delay={0.4} />
      <L d="M90 40v60M76 52l28 36M104 52L76 88" delay={0.8} dash />
      <L d="M80 120h20" delay={1} />
    </Fig>
  )
}

/** The four verdicts as glyphs, the same shapes the stamp uses. */
export function VerdictGlyph({ kind, size = 28 }: { kind: 'match' | 'close' | 'no' | 'unverified'; size?: number }) {
  const d = kind === 'match' ? 'M8 14.5l4 4 8-9' : kind === 'no' ? 'M9 9l10 10M19 9L9 19' : kind === 'close' ? 'M14 8.5v6.5M14 19v.1' : 'M11 11q0-3.5 3-3.5t3 3q0 2.2-3 3.3v2M14 20.5v.1'
  return (
    <svg viewBox="0 0 28 28" width={size} height={size} aria-hidden className={`pvg pvg--${kind}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="14" cy="14" r="12.5" strokeWidth="1.5" pathLength={1} />
      <path d={d} strokeWidth="2.2" pathLength={1} />
    </svg>
  )
}
