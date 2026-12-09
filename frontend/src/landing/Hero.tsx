import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Magnetic } from './bits'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import type { LandingData } from './data'
import { TryCheck } from './TryCheck'

export const HERO_H1 = 'Invoices can name anyone.\nPayOnce checks who’s behind the account.'
export const HERO_HOOK = 'Only a verified match is paid, exactly once, and every payment leaves a post-quantum signed record anyone can verify.'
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

/** The atmosphere: a light paper ground with a faint grid and one soft brand glow. CSS only, painted on the first frame. */
function Atmosphere() {
  return (
    <div className="po-hero__atmo" aria-hidden>
      <div className="fd-hero__grid" />
      <div className="fd-hero__glow" />
    </div>
  )
}

/** The hero: one idea, the two doors, and a live payee check in the first screen. Painted complete on the first
    frame (no entrance from opacity 0, no scroll-linked motion), so nothing waits for a scroll. */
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
    <section className="po-hero fd-hero" id="top" aria-labelledby="po-h1">
      <Atmosphere />
      <div className="fd-hero__in">
        <div className="fd-hero__head">
          <p className="fd-hero__eyebrow"><i aria-hidden /> {HERO_EYEBROW}<span className="po-hero__eyebrow-net">{HERO_EYEBROW_NET}</span></p>
          <h1 className="fd-h1" id="po-h1" aria-label={HERO_H1.replace(/\n/g, ' ')}>
            {HERO_H1.split('\n').map((l) => <span key={l} className="po-h1__line">{l}</span>)}
          </h1>
        </div>
        <div className="fd-hero__copy">
          <p className="fd-hero__sub" data-testid="hero-hook">{HERO_HOOK}</p>
          <div className="fd-doors">
            <Magnetic>
              <Link to="/try" className="po-btn po-btn--solid fd-door" data-testid="door-try">
                Try without wallet
                <Arrow />
              </Link>
            </Magnetic>
            <Link to="/app/pay" className="po-btn po-btn--outline fd-door" data-testid="door-wallet">
              Connect wallet
            </Link>
          </div>
          <Link to="/app/proof/quantum" className="fd-hero__pq" data-testid="hero-pq"><ShieldCheck size={16} aria-hidden /> Verify a post-quantum signed record yourself <ArrowRight size={14} aria-hidden /></Link>
        </div>
        <div className="fd-hero__check">
          <TryCheck variant="hero" />
        </div>
      </div>
    </section>
  )
}
