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
export const HERO_EYEBROW_NET = ' · Concordium testnet'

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
const PUFF = 'M0 150 C 0 112, 34 92, 66 102 C 78 62, 136 48, 168 78 C 196 34, 276 30, 306 74 C 340 50, 404 64, 414 106 C 456 104, 486 130, 480 162 C 476 188, 440 200, 410 196 L 60 198 C 24 200, 0 182, 0 150 Z'
function CloudPuffs({ id }: { id: string }) {
  const puff = (x: number, y: number, s: number, o = 1, flip = false) => (
    <use href="#cl-puff" transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} opacity={o} />
  )
  return (
    <svg viewBox="0 0 1440 520" preserveAspectRatio="xMidYMax slice" className="cl__svg">
      <defs>
        <path id="cl-puff" d={PUFF} />
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#fff8f3" /><stop offset="1" stopColor="#ffe9db" />
        </linearGradient>
        <filter id={`${id}-soft`} x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="5" /></filter>
        <filter id={`${id}-glow`} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="26" /></filter>
        <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0" /><stop offset="0.35" stopColor="#ffffff" stopOpacity="0.92" /><stop offset="1" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      {/* warm halo behind the puffs, so they lift off the orange sky */}
      <g filter={`url(#${id}-glow)`} fill="#ffd2b3" opacity="0.75">
        {puff(-120, 150, 1.5)}{puff(520, 120, 1.6)}{puff(1120, 150, 1.5)}
      </g>
      {/* back row: softer, slightly peach */}
      <g filter={`url(#${id}-soft)`} fill="#fff1e6" opacity="0.95">
        {puff(160, 120, 1.25)}{puff(860, 110, 1.3, 1, true)}{puff(1300, 140, 1.1)}
      </g>
      {/* front row: crisp white puffs */}
      <g filter={`url(#${id}-soft)`} fill={`url(#${id}-body)`}>
        {puff(-160, 210, 1.35)}{puff(330, 230, 1.2, 1, true)}{puff(760, 205, 1.4)}{puff(1180, 230, 1.25, 1, true)}
      </g>
      <rect x="0" y="330" width="1440" height="190" fill={`url(#${id}-floor)`} />
    </svg>
  )
}

/** Cloud bank in two drifting layers. The front layer overlaps the bottom of the dashboard frame, so it rises out of
    the clouds. Hand-drawn SVG puffs with a light blur, no WebGL, no image. */
function SkyBank({ layer }: { layer: 'back' | 'front' }) {
  return <div className={`cl cl--${layer}`} aria-hidden><CloudPuffs id={`cl-${layer}`} /></div>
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
