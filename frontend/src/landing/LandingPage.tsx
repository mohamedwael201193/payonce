import { MotionConfig } from 'framer-motion'
import Lenis from 'lenis'
import { useEffect } from 'react'
import { Closer, Faq, Footer } from './Closer'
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
import { Problem } from './Problem'
import { HeadToHead } from './HeadToHead'
import { PqReceipt } from './PqReceipt'
import { FlowBand } from './FlowBand'
import { Reveal } from './Reveal'
import './landing-x.css'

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
      <div className="po lx" data-testid="landing">
        <Nav />
        <main id="main">
          {/* The story in order: the hero with the live check, live numbers, the problem, the four answers, the three
              controls, the post-quantum signed receipt, how it works, the whole flow, head-to-head, questions, deeper
              pages, the closing CTA. Each block reveals as it comes into view. */}
          <Hero data={data} />
          <Reveal className="lx-band lx-band--live"><LiveStrip /></Reveal>
          <Reveal className="lx-band lx-band--white"><Problem /></Reveal>
          <Reveal className="lx-band lx-band--warm"><TrySection /></Reveal>
          <Reveal className="lx-band lx-band--white"><Strip /></Reveal>
          <Reveal className="lx-band lx-band--ink"><PqReceipt /></Reveal>
          <Reveal className="lx-band lx-band--warm"><HowTeaser /></Reveal>
          <Reveal className="lx-band lx-band--orange"><FlowBand /></Reveal>
          <Reveal className="lx-band lx-band--white"><section className="po-section lx-h2h" aria-label="Head to head"><div className="po-wrap"><HeadToHead compact /></div></section></Reveal>
          <Reveal className="lx-band lx-band--warm"><Faq snapshot={data.snapshot} /></Reveal>
          <Reveal className="lx-band lx-band--white"><DeepLinks /></Reveal>
          <Closer />
        </main>
        <Footer snapshot={data.snapshot} />
      </div>
    </MotionConfig>
  )
}

export { LandingPage }

