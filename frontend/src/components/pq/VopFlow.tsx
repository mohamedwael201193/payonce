// Figure 5: Verification of Payee, live. Pick an example (or type a name) and the real
// GET /api/vop/preview answers: verdict, decision, and the contract dry runs. Nothing signed or sent.
import { useState } from 'react'
import { DEVMO } from '../../docs/data'
import { getJson } from './api'
import './pq.css'

type Verdict = 'MATCH' | 'CLOSE_MATCH' | 'NO_MATCH' | 'UNVERIFIED'
type Preview = { verdict: Verdict; decision: string; why: string; payable: boolean; book: string; check?: { checks?: Array<{ id: string; ok: boolean; detail: string }> }; contract?: { dry_runs?: Array<{ entrypoint: string; outcome: string }> } }
const BR: Array<{ v: Verdict; name: string; tone: 'ok' | 'warn' | 'bad'; then: string }> = [
  { v: 'MATCH', name: 'Match', tone: 'ok', then: 'pay once' },
  { v: 'CLOSE_MATCH', name: 'Close match', tone: 'warn', then: 'a person signs' },
  { v: 'NO_MATCH', name: 'No match', tone: 'bad', then: 'do not pay' },
  { v: 'UNVERIFIED', name: 'Not possible', tone: 'bad', then: 'refused (-36)' },
]
const EXAMPLES = [
  { label: 'devmo', payee: DEVMO, name: 'devmo' },
  { label: 'devm0', payee: DEVMO, name: 'devm0' },
  { label: 'Acme ApS', payee: DEVMO, name: 'Acme ApS' },
  { label: 'Nour Design Studio', payee: '4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin', name: 'Nour Design Studio' },
]

export function VopFlow() {
  const [name, setName] = useState('devmo')
  const [payee, setPayee] = useState(DEVMO)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<Preview | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [focus, setFocus] = useState<Verdict | null>(null)

  async function run(p = payee, n = name) {
    setBusy(true); setErr(null)
    try {
      const r = await getJson<Preview>(`/api/vop/preview?payee=${encodeURIComponent(p)}&name=${encodeURIComponent(n)}`, undefined, 45000)
      setRes(r); setFocus(r.verdict)
    } catch (e) { setErr(e instanceof Error ? (e.name === 'AbortError' ? 'No answer in 25 s; the API may be waking up. Run it again.' : e.message) : String(e)) }
    finally { setBusy(false) }
  }
  const on = focus

  return (
    <div className="pq">
      <div className="pq-head">
        <h4 className="pq-title">Verification of Payee: name on the invoice vs the account</h4>
        <span className="pq-tag live">GET /api/vop/preview</span>
      </div>
      <div className="pq-row">
        {EXAMPLES.map((x) => (
          <button key={x.label} type="button" className="pq-chip" aria-pressed={name === x.name && payee === x.payee} onClick={() => { setName(x.name); setPayee(x.payee); void run(x.payee, x.name) }}>{x.label}</button>
        ))}
      </div>
      <div className="pq-row" style={{ marginTop: 8 }}>
        <label className="sr-only" htmlFor="pq-vop-name">Name on the invoice</label>
        <input id="pq-vop-name" className="pq-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="name on the invoice" />
        <button type="button" className="pq-btn" disabled={busy || !name.trim()} onClick={() => run()}>{busy ? 'Checking…' : 'Check payee'}</button>
      </div>
      <p className="pq-note" style={{ marginTop: 6 }}>Account <span className="pq-mono">{payee.slice(0, 10)}…{payee.slice(-4)}</span></p>
      <svg className="pq-flow" viewBox="0 0 760 250" role="img" aria-label="Invoice name and account go to check_payee, which answers one of four verdicts">
        <g><rect className="box" x="4" y="92" width="150" height="66" rx="12" /><text className="lbl" x="18" y="118">Invoice</text><text className="sub" x="18" y="140">name + account</text></g>
        <path className={`wire ${busy || on ? 'on' : ''}`} d="M154 125 H226" />
        <g><rect className="box" x="226" y="80" width="186" height="90" rx="12" /><text className="lbl" x="242" y="108">check_payee</text><text className="sub" x="242" y="130">identity · payee book</text><text className="sub" x="242" y="148">cooling-off · name</text></g>
        {BR.map((b, i) => {
          const y = 14 + i * 58
          return (
            <g key={b.v} className={`br ${b.tone} ${on === b.v ? 'on' : ''}`} onClick={() => setFocus(b.v)}>
              <path className={`wire ${on === b.v ? 'on' : ''}`} d={`M412 125 C470 125 470 ${y + 22} 520 ${y + 22}`} />
              <rect className="box" x="520" y={y} width="236" height="44" rx="10" />
              <text className="lbl" x="536" y={y + 27}>{b.name}</text>
              <text className="sub" x="740" y={y + 27} textAnchor="end">{b.then}</text>
            </g>
          )
        })}
      </svg>
      <div aria-live="polite">
        {err && <p className="pq-note pq-bad">{err}</p>}
        {res && (
          <div className="pq-detail">
            <span className={`pq-pill ${res.verdict === 'MATCH' ? 'ok' : res.verdict === 'CLOSE_MATCH' ? 'warn' : 'bad'}`}>{BR.find((b) => b.v === res.verdict)?.name ?? res.verdict}</span>{' '}
            <span className="pq-pill info">decision: {res.decision}</span>{' '}
            <span>{res.why}</span>
            {res.check?.checks && <div className="pq-note">{res.check.checks.filter((c) => c.ok).length} of {res.check.checks.length} checks pass · book {res.book}{res.contract?.dry_runs?.length ? ` · dry run ${res.contract.dry_runs.map((d) => `${d.entrypoint.split('.').pop()}: ${d.outcome}`).join(', ')}` : ''}</div>}
          </div>
        )}
      </div>
    </div>
  )
}
