// The hero's product frame: the PayOnce dashboard, built in HTML/CSS (crisp at every width, no screenshot).
// Every row is a real testnet result: the four check outcomes were answered by GET /api/check-payee on the v3 demo
// book <13173,0>. First paint uses the last recorded answers so the frame is complete; the table date (and evidence
// prefixes) then follow the live API checked_at. The payments are the latest buyer-agent run from GET /api/demo/run
// (live when the API answers, else the bundled recording of a real v3 run). Nothing animates in: it is painted complete on first frame.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Mark } from './Nav'
import { RECORDED_RUN, loadDemoFeed, ago, type DemoRun } from '../demo/demoData'
import { PAID_INVOICE_FEE_TEXT, eurOfNrg, NRG } from '../lib/feeEur'
import { API_BASE } from '../lib/api'

const TX = 'https://ccdexplorer.io/testnet/transaction/'
const short = (a: string, h = 4, t = 4) => `${a.slice(0, h)}…${a.slice(-t)}`
const PAYEE = RECORDED_RUN.good.account
const LOOKALIKE = '4HE6cWRBPrrriCq3eu23xDTM5qCe6ginJUYA3Vrz7yQCxwRjNB'

type Outcome = 'match' | 'close' | 'nomatch' | 'na'
const OUTCOME: Record<Outcome, { word: string; act: string }> = {
  match: { word: 'Match', act: 'Pays once' },
  close: { word: 'Close match', act: 'Asks you first' },
  nomatch: { word: 'No match', act: 'Pays nothing' },
  na: { word: 'Not possible', act: 'Pays nothing' },
}
/** Real answers of the v3 check_payee (evidence hash prefixes as the API returned them). */
export const HERO_CHECKS: { name: string; account: string; outcome: Outcome; evidence: string }[] = [
  { name: 'PayOnce Labs', account: PAYEE, outcome: 'match', evidence: '16840c70' },
  { name: 'PayOnce Lab', account: PAYEE, outcome: 'close', evidence: '58680a17' },
  { name: 'Northwind Supplies', account: PAYEE, outcome: 'nomatch', evidence: 'b5c88de2' },
  { name: 'PayOnce Labs', account: LOOKALIKE, outcome: 'na', evidence: '7907c71a' },
]

function formatCairo(iso: string): string | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}:${get('minute')} Africa/Cairo`
}

function useHeroChecks() {
  const [rows, setRows] = useState(HERO_CHECKS)
  const [checkedAt, setCheckedAt] = useState<string | null>(null)
  useEffect(() => {
    const ctl = new AbortController()
    const seller = PAYEE
    void Promise.all(HERO_CHECKS.map(async (c) => {
      const q = new URLSearchParams({ book: 'demo', seller, payee: c.account, legal_name: c.name })
      const r = await fetch(`${API_BASE}/api/check-payee?${q}`, { signal: ctl.signal, headers: { accept: 'application/json' } })
      if (!r.ok) return { ...c, checked_at: null as string | null }
      const d = await r.json() as { checked_at?: string; evidence_hash?: string }
      return {
        ...c,
        checked_at: d.checked_at ?? null,
        evidence: String(d.evidence_hash ?? c.evidence).slice(0, 8),
      }
    })).then((next) => {
      const at = next.map((x) => x.checked_at).filter((x): x is string => !!x).sort().at(-1) ?? null
      setRows(next)
      setCheckedAt(at)
    }).catch(() => { /* keep the first-paint rows */ })
    return () => ctl.abort()
  }, [])
  return { rows, checkedAt }
}

function Ico({ d }: { d: string }) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden className="hd-ico">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
const I = {
  home: 'M2.5 7 8 2.5 13.5 7v6.5h-11z',
  check: 'M3 8.5 6.5 12 13 4.5',
  user: 'M8 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3 13.5c.6-2.4 2.6-3.5 5-3.5s4.4 1.1 5 3.5',
  coin: 'M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM8 5v6M6.3 6.5h2.6a1.2 1.2 0 0 1 0 2.4H7.1a1.2 1.2 0 0 0 0 2.4h2.6',
  doc: 'M4 2.5h5.5L12 5v8.5H4zM9.5 2.5V5H12',
  bot: 'M4 6h8v6.5H4zM8 3v3M6 9h.01M10 9h.01',
  book: 'M3 3h4.5A1.5 1.5 0 0 1 9 4.5v9A1.5 1.5 0 0 0 7.5 12H3zM13 3H9.5',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10ZM10.5 10.5 14 14',
  shield: 'M8 2 13 4v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z',
}

function useRun(): { run: DemoRun; live: boolean } {
  const [state, setState] = useState<{ run: DemoRun; live: boolean }>({ run: RECORDED_RUN, live: false })
  useEffect(() => {
    const ctl = new AbortController()
    loadDemoFeed(ctl.signal, 15_000).then((f) => setState({ run: f.run, live: f.run.source === 'live' || f.run.source === 'recent' })).catch(() => {})
    return () => ctl.abort()
  }, [])
  return state
}

export function HeroDashboard() {
  const { run, live } = useRun()
  const { rows: checkRows, checkedAt } = useHeroChecks()
  const checksDate = checkedAt ? formatCairo(checkedAt) : null
  const synced = live && run.ageSecs != null ? `Synced with Concordium testnet · ${ago(run.ageSecs)}` : 'Concordium testnet · recorded run'
  const payments = [
    { label: 'pay_ccd', who: 'PayOnce Labs', amount: run.invoice.amount, state: 'Paid once', tone: 'ok', hash: run.paid.hash },
    { label: 'pay_ccd again', who: 'Same invoice', amount: run.invoice.amount, state: `Refused ${run.again.code}`, tone: 'bad', hash: run.again.hash },
    ...(run.impostor.refusal ? [{ label: 'pay_ccd', who: `Lookalike ${short(run.impostor.account)}`, amount: '0 CCD', state: `Refused ${run.impostor.refusal.code}`, tone: 'bad', hash: run.impostor.refusal.hash }] : []),
  ]
  return (
    <div className="hd" data-testid="hero-dashboard">
      <aside className="hd-side" aria-label="Dashboard menu (preview)">
        <div className="hd-ws">
          <Mark size={22} />
          <span className="hd-ws__name">PayOnce</span>
          <span className="hd-ws__env" data-testid="hd-env">{live ? "Live data" : "Recorded run"}</span>
        </div>
        <div className="hd-search"><Ico d={I.search} /> Search payees <kbd>/</kbd></div>
        <ul className="hd-nav">
          <li className="is-on"><Ico d={I.home} /> Overview</li>
          <li><Ico d={I.check} /> Payee checks</li>
          <li><Ico d={I.coin} /> Payments</li>
          <li><Ico d={I.doc} /> Invoices</li>
          <li><Ico d={I.bot} /> Agents</li>
        </ul>
        <p className="hd-side__h">Books</p>
        <ul className="hd-nav hd-nav--books">
          <li><Ico d={I.book} /> Live <span className="hd-mono">13172</span></li>
          <li><Ico d={I.book} /> Payee book <span className="hd-mono">13173</span></li>
        </ul>
        <div className="hd-agent">
          <Ico d={I.shield} />
          <div><b>Buyer agent #1488</b><span>Official registry 12802</span></div>
        </div>
      </aside>

      <div className="hd-main">
        <header className="hd-top">
          <div className="hd-top__t"><Ico d={I.check} /> Verification of Payee</div>
          <div className="hd-top__acts">
            <span className="hd-pill hd-hide-sm" title="Payee book: the testnet contract that lists which accounts may be paid">Book &lt;13173,0&gt;</span>
            <Link to="/app" className="hd-btn" tabIndex={-1}>+ Check a payee</Link>
          </div>
        </header>
        <div className="hd-tabs">
          <span className="is-on">Overview</span><span>Checks</span><span>Payments</span><span>Refusals</span>
          <i />
          <span className="hd-sync"><i className={`hd-dot${live ? ' is-live' : ''}`} aria-hidden /> {synced}</span>
        </div>

        <div className="hd-grid">
          <section className="hd-card hd-card--checks" aria-label="Latest payee checks">
            <div className="hd-card__h"><b>Latest checks</b><span>{checksDate ?? 'Who owns the receiving account?'}</span></div>
            <table className="hd-table">
              <thead><tr><th>Name on invoice</th><th>Account</th><th>Result</th><th>Agent</th></tr></thead>
              <tbody>
                {checkRows.map((c) => (
                  <tr key={c.name + c.account} className={`is-${c.outcome}`}>
                    <td className="hd-td-name"><b>{c.name}</b></td>
                    <td className="hd-mono">{short(c.account)}</td>
                    <td className="hd-td-res"><span className={`hd-chip hd-chip--${c.outcome}`}>{OUTCOME[c.outcome].word}</span></td>
                    <td className="hd-act" data-label="Agent">{OUTCOME[c.outcome].act}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="hd-card hd-card--once" aria-label="The last payment">
            <div className="hd-card__h"><b>This invoice</b><span>Latest agent run</span></div>
            <div className="hd-ring" aria-hidden>
              <svg viewBox="0 0 120 120">
                <circle cx="60" cy="60" r="50" className="hd-ring__track" />
                <circle cx="60" cy="60" r="50" className="hd-ring__fill" pathLength={100} />
                <path d="M42 61 54 73 79 47" className="hd-ring__tick" />
              </svg>
            </div>
            <p className="hd-once__big">Paid once</p>
            <p className="hd-once__sub">to PayOnce Labs · {run.invoice.amount}</p>
            <dl className="hd-kv">
              <div><dt>Second try</dt><dd className="hd-bad">Refused {run.again.code} {run.again.name}</dd></div>
              <div><dt>Network fee</dt><dd>{eurOfNrg(NRG.pay_ccd)} · sponsor pays</dd></div>
            </dl>
          </section>

          <section className="hd-card hd-card--pays" aria-label="Recent payments">
            <div className="hd-card__h"><b>Recent payments</b><span>On chain</span></div>
            <ul className="hd-pays">
              {payments.map((p) => (
                <li key={p.hash}>
                  <span className={`hd-st hd-st--${p.tone}`} aria-hidden />
                  <div className="hd-pays__who"><b>{p.who}</b><a href={TX + p.hash} target="_blank" rel="noreferrer" className="hd-mono" tabIndex={-1}>{p.label} · {p.hash.slice(0, 8)}</a></div>
                  <span className="hd-pays__amt">{p.amount}</span>
                  <span className={`hd-tag hd-tag--${p.tone}`}>{p.state}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="hd-card hd-card--book hd-hide-sm" aria-label="Payee book">
            <div className="hd-card__h"><b>Payee book</b><span>PayOnce Labs</span></div>
            <ol className="hd-steps">
              <li className="is-done"><b>Bound</b><span>name proof anchored, v1</span></li>
              <li className="is-done"><b>Cooling-off over</b><span>90 s on testnet · 24 h live</span></li>
              <li className="is-done"><b>Acknowledged</b><span>by the buyer agent</span></li>
              <li className="is-now"><b>Pays once</b><span>{PAID_INVOICE_FEE_TEXT}</span></li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  )
}
