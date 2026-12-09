import { MotionConfig } from 'framer-motion'
import Lenis from 'lenis'
import { useEffect } from 'react'
import { Closer, Footer } from './Closer'
import { Hero } from './Hero'
import { LiveStrip } from './LiveStrip'
import { goTo } from './scroll'
import { Nav } from './Nav'
import { TrySection } from './TryCheck'
import { warmDemoRun } from '../demo/demoData'
import { setLenis } from './scroll'
import { useLandingData, type Snapshot } from './data'
import './landing.css'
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
  // Deep links such as /#try land on their section once the page has painted.
  useEffect(() => {
    const h = location.hash
    if (!h || h === '#top') return
    const t = window.setTimeout(() => { goTo(h) }, 120)
    return () => window.clearTimeout(t)
  }, [])
  return (
    <MotionConfig reducedMotion="user">
      <div className="po" data-testid="landing">
        <Nav />
        <main id="main">
          {/* About four screens: hero with the live check, live numbers, the four answers, the three controls,
              how it works, the doors deeper, the closing CTA. The problem, FAQ and head-to-head live on /how and /proof. */}
          <Hero data={data} />
          <LiveStrip />
          <TrySection />
          <Strip />
          <HowTeaser />
          <DeepLinks />
          <Closer />
        </main>
        <Footer snapshot={data.snapshot} />
      </div>
    </MotionConfig>
  )
}

export { LandingPage }

