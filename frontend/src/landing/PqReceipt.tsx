// Landing: the post-quantum signed receipt. A black thermal printer prints the newest real PQ payment record (read
// live from /api/pq/receipts; until that answers, the last record read for this build, labelled as recorded).
// The steps beside it say what happens to every payment: paid on Concordium, signed twice, sealed into a public
// history root, verified by anyone with one command.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { API_BASE, timedFetch } from '../lib/api'
import { utcStamp } from '../lib/utc'
import { CopyButton } from './bits'

type Rec = { at?: string; tx: string; seq: number; name: string | null; verdict: string }
const RECORDED: Rec = { at: '2026-12-09T13:06:27.041Z', tx: '54d0cfa5ae2aa218df76ae65b4c57774bf087fc062f3a9ee8868d6cf2ef6dad2', seq: 28514, name: 'PayOnce Labs', verdict: 'MATCH' }
const EXPLORER = 'https://ccdexplorer.io/testnet/transaction/'
export const PQ_VERIFY_CMD = 'npx payonce-pq-verify all'

const STEPS = [
  { n: '01', b: 'Paid once on Concordium', s: 'Only a verified match, exactly once.' },
  { n: '02', b: 'Signed twice, post-quantum', s: 'ML-DSA-65 (FIPS 204) and SLH-DSA (FIPS 205).' },
  { n: '03', b: 'Sealed in a history root', s: 'An append-only public root covers every record.' },
  { n: '04', b: 'Verified by anyone', s: 'In the browser, or with one npm command.' },
]

function useLatest(): { rec: Rec; live: boolean } {
  const [s, setS] = useState<{ rec: Rec; live: boolean }>({ rec: RECORDED, live: false })
  useEffect(() => {
    let on = true
    timedFetch(`${API_BASE}/api/pq/receipts`, { headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: Rec[] } | null) => { const f = d?.items?.[0]; if (on && f?.tx) setS({ rec: f, live: true }) })
      .catch(() => {})
    return () => { on = false }
  }, [])
  return s
}

/** dqnamo-style printer: a status screen (ready, signing, printing, sealed), paper that feeds out in steps, a torn edge. */
function Printer({ rec, live }: { rec: Rec; live: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const still = typeof window.matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) { setPhase(3); return }
    let started = false
    const timers: number[] = []
    const go = () => {
      if (started) return
      started = true
      timers.push(window.setTimeout(() => setPhase(1), 200), window.setTimeout(() => setPhase(2), 900), window.setTimeout(() => setPhase(3), 2600))
    }
    const check = () => { const r = el.getBoundingClientRect(); if (r.top < innerHeight * 0.85 && r.bottom > 0) go() }
    const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) go() }, { threshold: 0.35 }) : null
    io?.observe(el)
    check()
    addEventListener('scroll', check, { passive: true })
    timers.push(window.setTimeout(go, 9000))
    return () => { io?.disconnect(); removeEventListener('scroll', check); timers.forEach(clearTimeout) }
  }, [])
  const status = ['Ready', 'Signing · ML-DSA-65 + SLH-DSA', 'Printing receipt', 'Sealed · verifiable by anyone'][phase]
  const verdict = rec.verdict === 'MATCH' ? 'Match · paid once' : rec.verdict.replace('_', ' ').toLowerCase()
  return (
    <div ref={ref} className={`pqr-printer is-p${phase}`} data-testid="pq-printer" data-phase={phase}>
      <div className="pqr-body">
        <div className="pqr-screen" aria-live="polite"><i /> {status}</div>
        <div className="pqr-slot" aria-hidden><span /></div>
      </div>
      <div className="pqr-clip">
        <div className="pqr-paper">
          <p className="pqr-title">PayOnce · payment receipt</p>
          <dl>
            <div><dt>Payee</dt><dd>{rec.name ?? 'Verified payee'}</dd></div>
            <div className="is-ok"><dt>Verdict</dt><dd>{verdict}</dd></div>
            <div><dt>Ledger seq</dt><dd>{rec.seq}</dd></div>
            <div><dt>Payment tx</dt><dd><a href={EXPLORER + rec.tx} target="_blank" rel="noreferrer">{rec.tx.slice(0, 8)}…{rec.tx.slice(-4)}</a></dd></div>
            <div className="is-sig"><dt>ML-DSA-65</dt><dd>signed ✓</dd></div>
            <div className="is-sig"><dt>SLH-DSA</dt><dd>signed ✓</dd></div>
            <div><dt>{live ? 'Read live' : 'Recorded'}</dt><dd>{utcStamp(rec.at)}</dd></div>
          </dl>
          <div className="pqr-stamp" aria-hidden>PQ SIGNED</div>
          <div className="pqr-cut" aria-hidden />
        </div>
      </div>
    </div>
  )
}

function LatticeFigure() {
  // Two signature families drawn as the shapes they are built on: a lattice (ML-DSA) and a hash tree (SLH-DSA).
  const dots = []
  for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) dots.push(<circle key={`${x}-${y}`} cx={20 + x * 24} cy={20 + y * 24} r={(x + y) % 3 === 0 ? 3.2 : 2} />)
  return (
    <svg className="pqr-fig" viewBox="0 0 400 180" aria-hidden>
      <g className="pqr-fig__lattice" fill="#ff8a3d">{dots}</g>
      <g fill="none" stroke="#ff8a3d" strokeWidth="1.6" strokeLinecap="round">
        <path className="rv-draw" pathLength={1} d="M20 20 L68 44 L116 20 L140 68 M44 92 L92 116 L140 92" />
      </g>
      <g fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round">
        <path className="rv-draw" pathLength={1} d="M300 22 V54 M300 54 L256 92 M300 54 L344 92 M256 92 L234 130 M256 92 L278 130 M344 92 L322 130 M344 92 L366 130" />
      </g>
      <g fill="#fff">{[[300, 22], [256, 92], [344, 92], [234, 130], [278, 130], [322, 130], [366, 130]].map(([x, y]) => <rect key={`${x}-${y}`} x={x - 5} y={y - 5} width="10" height="10" rx="2" />)}</g>
      <text x="80" y="170" textAnchor="middle" className="pqr-fig__t">ML-DSA-65 · lattice</text>
      <text x="300" y="170" textAnchor="middle" className="pqr-fig__t">SLH-DSA · hash tree</text>
    </svg>
  )
}

export function PqReceipt() {
  const { rec, live } = useLatest()
  return (
    <section className="pqr po-section" id="quantum" aria-labelledby="pqr-h" data-testid="pq-receipt">
      <div className="po-wrap pqr-grid">
        <div className="pqr-copy">
          <p className="lx-kicker lx-kicker--dark">Post-quantum signed receipt</p>
          <h2 id="pqr-h" className="lx-h2 lx-h2--dark">Every payment prints a receipt <em>signed twice, post-quantum.</em></h2>
          <p className="lx-lead lx-lead--dark">Each payment record is signed with ML-DSA-65 and SLH-DSA, pinned to its Concordium blocks and sealed into a public history root. Anyone can check who was paid, and why.</p>
          <ol className="pqr-steps">
            {STEPS.map((s) => <li key={s.n}><span>{s.n}</span><b>{s.b}</b><small>{s.s}</small></li>)}
          </ol>
          <div className="pqr-cmd"><code>$ {PQ_VERIFY_CMD}</code><CopyButton text={PQ_VERIFY_CMD} /></div>
          <div className="lx-ctas">
            <Link to={`/app/proof/quantum?tx=${rec.tx}`} className="po-btn hx-btn hx-btn--shine hx-btn--orange" data-testid="pq-verify-cta"><span className="hx-glare" aria-hidden />Verify this receipt <ArrowRight size={16} aria-hidden /></Link>
            <Link to="/app/proof/history" className="po-btn hx-btn hx-btn--ghost-dark">See the history root</Link>
          </div>
        </div>
        <div className="pqr-stage">
          <LatticeFigure />
          <Printer rec={rec} live={live} />
        </div>
      </div>
    </section>
  )
}
