// "Preview before you pay": one step that asks GET /api/vop/preview for the verdict AND what the v3 demo book would do
// (node dry runs), plus the decision (pay | pay_after_acknowledgment | person_decides | do_not_pay | retry).
// Nothing is signed or sent. The same answer is available to agents as the MCP tool preview_payment.
import { brandName } from '../lib/brand'
import { VerdictNext } from '../landing/ClaimNudge'
import { useState } from 'react'
import { useWallet } from '../wallet/WalletContext'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { DECISION, PREVIEW_PAYER, STEP_LABEL, decisionKey, outcomeText, useContractPreview } from './contractPreview'
import { Stamp } from './parts'
import { useMarkJourney } from './journeyProgress'
import './shell-pages.css'

const VERDICT_WORD: Record<string, string> = { MATCH: 'Match', CLOSE_MATCH: 'Close match', NO_MATCH: 'No match', UNVERIFIED: 'Not possible' }

export function PreviewStep({ seller, payee, name, examples, title = 'Preview before you pay' }: {
  seller?: string | null
  payee: string | null
  name: string | null
  examples?: { label: string; payee: string; name: string; seller?: string | null }[]
  title?: string
}) {
  const [pick, setPick] = useState<{ payee: string; name: string; seller?: string | null } | null>(null)
  const p = pick?.payee ?? payee
  const n = pick?.name ?? name
  const sl = pick ? pick.seller ?? null : seller ?? null
  const q = useContractPreview(sl, p, n, { payer: PREVIEW_PAYER })
  const d = q.data
  const dk = d ? decisionKey(d) : undefined
  const dec = dk ? DECISION[dk] ?? { label: dk, tone: 'neutral' as const } : null
  const runs = d?.contract?.dry_runs ?? []
  const acct = useWallet().session?.account ?? null
  // Only mark when the user asked for a preview (tapped an example). The default
  // example must not mark the step done for a first-time visitor.
  useMarkJourney('preview', !!d && !q.isError && pick !== null, acct)
  return (
    <section id="preview" className="sx-card pvstep" aria-label={title} data-testid="preview-step">
      <div className="sx-card__head">
        <h2>{title}</h2>
        <span className="sx-muted">verdict + contract dry runs · nothing signed or sent</span>
      </div>
      {examples?.length ? (
        <div className="pvstep__ex" role="group" aria-label="Preview an example">
          {examples.map((e) => (
            <button key={e.label} type="button" className={`pvstep__chip${n === e.name && p === e.payee ? ' is-on' : ''}`} onClick={() => setPick({ payee: e.payee, name: e.name, seller: e.seller })}>{e.label}</button>
          ))}
        </div>
      ) : null}
      <div className="pvstep__grid">
        <div className="pvstep__verdict">
          <p className="pv__k">Verdict for “{n ? brandName(n) : <i className="ds-skel" aria-label="Loading" />}”</p>
          {q.isError ? <p className="pv__t">The preview could not be read right now. <button type="button" className="sx-link" onClick={() => void q.refetch()}>Retry</button></p>
            : !d ? <p className="pv__t">Asking the contract, as a dry run…</p>
              : <><div className="pvstep__stamp"><Stamp key={d.verdict + (n ?? '')} text={VERDICT_WORD[d.verdict] ?? d.verdict} tone={d.verdict === 'MATCH' ? 'ok' : d.verdict === 'CLOSE_MATCH' ? 'warn' : d.verdict === 'NO_MATCH' ? 'bad' : 'neutral'} /></div>
                {dec ? <p className={`pvstep__dec is-${dec.tone}`} data-testid="preview-decision"><span>Decision</span> <b>{dec.label}</b></p> : null}
                {d.why ? <p className="pv__s">{d.why}</p> : null}
                <VerdictNext verdict={d.verdict} /></>}
        </div>
        <div className="pvstep__runs">
          <p className="pv__k">What the contract would do</p>
          {runs.length ? (
            <ul className="pv__runs" data-testid="preview-dry-runs">
              {runs.map((r, i) => { const o = outcomeText(r); return <li key={`${r.step}-${i}`} className={`is-${o.tone}`}><span>{STEP_LABEL[r.step] ?? r.step}</span><b>{o.text}</b></li> })}
            </ul>
          ) : <p className="pv__s">{d ? 'No dry run for this input.' : '…'}</p>}
          <p className="pv__how">Node dry runs (InvokeInstance) on the payee book {d?.contract?.book ?? '<13173,0>'}: the real contract code on the current state. Nothing is signed or sent. Agents get the same answer from the MCP tool <code>preview_payment</code>.</p>
        </div>
      </div>
      <p className="pvstep__next"><Link className="sx-cta" to="/app/pay" data-testid="preview-to-pay">Next: pay once with your wallet <ArrowRight size={16} aria-hidden /></Link></p>
    </section>
  )
}
