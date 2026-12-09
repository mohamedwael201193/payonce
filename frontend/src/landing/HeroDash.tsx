// The hero's dashboard: our /app dashboard, drawn in HTML/CSS and fed by the public API at page load.
//   ledger checks   GET /api/vop/ledger/head + /api/vop/ledger?from=…  (recent payee checks with their verdicts)
//   attacks         GET /api/proof/attacks                              (gauge: attacks refused)
//   PQ receipt      GET /api/pq/receipts                                (newest post-quantum signed record)
//   agent run       GET /api/agent/latest                               (paid-once list: paid and refused invoices)
// Until an answer arrives each card shows a skeleton; nothing is typed by hand.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Home, Send, BadgeCheck, Bot, ShieldCheck, Search } from 'lucide-react'
import { API_BASE, timedFetch } from '../lib/api'
import { Mark } from './Nav'
import { Count } from './bits'

type Verdict = 'MATCH' | 'CLOSE_MATCH' | 'NO_MATCH' | 'UNVERIFIED' | string
interface CheckRow { seq: number; at: string; verdict: Verdict; payee: string }
interface Pq { tx: string; seq: number; name: string | null; verdict: string }
interface Decision { subject: string; outcome: string; verdict?: string; payable_id?: number; amount?: { asset: string; micro: string } }

const short = (a: string, h = 6, t = 4) => (a.length > h + t + 1 ? `${a.slice(0, h)}…${a.slice(-t)}` : a)
const WORD: Record<string, { w: string; t: string }> = {
  MATCH: { w: 'Match', t: 'match' }, CLOSE_MATCH: { w: 'Close match', t: 'close' }, NO_MATCH: { w: 'No match', t: 'no' }, UNVERIFIED: { w: 'Not possible', t: 'unv' },
}
const word = (v: string) => WORD[v] ?? { w: v.replace('_', ' ').toLowerCase(), t: 'unv' }

async function get<T>(path: string): Promise<T> {
  const r = await timedFetch(`${API_BASE}${path}`, { headers: { accept: 'application/json' } })
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()) as T
}

function useApi<T>(path: string | null) {
  const [s, setS] = useState<{ d: T | null; done: boolean }>({ d: null, done: false })
  useEffect(() => {
    if (!path) return
    let on = true
    get<T>(path).then((d) => { if (on) setS({ d, done: true }) }).catch(() => { if (on) setS({ d: null, done: true }) })
    return () => { on = false }
  }, [path])
  return s
}

function useRecentChecks() {
  const headState = useApi<{ head: { seq: number } }>('/api/vop/ledger/head')
  const from = headState.d ? Math.max(1, headState.d.head.seq - 24) : null
  const win = useApi<{ entries: { seq: number; at: string; entry: { kind: string; verdict: Verdict; payee: string } }[] }>(from ? `/api/vop/ledger?from=${from}&limit=25` : null)
  const rows: CheckRow[] = (win.d?.entries ?? []).filter((e) => e.entry.kind === 'check').map((e) => ({ seq: e.seq, at: e.at, verdict: e.entry.verdict, payee: e.entry.payee })).sort((a, b) => b.seq - a.seq)
  return { rows, head: headState.d?.head.seq ?? null, done: headState.done && (win.done || from === null) }
}

function Skel({ w = '100%', h = 12 }: { w?: string; h?: number }) {
  return <i className="hd2-skel" style={{ width: w, height: h }} aria-hidden />
}

function Gauge({ passed, total }: { passed: number | null; total: number | null }) {
  const pct = passed !== null && total ? passed / total : 0
  const R = 52, C = Math.PI * R
  return (
    <svg className="hd2-gauge" viewBox="0 0 140 84" aria-hidden>
      <path d="M18 74 A52 52 0 0 1 122 74" fill="none" stroke="#f3e3d6" strokeWidth="13" strokeLinecap="round" />
      <path className="hd2-gauge__v" d="M18 74 A52 52 0 0 1 122 74" fill="none" stroke="#f2540f" strokeWidth="13" strokeLinecap="round" pathLength={C} strokeDasharray={C} strokeDashoffset={C * (1 - pct)} />
    </svg>
  )
}

function Bars({ counts }: { counts: { k: string; n: number; t: string }[] }) {
  const max = Math.max(1, ...counts.map((c) => c.n))
  return (
    <div className="hd2-bars" aria-hidden>
      {counts.map((c, i) => (
        <div key={c.k} className={`hd2-bar hd2-bar--${c.t}`} style={{ ['--h' as string]: `${18 + (c.n / max) * 82}%`, ['--d' as string]: `${0.5 + i * 0.12}s` }}>
          <b>{c.n}</b><span>{c.k}</span>
        </div>
      ))}
    </div>
  )
}

const SIDE = [
  { to: '/app', label: 'Home', I: Home },
  { to: '/app/pay', label: 'Pay', I: Send },
  { to: '/app/get-paid', label: 'Get paid', I: BadgeCheck },
  { to: '/app/agents', label: 'Agents', I: Bot },
  { to: '/app/proof', label: 'Proof', I: ShieldCheck },
] as const
const PROOF = [
  { to: '/app/proof', label: 'Receipts' },
  { to: '/app/proof/judges', label: 'Judges' },
  { to: '/app/proof/quantum', label: 'Post-quantum' },
  { to: '/app/proof/history', label: 'History witness' },
] as const

export function HeroDash() {
  const checks = useRecentChecks()
  const attacks = useApi<{ passed: number; total: number }>('/api/proof/attacks')
  const pq = useApi<{ items: Pq[] }>('/api/pq/receipts')
  const run = useApi<{ decisions: Decision[]; totals?: { paid: number; refused: number } }>('/api/agent/latest')
  const rows = checks.rows
  const tally = ['MATCH', 'CLOSE_MATCH', 'NO_MATCH', 'UNVERIFIED'].map((v) => ({ k: word(v).w, t: word(v).t, n: rows.filter((r) => r.verdict === v).length }))
  const newestPq = pq.d?.items?.[0] ?? null
  const decisions = (run.d?.decisions ?? []).slice(0, 4)

  return (
    <div className="hd2" data-testid="hero-dashboard">
      <aside className="hd2-side" aria-label="Dashboard navigation">
        <Link to="/app" className="hd2-brand"><Mark size={22} /><span>PayOnce</span></Link>
        <div className="hd2-search"><Search size={14} aria-hidden /> Search</div>
        <nav className="hd2-nav">
          {SIDE.map(({ to, label, I }, i) => <Link key={label} to={to} className={i === 0 ? 'is-on' : ''}><I size={15} aria-hidden />{label}</Link>)}
        </nav>
        <p className="hd2-fold">Proof</p>
        <nav className="hd2-nav hd2-nav--sub">
          {PROOF.map(({ to, label }) => <Link key={label} to={to}><i />{label}</Link>)}
        </nav>
        <Link to="/" className="hd2-back">Back to site</Link>
      </aside>
      <div className="hd2-main">
        <div className="hd2-top">
          <div>
            <p className="hd2-crumb">Home</p>
            <h3>Overview</h3>
          </div>
          <div className="hd2-tools">
            <span className="hd2-pill"><i className="hd2-live" /> Live · testnet</span>
            <Link to="/app/proof/judges#break-it" className="hd2-btn">Run attacks</Link>
            <Link to="/app/pay" className="hd2-btn hd2-btn--ink">+ Pay an invoice</Link>
          </div>
        </div>
        <div className="hd2-tabs" role="presentation">
          <span className="is-on">Overview</span><span>Checks</span><span>Receipts</span><span>Post-quantum</span>
        </div>
        <div className="hd2-grid">
          <section className="hd2-card hd2-card--checks" aria-label="Payee checks in the ledger">
            <div className="hd2-card__h"><span>Payee checks in the ledger</span><Link to="/app/proof/ledger">Open <ArrowUpRight size={13} aria-hidden /></Link></div>
            {checks.done && rows.length ? (
              <>
                <p className="hd2-big"><Count to={rows.length} /><small> recent checks{checks.head ? ` · ledger head #${checks.head.toLocaleString('en-US')}` : ''}</small></p>
                <Bars counts={tally} />
              </>
            ) : checks.done ? <p className="hd2-wait">Live API waking up</p> : <><Skel w="40%" h={34} /><Skel h={90} /></>}
          </section>
          <section className="hd2-card hd2-card--gauge" aria-label="Attacks refused">
            <div className="hd2-card__h"><span>Attack catalogue, dry runs</span><Link to="/app/proof/judges#break-it">Open <ArrowUpRight size={13} aria-hidden /></Link></div>
            {attacks.d ? (
              <div className="hd2-gauge__wrap">
                <Gauge passed={attacks.d.passed} total={attacks.d.total} />
                <p className="hd2-gauge__n"><Count to={attacks.d.passed} /><small>/{attacks.d.total}</small></p>
              </div>
            ) : attacks.done ? <p className="hd2-wait">Live API waking up</p> : <Skel h={84} />}
            <p className="hd2-note">Every attack re-run live on the real contract · nothing sent</p>
          </section>
          <section className="hd2-card hd2-card--list" aria-label="Recent payee checks">
            <div className="hd2-card__h"><span>Recent payee checks</span><span className="hd2-muted">verdict ledger</span></div>
            {checks.done && rows.length ? (
              <ol className="hd2-rows">
                {rows.slice(0, 5).map((r, i) => {
                  const w = word(r.verdict)
                  return (
                    <li key={r.seq} style={{ ['--d' as string]: `${0.6 + i * 0.1}s` }}>
                      <span className="hd2-seq">#{r.seq}</span>
                      <span className="hd2-acc">{short(r.payee)}</span>
                      <span className={`hd2-badge hd2-badge--${w.t}`}>{w.w}</span>
                    </li>
                  )
                })}
              </ol>
            ) : checks.done ? <p className="hd2-wait">Live API waking up</p> : <><Skel h={22} /><Skel h={22} /><Skel h={22} /></>}
          </section>
          <section className="hd2-card hd2-card--pq" aria-label="Newest post-quantum signed receipt">
            <div className="hd2-card__h"><span>Post-quantum signed receipt</span><Link to="/app/proof/quantum">Verify <ArrowUpRight size={13} aria-hidden /></Link></div>
            <div className="hd2-printer" aria-hidden><span /></div>
            {newestPq ? (
              <Link to={`/app/proof/quantum?tx=${newestPq.tx}`} className="hd2-receipt">
                <p className="hd2-receipt__t">PayOnce · payment receipt</p>
                <dl>
                  <div><dt>Payee</dt><dd>{newestPq.name ?? 'Verified payee'}</dd></div>
                  <div><dt>Ledger seq</dt><dd>{newestPq.seq}</dd></div>
                  <div><dt>ML-DSA-65</dt><dd className="is-ok">signed ✓</dd></div>
                  <div><dt>SLH-DSA</dt><dd className="is-ok">signed ✓</dd></div>
                </dl>
                <span className="hd2-receipt__stamp">PQ SIGNED</span>
              </Link>
            ) : pq.done ? <p className="hd2-wait">Live API waking up</p> : <Skel h={120} />}
          </section>
          <section className="hd2-card hd2-card--run" aria-label="Agent run: paid once and refused">
            <div className="hd2-card__h"><span>Agent run · paid once</span><Link to="/app/proof/agent">Open <ArrowUpRight size={13} aria-hidden /></Link></div>
            {decisions.length ? (
              <ol className="hd2-rows">
                {decisions.map((d, i) => (
                  <li key={d.subject + i} style={{ ['--d' as string]: `${0.8 + i * 0.1}s` }}>
                    <span className="hd2-subj">{d.subject}</span>
                    <span className={`hd2-badge ${d.outcome === 'paid' ? 'hd2-badge--match' : 'hd2-badge--no'}`}>{d.outcome === 'paid' ? 'Paid once' : 'Refused'}</span>
                  </li>
                ))}
              </ol>
            ) : run.done ? <p className="hd2-wait">Live API waking up</p> : <><Skel h={22} /><Skel h={22} /><Skel h={22} /></>}
          </section>
        </div>
      </div>
    </div>
  )
}
