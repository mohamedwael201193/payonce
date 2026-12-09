import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Magnetic } from './bits'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import { VerdictChips } from '../design/VerdictChips'
import type { LandingData } from './data'
import { TryCheck } from './TryCheck'

export const HERO_H1 = 'Invoices can name anyone.\nPayOnce checks who’s behind the account.'
export const HERO_PQ = 'Post-quantum signed receipt.'
export const HERO_HOOK = 'Paid exactly once, only to a verified match. PayOnce is Verification of Payee for AI agents on Concordium: every payment leaves a receipt signed with ML-DSA-65 and SLH-DSA (NIST FIPS 204/205) that anyone can verify.'
// Hero: h1 = the payee check, the accent line = the post-quantum signed receipt, then the sub line. Keep all three in
// sync with index.html #po-boot (the first-paint copy of this hero).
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

/** The atmosphere: the brand's red-orange sky, a soft light, verification rings with two slow orbits, a grain and a
    pointer spotlight (fine pointers only). CSS and inline SVG: painted on the first frame, no WebGL, no scroll work. */
function Atmosphere() {
  return (
    <div className="po-hero__atmo" aria-hidden>
      <div className="po-hero__glow" />
      <svg className="po-hero__rings hx-rings" viewBox="0 0 1200 1200" preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="currentColor">
          <circle cx="600" cy="600" r="250" strokeOpacity="0.18" />
          <circle cx="600" cy="600" r="370" strokeOpacity="0.14" />
          <circle cx="600" cy="600" r="490" strokeOpacity="0.1" />
          <circle cx="600" cy="600" r="610" strokeOpacity="0.07" />
          <circle className="po-hero__orbit" cx="600" cy="600" r="370" strokeOpacity="0.5" strokeDasharray="2 14" strokeLinecap="round" strokeWidth="2" />
          <circle className="hx-orbit2" cx="600" cy="600" r="490" strokeOpacity="0.4" strokeDasharray="1 22" strokeLinecap="round" strokeWidth="3" />
        </g>
        <g className="hx-node"><circle cx="600" cy="230" r="7" fill="#fff" /></g>
      </svg>
      <div className="po-hero__grain" />
      <div className="hx-spot" />
    </div>
  )
}

/** A seal that draws itself: an outer dashed ring, a lattice ring and the check. */
function Seal() {
  return (
    <svg className="hx-seal" viewBox="0 0 40 40" width="34" height="34" aria-hidden>
      <circle className="hx-seal__ring" cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 3" />
      <circle className="hx-draw" pathLength={1} cx="20" cy="20" r="12.5" fill="none" stroke="#ff8a3d" strokeWidth="2.4" />
      <path className="hx-draw hx-draw--late" pathLength={1} d="M14 20.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** The hero: one idea, the post-quantum receipt as its accent, two doors, and the real product (a live payee check)
    in a clean frame on the first screen. Painted complete on the first frame: every animation here moves or draws
    content that is already visible, nothing enters from transparent, nothing is scroll-linked. */
export function Hero(_props: { data: LandingData }) {
  const ref = useRef<HTMLElement>(null)
  // index.html painted this hero as plain HTML before any script (same geometry). Once React's hero has painted
  // underneath, drop the shell in one frame: a cross-fade would show both copies of the text at once.
  useEffect(() => {
    const boot = document.getElementById('po-boot')
    if (!boot) return
    const r = requestAnimationFrame(() => requestAnimationFrame(() => boot.remove()))
    return () => cancelAnimationFrame(r)
  }, [])
  // Pointer spotlight over the sky: fine pointers only, rests under reduced motion. One rAF per frame at most.
  useEffect(() => {
    const el = ref.current
    if (!el || typeof window.matchMedia !== 'function') return
    if (!matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    const move = (e: PointerEvent) => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const b = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${((e.clientX - b.left) / b.width) * 100}%`)
        el.style.setProperty('--my', `${((e.clientY - b.top) / b.height) * 100}%`)
      })
    }
    el.addEventListener('pointermove', move, { passive: true })
    return () => { el.removeEventListener('pointermove', move); cancelAnimationFrame(raf) }
  }, [])
  const [l1, l2] = HERO_H1.split('\n')
  return (
    <section ref={ref} className="po-hero hx" id="top" aria-labelledby="po-h1">
      <Atmosphere />
      <div className="hx-in">
        <div className="hx-head">
          <p className="po-hero__eyebrow hx-eyebrow"><i aria-hidden /> {HERO_EYEBROW}<span className="po-hero__eyebrow-net">{HERO_EYEBROW_NET}</span></p>
          <h1 className="hx-h1" id="po-h1" aria-label={HERO_H1.replace(/\n/g, ' ')}>
            <span className="po-h1__line">{l1}</span>
            <span className="po-h1__line hx-h1__l2">
              <span className="hx-h1__mark">{l2}
                <svg className="hx-under" viewBox="0 0 600 24" preserveAspectRatio="none" aria-hidden>
                  <path className="hx-draw hx-draw--under" pathLength={1} d="M4 16 C 120 6, 260 22, 380 12 S 540 8, 596 14" fill="none" stroke="#0e1219" strokeWidth="6" strokeLinecap="round" />
                </svg>
              </span>
            </span>
          </h1>
        </div>
        <div className="hx-copy">
          <p className="hx-pq" data-testid="hero-pq-line">
            <Seal />
            <span className="hx-shine">{HERO_PQ}</span>
            <span className="hx-algos" aria-hidden><b>ML-DSA-65</b><b>SLH-DSA</b></span>
          </p>
          <p className="hx-sub" data-testid="hero-hook">{HERO_HOOK}</p>
          <div className="hx-doors">
            <Magnetic>
              <Link to="/try" className="po-btn hx-btn hx-btn--shine" data-testid="door-try">
                <span className="hx-glare" aria-hidden />
                Try without wallet
                <Arrow />
              </Link>
            </Magnetic>
            <Link to="/app/pay" className="po-btn hx-btn hx-btn--white" data-testid="door-wallet">
              Connect wallet
            </Link>
          </div>
          <Link to="/app/proof/quantum" className="hx-verify" data-testid="hero-pq"><ShieldCheck size={18} aria-hidden /> Verify a post-quantum signed receipt yourself <ArrowRight size={16} aria-hidden /></Link>
          <div className="hx-chips"><VerdictChips dark /></div>
        </div>
        <div className="hx-stage">
          <div className="hx-frame">
            <div className="hx-frame__bar" aria-hidden>
              <span className="hx-frame__dots"><i /><i /><i /></span>
              <span className="hx-frame__title">payonce · check a payee</span>
              <span className="hx-frame__live"><i /> Live · testnet</span>
            </div>
            <TryCheck variant="hero" />
          </div>
        </div>
      </div>
      <svg className="hx-lip" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden>
        <path d="M0 80V36C240 6 480 0 720 18s480 46 720 10v52z" fill="#fffaf5" />
      </svg>
    </section>
  )
}
