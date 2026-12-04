// Longer sections moved off the landing so it stays short. Each is a full page with the same nav and footer:
//   /how     the pinned "how your agent checks who it pays" story and its last run as an inbox
//   /proof   head-to-head, executed baselines, tamper check, every claim with a transaction, the PQ Bridge
//   /judges  the judge path, check-it-yourself, hire PayOnce
import { MotionConfig } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Footer } from './Closer'
import { Judges } from './Judges'
import { Nav } from './Nav'
import { Proof } from './Proof'
import { Story } from './Story'
import { Tamper } from './Tamper'
import { JudgePathSection } from './TryCheck'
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
  return (
    <MotionConfig reducedMotion="user">
      <div className="po po-deep" data-testid="deep-page">
        <Nav />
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
      <Story snapshot={data.snapshot} />
      <InboxSection />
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
      <JudgePathSection />
      <Judges snapshot={data.snapshot} />
      <div className="po-app" style={{ minHeight: 0, background: 'none', maxWidth: 1120, margin: '0 auto', padding: '0 clamp(16px, 4vw, 40px) 48px' }}><HirePayOnce /></div>
    </Frame>
  )
}

