// /accountability and /accountability/:tx: the who-did-what chain for one payment, read live from the chain,
// the registry and the post-quantum signed ledger. GET /api/accountability/:tx
import { utcStamp } from '../lib/utc'
import { useEffect, useState } from 'react'
import { MandateFigures, MANDATE_CAP_LABEL, useMandate } from '../shell/Mandate'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useDocumentTitle } from '../app/hooks'
import { Controls, Loading, Pill, Shell, Src, explorer, short, useApi, type J } from './shared'

const PRESETS = [
  ['c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab', 'Agent pays agent (#1488 → #1476)'],
  ['837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4', 'Outside account pays over x402'],
  ['720f15ac0581568873e9ceaaa2f21e329bd9ad7ae72dd3bdbe126acea74d1b46', 'Wallet payment'],
]
const HEX = /^[0-9a-f]{64}$/

function Agent({ a, label }: { a: J; label: string }) {
  if (!a) return <div className="ig-card"><h3>{label}</h3><p>No CIS-8004 agent is registered for this account.</p></div>
  return (
    <div className="ig-card">
      <h3>{label}: agent #{a.token_id} <Pill ok={a.status === 'Active'}>{a.status}</Pill></h3>
      <p>Registry <code>{a.registry}</code> ({a.network})</p>
      <Controls controls={a.controls ?? []} />
    </div>
  )
}

export function AccountabilityPage() {
  useDocumentTitle('Accountability · PayOnce')
  const { tx: pathTx } = useParams()
  const [search] = useSearchParams()
  // Both /accountability/<tx> and /accountability?tx=<tx> open that payment.
  const param = (pathTx ?? search.get('tx') ?? '').trim().toLowerCase() || undefined
  const nav = useNavigate()
  const tx = param && HEX.test(param) ? param : PRESETS[0][0]
  const [input, setInput] = useState(tx)
  useEffect(() => { setInput(tx) }, [tx])
  const q = useApi(`/api/accountability/${tx}`)
  const d: J = q.data
  const mq = useMandate()
  const mand = mq.data
  const governed = Boolean(mand && d && (mand.account === d.payer || (d.payer_agent?.token_id != null && d.payer_agent.token_id === mand.agent_token)))
  return (
    <Shell title="Who did what, for one payment" lead={<>Pick a testnet payment. Every row is read live: the transaction from the chain, the agents from Concordium’s CIS-8004 registry, the mandate and payee check from PayOnce’s post-quantum signed ledger.</>}>
      <section className="ig-card">
        <form className="ig-form" onSubmit={(e) => { e.preventDefault(); const v = input.trim().toLowerCase(); if (HEX.test(v)) nav(`/accountability/${v}`) }}>
          <label>Transaction hash (testnet)<input value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} /></label>
          <button className="ig-btn" type="submit">Trace</button>
        </form>
        <p style={{ marginTop: 10 }}>{PRESETS.map(([h, l]) => <button key={h} type="button" className="ig-btn ig-btn--ghost" style={{ margin: '4px 8px 0 0' }} onClick={() => { setInput(h); nav(`/accountability/${h}`) }}>{l}</button>)}</p>
        <p>Source: <Src path={`/api/accountability/${tx}`} /></p>
      </section>
      <Loading q={q} what="the chain, the registry and the ledger" />
      {d ? (
        <>
          <section className="ig-card">
            <h2>The transaction</h2>
            <dl className="ig-kv">
              <dt>Hash</dt><dd><a href={d.chain?.explorer ?? explorer('testnet', tx)} target="_blank" rel="noreferrer"><code>{short(tx, 10)}</code></a> <Pill ok={d.chain?.outcome === 'success'}>{d.chain?.outcome ?? 'unknown'}</Pill></dd>
              <dt>Block</dt><dd>{d.chain?.block?.height ?? '–'} {d.chain?.block?.time ? `· ${utcStamp(d.chain.block.time, { seconds: true, year: true })}` : ''}</dd>
              <dt>Payer</dt><dd><code>{d.payer ?? '–'}</code></dd>
              <dt>Payee</dt><dd><code>{d.payee ?? '–'}</code></dd>
              <dt>Amount</dt><dd>{d.amount_micro != null ? `${(Number(d.amount_micro) / 1e6).toFixed(6)} CCD` : '–'}</dd>
              {d.pq_record ? <><dt>Ledger record</dt><dd>post-quantum signed, entry #{d.pq_record.ledger?.seq} · <a href={d.pq_record.url} target="_blank" rel="noreferrer">receipt</a></dd></> : null}
            </dl>
          </section>
          <section className="ig-card">
            <h2>The chain of records</h2>
            <ol className="ig-steps">
              {(d.steps ?? []).map((s: J, i: number) => (
                <li key={i}><strong>{s.step}</strong>: <code>{short(s.who, 8)}</code> · {s.role}<br /><small>{s.read}{s.evidence ? <> · <a href={s.evidence} target="_blank" rel="noreferrer">evidence</a></> : null}</small></li>
              ))}
            </ol>
          </section>
          {governed && mand ? (
            <section className="ig-card" data-testid="accountability-mandate">
              <h2>Spend mandate</h2>
              <p><b>{MANDATE_CAP_LABEL}.</b> Signed by the buyer account and anchored on chain; the buyer agent and the fee sponsor refuse anything above it.</p>
              <MandateFigures m={mand} />
              <p><small>Figures read live from <Src path="/api/mandate" />. Remaining = total budget − spent, the same number as on the overview.</small></p>
            </section>
          ) : null}
          <div className="ig-grid">
            <Agent a={d.payer_agent} label="Paying agent" />
            <Agent a={d.payee_agent} label="Paid agent" />
          </div>
          <section className="ig-card">
            <h2>From an agent to a person: Concordium’s lawful route</h2>
            <ol className="ig-steps">
              {(d.route_to_owner ?? []).map((s: J) => <li key={s.step}><strong>{s.step}. {s.what}</strong>: {s.how}</li>)}
            </ol>
            <p><strong>{d.unmask_note}</strong></p>
            <p>{d.art12_note}</p>
          </section>
        </>
      ) : null}
    </Shell>
  )
}
