// R21 head-to-head: an onboarded supplier that is not the company on the invoice. The payout-hold baseline pays it;
// PayOnce refuses. Numbers come from our recorded baselines (landing/baselines.json). The word "escrow" is not used.
import baselines from './baselines.json'
import './headtohead.css'

const ROWS = baselines.rows.filter((r) => ['S6', 'S9', 'B3'].includes(r.id))
const score = baselines.score

export function HeadToHead({ compact = false }: { compact?: boolean }) {
  return (
    <section className={`h2h${compact ? ' h2h--compact' : ''}`} id="head-to-head" aria-labelledby="h2h-h" data-testid="head-to-head">
      <div className="h2h__head">
        <p className="h2h__k">Head to head</p>
        <h2 id="h2h-h">An onboarded supplier that isn’t the company on the invoice</h2>
        <p className="h2h__lead">A supplier the buyer approved once can still send an invoice that names someone else, or a lookalike. A payout hold checks who was onboarded. PayOnce checks <em>this</em> invoice.</p>
      </div>
      <div className="h2h__score">
        <div className="h2h__s h2h__s--them">
          <b>{score.escrow_payout_hold.scenarios_correct}<small>/{score.escrow_payout_hold.scenarios}</small></b>
          <span>Payout-hold baseline<br /><small>vetted supplier + payout hold</small></span>
        </div>
        <div className="h2h__vs" aria-hidden>vs</div>
        <div className="h2h__s h2h__s--us">
          <b>{score.payonce.scenarios_correct}<small>/{score.payonce.scenarios}</small></b>
          <span>PayOnce<br /><small>checks the payee on every invoice</small></span>
        </div>
      </div>
      <div className="h2h__table" role="table" aria-label="Scenarios where the two differ">
        <div className="h2h__tr h2h__tr--h" role="row"><span role="columnheader">Scenario</span><span role="columnheader">Payout-hold baseline</span><span role="columnheader">PayOnce</span></div>
        {ROWS.map((r) => (
          <div className="h2h__tr" role="row" key={r.id}>
            <span role="cell">{r.title}</span>
            <span role="cell" className={r.decisions.escrow_payout_hold === r.truth ? 'is-ok' : 'is-bad'}>{r.decisions.escrow_payout_hold === 'pay' ? 'Pays' : 'Refuses'}</span>
            <span role="cell" className={r.decisions.payonce === r.truth ? 'is-ok' : 'is-bad'}>{r.decisions.payonce === 'pay' ? 'Pays' : `Refuses · ${r.payonce_verdict.replace('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}`}</span>
          </div>
        ))}
      </div>
      <p className="h2h__line">Onboarding a supplier once is not checking this invoice.</p>
      <p className="h2h__note">{baselines.repeats} executed decisions per scenario, decision only (no payment is sent), read against Concordium testnet. <a href={compact ? '/proof#baselines' : '#baselines'}>All 12 scenarios and every baseline</a>.</p>
    </section>
  )
}
