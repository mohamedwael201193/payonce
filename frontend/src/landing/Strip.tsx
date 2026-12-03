// Landing: the core idea in one band. Verification of Payee for agents + the PayOnce PQ Bridge, with real numbers
// from the executed baselines (baselines.json) and the on-chain key anchor. Hairline figure of the flow.
import { Link } from 'react-router-dom'
import { FlowFigure, StatTiles } from '../figures/Hairline'
import data from './baselines.json'

const EXPLORER = 'https://ccdexplorer.io/testnet/transaction/'
export const KEY_ANCHOR_TX = '498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984'

export function Strip() {
  const s = data.score
  return (
    <section className="po-strip po-section" id="core" aria-label="What PayOnce does">
      <div className="po-wrap">
        <div className="po-strip__grid">
          <div className="po-strip__copy">
            <p className="po-eyebrow">Verification of Payee + PayOnce PQ Bridge</p>
            <h2 className="po-strip__h">Check who gets paid. Pay once. Keep a record that outlives Q-day.</h2>
            <p className="po-strip__lead">
              Your agent reads an invoice, asks the chain who really owns the receiving account, and pays only on a match. Each payment is then signed with two post-quantum signature families and anchored on Concordium, so the record of who was paid, and why, still holds when today’s signatures don’t.
            </p>
          </div>
          <div className="po-strip__fig"><FlowFigure active={4} /></div>
        </div>
        <StatTiles items={[
          { k: 'Scenarios right', v: `${s.payonce.scenarios_correct}/${s.payonce.scenarios}`, sub: `naive ${s.naive.scenarios_correct}/12 · wallet binding ${s.wallet_binding.scenarios_correct}/12 · business owner ${s.business_owner.scenarios_correct}/12`, tone: 'ok' },
          { k: 'Wrong-payee payments', v: String(s.payonce.paid_wrong_payee), sub: `in ${s.payonce.runs} live runs (naive agent: ${s.naive.paid_wrong_payee})`, tone: 'ok' },
          { k: 'Post-quantum record', v: '2 sigs', sub: 'ML-DSA-65 + SLH-DSA on every payment' },
          { k: 'Keys anchored', v: 'on chain', sub: <a href={EXPLORER + KEY_ANCHOR_TX} target="_blank" rel="noreferrer">tx {KEY_ANCHOR_TX.slice(0, 10)}…</a>, tone: 'accent' },
        ]} />
        <p className="po-strip__links"><Link to="/app">Run it on a real invoice</Link> · <a href="#baselines">See the 12 scenarios</a> · <Link to="/app/proof/quantum">Flip the Q-day switch</Link></p>
      </div>
    </section>
  )
}
