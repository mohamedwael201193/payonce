import { MotionConfig } from 'framer-motion'
import Lenis from 'lenis'
import { useEffect } from 'react'
import { Closer, Faq, Footer } from './Closer'
import { Hero, HERO_WHY, IC3_2025_URL } from './Hero'
import { Nav } from './Nav'
import { Problem } from './Problem'
import { TrySection } from './TryCheck'
import { warmDemoRun } from '../demo/demoData'
import { setLenis } from './scroll'
import { useLandingData, type Snapshot } from './data'
import './landing.css'
import { HeadToHead } from './HeadToHead'
import { DeepLinks, HowTeaser } from './LandingTeasers'
import { Strip } from './Strip'

/** Smooth scroll, landing only. Off under reduced motion and with ?nolenis. */
function useLenis() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.includes('nolenis')) return
    const lenis = new Lenis({ lerp: 0.1 })
    setLenis(lenis)
    let raf = 0
    const tick = (t: number) => {
      lenis.raf(t)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      lenis.destroy()
      setLenis(null)
    }
  }, [])
}

export default function LandingPage({ snapshot }: { snapshot?: Snapshot }) {
  const data = useLandingData(snapshot)
  useLenis()
  useEffect(() => { warmDemoRun() }, [])
  return (
    <MotionConfig reducedMotion="user">
      <div className="po" data-testid="landing">
        <Nav />
        <main id="main">
          {/* The story, in order: the problem, how it works, the four answers (try one), live proof, Q-day, judges. */}
          <Hero data={data} />
          <StatBand />
          <Problem />
          <TrySection />
          <Strip />
          <HowTeaser />
          <HeadToHead compact />
          <DeepLinks />
          <Faq snapshot={data.snapshot} />
          <Closer />
        </main>
        <Footer snapshot={data.snapshot} />
      </div>
    </MotionConfig>
  )
}

export { LandingPage }

// The public number behind the hook, moved below the hero so the hero stays to a headline, one line and the CTAs.
function StatBand() {
  return (
    <section className="po-statband" aria-label="Why it matters" data-testid="stat-band">
      <div className="po-wrap po-statband__in">
        <p className="po-statband__why">{HERO_WHY}</p>
        <p className="po-statband__stat" data-testid="hero-stat"><b>$3.05B</b> lost to business email compromise in 2025, from 24,768 complaints. <a href={IC3_2025_URL} target="_blank" rel="noreferrer">FBI IC3 2025 Internet Crime Report</a></p>
      </div>
    </section>
  )
}
