// Original PayOnce illustrations: duotone line style (ink line + orange accent fill), hand-authored SVG.
// Lines draw themselves in with pathLength=1 and stroke-dashoffset; prefers-reduced-motion shows them drawn.
import type { ReactNode } from 'react'
import './illos.css'

type P = { size?: number; className?: string; title?: string }
const INK = 'var(--illo-ink, #0e1219)'
const ACC = 'var(--illo-accent, #E8410F)'
const SOFT = 'var(--illo-soft, #FFE3D6)'

function Svg({ size = 120, className = '', title, children, vb = '0 0 160 120' }: P & { children: ReactNode; vb?: string }) {
  return (
    <svg viewBox={vb} width={size} height={(size * 120) / 160} className={`illo ${className}`} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title} fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}
const draw = (i = 0) => ({ className: 'illo-draw', style: { animationDelay: `${i * 0.18}s` }, pathLength: 1 })

/** An invoice whose pay-to line is being checked by a shield. Hero / section accent. */
export function IlloInvoiceShield(p: P) {
  return (
    <Svg {...p} title={p.title}>
      <rect x="22" y="12" width="70" height="96" rx="8" fill={SOFT} stroke="none" />
      <path d="M30 10h62a6 6 0 0 1 6 6v88a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6V16a6 6 0 0 1 6-6z" {...draw(0)} />
      <path d="M38 30h44M38 42h32M38 54h40" {...draw(1)} />
      <path d="M38 76h20" stroke={ACC} {...draw(2)} />
      <path d="M66 70h18" stroke={ACC} {...draw(2)} />
      <path d="M118 34l22 8v20c0 16-9 28-22 34-13-6-22-18-22-34V42z" fill="#fff" {...draw(2)} />
      <path d="M108 64l7 7 14-15" stroke={ACC} strokeWidth="3" {...draw(4)} />
    </Svg>
  )
}

/** No receipts yet: a printer with a blank slip and a small sparkle. Empty state. */
export function IlloEmptyReceipts(p: P) {
  return (
    <Svg {...p} title={p.title}>
      <rect x="46" y="44" width="68" height="60" rx="4" fill="#fff" {...draw(2)} />
      <path d="M56 60h40M56 72h30M56 84h36" stroke={SOFT} strokeWidth="4" {...draw(3)} />
      <rect x="30" y="26" width="100" height="26" rx="10" fill={INK} stroke="none" />
      <path d="M40 42h80" stroke="#3a3d45" strokeWidth="4" {...draw(1)} />
      <circle cx="118" cy="36" r="3" fill={ACC} stroke="none" />
      <path d="M136 18l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill={ACC} stroke="none" className="illo-pop" />
    </Svg>
  )
}

/** Connect wallet. */
export function IlloWallet(p: P) {
  return (
    <Svg {...p} vb="0 0 64 64" title={p.title}>
      <rect x="8" y="16" width="48" height="36" rx="8" fill={SOFT} stroke="none" />
      <path d="M10 20a6 6 0 0 1 6-6h30v8" {...draw(0)} />
      <rect x="8" y="20" width="48" height="32" rx="7" {...draw(1)} />
      <path d="M40 32h16v10H40a5 5 0 0 1 0-10z" fill="#fff" {...draw(2)} />
      <circle cx="46" cy="37" r="2.2" fill={ACC} stroke="none" />
    </Svg>
  )
}

/** Check a payee: magnifier over a person card. */
export function IlloCheck(p: P) {
  return (
    <Svg {...p} vb="0 0 64 64" title={p.title}>
      <rect x="6" y="12" width="36" height="40" rx="6" fill={SOFT} stroke="none" />
      <rect x="8" y="12" width="34" height="40" rx="6" {...draw(0)} />
      <circle cx="25" cy="27" r="6" {...draw(1)} />
      <path d="M15 44c2-6 6-9 10-9s8 3 10 9" {...draw(2)} />
      <circle cx="42" cy="36" r="11" fill="#fff" {...draw(2)} />
      <path d="M50 44l8 8" stroke={ACC} strokeWidth="3.2" {...draw(3)} />
    </Svg>
  )
}

/** Preview before pay: an eye over a contract sheet. */
export function IlloPreview(p: P) {
  return (
    <Svg {...p} vb="0 0 64 64" title={p.title}>
      <path d="M16 6h24l10 10v42H16z" fill={SOFT} stroke="none" />
      <path d="M16 6h24l10 10v42H16z" {...draw(0)} />
      <path d="M40 6v10h10" {...draw(1)} />
      <path d="M22 40c4-7 9-10 14-10s10 3 14 10c-4 7-9 10-14 10s-10-3-14-10z" fill="#fff" {...draw(2)} />
      <circle cx="36" cy="40" r="4.5" stroke={ACC} strokeWidth="2.6" {...draw(3)} />
    </Svg>
  )
}

/** Pay once: a coin with a single tick. */
export function IlloPayOnce(p: P) {
  return (
    <Svg {...p} vb="0 0 64 64" title={p.title}>
      <circle cx="32" cy="32" r="22" fill={SOFT} stroke="none" />
      <circle cx="32" cy="32" r="22" {...draw(0)} />
      <circle cx="32" cy="32" r="16" stroke={SOFT} {...draw(1)} />
      <path d="M24 33l6 6 11-13" stroke={ACC} strokeWidth="3.4" {...draw(2)} />
    </Svg>
  )
}

/** Receipt: a torn slip with lines and a stamp. */
export function IlloReceipt(p: P) {
  return (
    <Svg {...p} vb="0 0 64 64" title={p.title}>
      <path d="M16 6h32v50l-5-4-5 4-6-4-6 4-5-4-5 4z" fill="#fff" {...draw(0)} />
      <path d="M23 18h18M23 26h14M23 34h18" {...draw(1)} />
      <rect x="30" y="38" width="16" height="10" rx="2" stroke={ACC} transform="rotate(-8 38 43)" {...draw(2)} />
    </Svg>
  )
}
