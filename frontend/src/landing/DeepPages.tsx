// Longer sections moved off the landing so it stays short. Each is a full page with the same nav and footer:
//   /how     the pinned "how your agent checks who it pays" story and its last run as an inbox
//   /proof   head-to-head, executed baselines, tamper check, every claim with a transaction, the PQ Bridge
//   /judges  the judge path, check-it-yourself, hire PayOnce
import { MotionConfig } from 'framer-motion'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Faq, Footer } from './Closer'
import { Problem, StatBand } from './Problem'
import { HeroDashboard } from './HeroDashboard'
import { LiveStrip } from './LiveStrip'
import { JudgePath } from './TryCheck'
import { FailureCase } from './FailureCase'
import { Judges } from './Judges'
import { Nav } from './Nav'
import { Proof } from './Proof'
import { Story } from './Story'
import { Tamper } from './Tamper'
import { InboxSection } from './InboxSection'
import { useLandingData, SNAPSHOT } from './data'
import { Baselines } from './Baselines'
import { HeadToHead } from './HeadToHead'
import { HirePayOnce } from '../shell/Hire'
import { Quantum } from './Quantum'
import { useDocumentTitle } from '../app/hooks'
import './landing.css'

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  useDocumentTitle(`${title} · PayOnce`)
  // Deep links such as /how#faq or /proof#quantum land on their section once it has painted.
  useEffect(() => {
    const h = location.hash
    if (!h) return
    const t = window.setTimeout(() => document.querySelector(h)?.scrollIntoView({ block: 'start' }), 150)
    return () => window.clearTimeout(t)
  }, [])
  return (
    <MotionConfig reducedMotion="user">
      <div className="po po-deep" data-testid="deep-page">
        <Nav solid />
        <main id="main" className="po-deep__main">{children}</main>
        <Footer snapshot={SNAPSHOT} />
      </div>
    </MotionConfig>
  )
}

export function HowPage() {
  const data = useLandingData()
  return (
    <Frame title="How it works">
      <Problem />
      <StatBand />
      <Story snapshot={data.snapshot} />
      <section className="po-section fd-dash" aria-labelledby="fd-dash-h">
        <div className="po-wrap">
          <h2 className="po-h2" id="fd-dash-h">The dashboard, on live testnet data</h2>
          <p className="po-sec-lead">Latest checks from the test-network API and the buyer agent’s latest run. Every row links to its transaction.</p>
          <div className="fd-dash__frame"><HeroDashboard /></div>
        </div>
      </section>
      <InboxSection />
      <Faq snapshot={data.snapshot} />
      <p className="po-deep__next"><Link to="/try" className="po-btn po-btn--solid">Try it now (no wallet) <ArrowRight size={16} aria-hidden /></Link></p>
    </Frame>
  )
}

export function ProofLandingPage() {
  const data = useLandingData()
  return (
    <Frame title="Proof">
      <HeadToHead />
      <Baselines />
      <Tamper snapshot={data.snapshot} />
      <Proof snapshot={data.snapshot} />
      <Quantum />
    </Frame>
  )
}

export function JudgesLandingPage() {
  const data = useLandingData()
  return (
    <Frame title="For judges">
      <section className="fd-jhead" aria-labelledby="fd-j-h">
        <div className="po-wrap fd-jhead__in">
          <div>
            <p className="po-kicker">For judges · no wallet needed</p>
            <h1 className="fd-jhead__h" id="fd-j-h">Check PayOnce in three steps.</h1>
            <p className="fd-jhead__sub">Every number below is read live from the API, with the time it was read (UTC).</p>
          </div>
          <div className="fd-jhead__cta">
            <a href="#sixty" className="po-btn po-btn--solid" data-testid="run-everything">Run the 60-second check <ArrowRight size={16} aria-hidden /></a>
            <small>No wallet. One real testnet payment, about 60 seconds.</small>
          </div>
        </div>
      </section>
      <FailureCase />
      <LiveStrip judges />
      <section className="po-section fd-jpath" aria-label="Three steps">
        <div className="po-wrap">
          <JudgePath />
        </div>
      </section>
      <Judges snapshot={data.snapshot} />
      <div className="po-app" style={{ minHeight: 0, background: 'none', maxWidth: 1120, margin: '0 auto', padding: '0 clamp(16px, 4vw, 40px) 48px' }}><HirePayOnce /></div>
    </Frame>
  )
}
