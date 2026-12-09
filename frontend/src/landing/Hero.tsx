import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Magnetic } from './bits'
import type { LandingData } from './data'
import { HeroDash } from './HeroDash'

export const HERO_H1 = 'Invoices can name anyone.\nPayOnce checks who’s behind the account.'
export const HERO_PQ = 'Post-quantum signed receipt.'
export const HERO_HOOK = 'Paid exactly once, only to a verified match: Verification of Payee for AI agents on Concordium.'
// Hero: h1 = the payee check, the accent stamp = the post-quantum signed receipt, then the short sub line. Keep all
// three in sync with index.html #po-boot (the first-paint copy of this hero).
export const HERO_LEAD = 'Before an AI agent pays an invoice, PayOnce checks that the receiving account belongs to the name on it. Only a match is paid, and only once.'
export const IC3_2025_URL = 'https://www.ic3.gov/annualreport/reports/2025_IC3Report.pdf'
export const HERO_WHY = 'Why it matters: invoice fraud keeps the name and swaps the account. Agents that pay invoices need the same check banks run.'
export const HERO_EYEBROW = 'Verification of Payee for AI agents'
export const HERO_EYEBROW_NET = ' · Concordium, both networks'

function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="po-btn__arrow">
      <path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** A seal that draws itself: an outer dashed ring, a lattice ring and the check. */
function Seal() {
  return (
    <svg className="hx-seal" viewBox="0 0 40 40" width="30" height="30" aria-hidden>
      <circle className="hx-seal__ring" cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 3" />
      <circle className="hx-draw" pathLength={1} cx="20" cy="20" r="12.5" fill="none" stroke="#ff8a3d" strokeWidth="2.4" />
      <path className="hx-draw hx-draw--late" pathLength={1} d="M14 20.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Soft cloud bank: layered blurred shapes in two drifting layers (back and front). The front layer overlaps the
    bottom of the dashboard frame, so it rises out of the clouds. SVG + CSS blur only, no WebGL. */
type Bump = [number, number, number]
/** One cumulus: a row of round bumps along a dome curve over a flat base. Drawn as ONE filled path (the bumps never
    overlap each other's edges), so a blur softens the outline without leaving inner seams. */
function cumulusPath(seed: number, w: number, h: number): string {
  let r = seed
  const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280 }
  const base = 330
  const n = 7
  const bumps: Bump[] = []
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    const dome = Math.sin(Math.PI * t) ** 0.7
    const rad = (w / n) * (0.62 + 0.22 * rnd()) * (0.55 + 0.6 * dome)
    const cx = w * t
    const cy = base - dome * h * (0.78 + 0.22 * rnd()) + rad * 0.35
    bumps.push([cx, cy, rad])
  }
  // outline: walk left→right over the top of each bump, keeping only the upper envelope by drawing arcs between
  // intersection points of neighbouring circles.
  const pts: string[] = [`M 0 ${base}`]
  const top = (cx: number, cy: number, rad: number, x: number) => cy - Math.sqrt(Math.max(0, rad * rad - (x - cx) * (x - cx)))
  const step = w / 160
  for (let x = 0; x <= w + 0.01; x += step) {
    let y = base
    for (const [cx, cy, rad] of bumps) if (Math.abs(x - cx) < rad) y = Math.min(y, top(cx, cy, rad, x))
    pts.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`)
  }
  pts.push(`L ${w} ${base} Z`)
  return pts.join(' ')
}
const C_BACK_L = cumulusPath(5, 760, 230)
const C_BACK_R = cumulusPath(23, 820, 250)
const C_BACK_M = cumulusPath(41, 600, 170)
const C_FRONT_L = cumulusPath(11, 700, 150)
const C_FRONT_R = cumulusPath(67, 760, 170)
const C_FRONT_M = cumulusPath(83, 640, 110)

function CloudPuffs({ id, layer }: { id: string; layer: 'back' | 'front' }) {
  return (
    <svg viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice" className="cl__svg">
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.62" stopColor="#ffffff" />
          <stop offset="1" stopColor="#ffe6d6" />
        </linearGradient>
        <linearGradient id={`${id}-shade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd8bf" stopOpacity="0" />
          <stop offset="1" stopColor="#ffc39f" stopOpacity="0.85" />
        </linearGradient>
        <filter id={`${id}-soft`} x="-6%" y="-20%" width="112%" height="140%"><feGaussianBlur stdDeviation="2.4" /></filter>
        <filter id={`${id}-haze`} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="26" /></filter>
        <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.6" stopColor="#ffffff" stopOpacity="0.94" />
          <stop offset="1" stopColor="#ffffff" />
        </linearGradient>
        <clipPath id={`${id}-clip-${layer}`}>
          {layer === 'back' ? (
            <>
              <path d={C_BACK_L} transform="translate(-190 -20)" />
              <path d={C_BACK_M} transform="translate(420 -60)" />
              <path d={C_BACK_R} transform="translate(860 -10)" />
            </>
          ) : (
            <>
              <path d={C_FRONT_L} transform="translate(-240 60)" />
              <path d={C_FRONT_M} transform="translate(400 110)" />
              <path d={C_FRONT_R} transform="translate(980 70)" />
            </>
          )}
        </clipPath>
      </defs>
      {/* warm glow under the cloud bank so it lifts off the orange sky */}
      <g filter={`url(#${id}-haze)`} fill="#ffbf99" opacity="0.55">
        <ellipse cx="360" cy="330" rx="520" ry="90" /><ellipse cx="1100" cy="320" rx="520" ry="90" />
      </g>
      <g filter={`url(#${id}-soft)`}>
        <g clipPath={`url(#${id}-clip-${layer})`}>
          <rect x="-50" y="-50" width="1540" height="520" fill={`url(#${id}-body)`} />
          {/* soft shading low in the cloud, warm peach, never grey */}
          <rect x="-50" y="150" width="1540" height="320" fill={`url(#${id}-shade)`} />
        </g>
      </g>
      {layer === 'front' && <rect x="0" y="300" width="1440" height="120" fill={`url(#${id}-floor)`} />}
    </svg>
  )
}

/** Cloud bank in two drifting layers. The front layer overlaps the bottom of the dashboard frame, so it rises out of
    the clouds. Hand-drawn SVG puffs with a light blur, no WebGL, no image. */
function SkyBank({ layer }: { layer: 'back' | 'front' }) {
  return <div className={`cl cl--${layer}`} aria-hidden><CloudPuffs id={`cl-${layer}`} layer={layer} /></div>
}

/** The hero: centred copy on an orange sky, and our live dashboard in a white frame rising out of soft clouds.
    Painted complete on the first frame; the entrance moves content that is already visible. */
export function Hero(_props: { data: LandingData }) {
  useEffect(() => {
    const boot = document.getElementById('po-boot')
    if (!boot) return
    const r = requestAnimationFrame(() => requestAnimationFrame(() => boot.remove()))
    return () => cancelAnimationFrame(r)
  }, [])
  const [l1, l2] = HERO_H1.split('\n')
  return (
    <section className="po-hero hx hx--c" id="top" aria-labelledby="po-h1">
      <div className="po-hero__atmo" aria-hidden>
        <div className="hx-sun" />
        <svg className="hx-rings-c" viewBox="0 0 1200 1200" aria-hidden>
          <g fill="none" stroke="#fff">
            <circle cx="600" cy="600" r="300" strokeOpacity="0.12" />
            <circle cx="600" cy="600" r="430" strokeOpacity="0.1" />
            <circle cx="600" cy="600" r="560" strokeOpacity="0.07" />
            <circle className="po-hero__orbit" cx="600" cy="600" r="430" strokeOpacity="0.45" strokeDasharray="2 16" strokeWidth="2" strokeLinecap="round" />
          </g>
        </svg>
        <div className="po-hero__grain" />
      </div>
      <div className="hxc">
        <p className="po-hero__eyebrow hx-eyebrow"><i aria-hidden /> {HERO_EYEBROW}<span className="po-hero__eyebrow-net">{HERO_EYEBROW_NET}</span></p>
        <h1 className="hxc-h1" id="po-h1" aria-label={HERO_H1.replace(/\n/g, ' ')}>
          <span className="po-h1__line">{l1}</span>
          <span className="po-h1__line">{l2}</span>
        </h1>
        <p className="hx-pq hxc-pq" data-testid="hero-pq-line">
          <Seal />
          <span className="hx-shine">{HERO_PQ}</span>
          <span className="hx-algos" aria-hidden><b>ML-DSA-65</b><b>SLH-DSA</b></span>
        </p>
        <p className="hxc-sub" data-testid="hero-hook">{HERO_HOOK}</p>
        <div className="hxc-doors">
          <Magnetic>
            <Link to="/try" className="po-btn hx-btn hxc-btn--tint" data-testid="door-try">
              <span className="hx-glare" aria-hidden />
              Try without wallet
            </Link>
          </Magnetic>
          <Link to="/app/pay" className="po-btn hx-btn hx-btn--white" data-testid="door-wallet">
            Connect wallet
            <Arrow />
          </Link>
        </div>
      </div>
      <SkyBank layer="back" />
      <div className="hxc-stage">
        <div className="hxc-tilt">
          <HeroDash />
        </div>
      </div>
      <SkyBank layer="front" />
    </section>
  )
}
