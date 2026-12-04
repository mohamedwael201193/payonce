import { useEffect } from 'react'
import { VerdictChips } from '../design/VerdictChips'
import { Link } from 'react-router-dom'
import { Magnetic } from './bits'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import type { LandingData } from './data'
import { HeroDashboard } from './HeroDashboard'

export const HERO_H1 = 'Who receives its payments?\nVerified human behind the agent. Verified payee before it pays.'
export const HERO_HOOK = 'Every record of who was paid, and why, is post-quantum signed and anchored on Concordium, complementing Concordium’s PQC roadmap.'
// Hero (doctrine judge D1): line 1 = the payee check (h1), line 2 = the post-quantum signed record (hook). Keep both in sync with index.html #po-boot.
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

/** The atmosphere: the brand's red-orange sky, a soft light behind the headline, faint verification rings
    centred on the product, and a grain. CSS and one inline SVG: painted on the first frame, no WebGL, no scroll work. */
function Atmosphere() {
  return (
    <div className="po-hero__atmo" aria-hidden>
      <div className="po-hero__glow" />
      <svg className="po-hero__rings" viewBox="0 0 1200 1200" preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="currentColor">
          <circle cx="600" cy="600" r="250" strokeOpacity="0.16" />
          <circle cx="600" cy="600" r="370" strokeOpacity="0.12" />
          <circle cx="600" cy="600" r="490" strokeOpacity="0.09" />
          <circle cx="600" cy="600" r="610" strokeOpacity="0.06" />
          <circle className="po-hero__orbit" cx="600" cy="600" r="370" strokeOpacity="0.38" strokeDasharray="2 14" strokeLinecap="round" strokeWidth="2" />
        </g>
      </svg>
      <div className="po-hero__grain" />
    </div>
  )
}

/** The hero: one idea, two actions, and the product itself in a frame that sinks into the page. Painted complete on
    the first frame (no entrance from opacity 0, no scroll-linked motion), so nothing waits for a scroll. */
export function Hero(_props: { data: LandingData }) {
  // index.html painted this hero as plain HTML before any script (same geometry). Once React's hero has painted
  // underneath, drop the shell in one frame: a cross-fade would show both copies of the text at once.
  useEffect(() => {
    const boot = document.getElementById('po-boot')
    if (!boot) return
    const r = requestAnimationFrame(() => requestAnimationFrame(() => boot.remove()))
    return () => cancelAnimationFrame(r)
  }, [])
  return (
    <section className="po-hero" id="top" aria-labelledby="po-h1">
      <Atmosphere />
      <div className="po-hero__copy">
        <p className="po-hero__eyebrow"><i aria-hidden /> {HERO_EYEBROW}<span className="po-hero__eyebrow-net">{HERO_EYEBROW_NET}</span></p>
        <h1 className="po-h1" id="po-h1" aria-label={HERO_H1.replace(/\n/g, ' ')}>
          {HERO_H1.split('\n').map((l) => <span key={l} className="po-h1__line">{l}</span>)}
        </h1>
        <p className="po-hero__hook" data-testid="hero-hook">{HERO_HOOK}</p>
        <div className="po-cta-row">
          <Magnetic>
            <Link to="/try" className="po-btn po-btn--light">
              Try it now (no wallet)
              <Arrow />
            </Link>
          </Magnetic>
          <Link to="/app/pay" className="po-btn po-btn--ghost">
            Use with your wallet
          </Link>
        </div>
        <Link to="/app/proof/quantum" className="po-hero__pq" data-testid="hero-pq"><ShieldCheck size={16} aria-hidden /> Every verdict also signed post-quantum. Verify it yourself <ArrowRight size={14} aria-hidden /></Link>
        <VerdictChips dark />
      </div>
      <div className="po-hero__stage">
        <div className="po-hero__frame">
          <HeroDashboard />
        </div>
        <div className="po-hero__mist" aria-hidden />
      </div>
    </section>
  )
}
