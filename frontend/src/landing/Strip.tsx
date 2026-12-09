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
            <p className="po-eyebrow">The third control · Verification of Payee + PayOnce PQ Bridge</p>
            <h2 className="po-strip__h">Check who gets paid. Pay once. Keep a record anyone can verify.</h2>
            <ol className="po-strip__ctl" aria-label="Three separate controls of one AI agent">
              <li><b>Identity</b><span>Who owns the agent</span><em>Agent Registry</em></li>
              <li><b>Signing key</b><span>Who controls its key</span><em>The agent’s account</em></li>
              <li className="is-us"><b>Payee</b><span>Who receives its payments</span><em>PayOnce</em></li>
            </ol>
            <p className="po-strip__src">Concordium’s own framing (<a href="https://x.com/i/status/2128120025957740802" target="_blank" rel="noreferrer">2 Dec 2026</a>): “On Concordium, these don’t have to be the same party.” The first two are answered by the registry and the account. PayOnce answers the third.</p>
            <p className="po-strip__lead">
              Your agent reads an invoice, asks the chain who really owns the receiving account, and pays only on a match. Each payment record is then signed with two post-quantum signature families and its fingerprint is anchored on Concordium, so anyone can check who was paid, and why.
            </p>
          </div>
          <div className="po-strip__fig"><FlowFigure active={4} /></div>
        </div>
        <StatTiles items={[
          { k: 'Scenarios right', v: `${s.payonce.scenarios_correct}/${s.payonce.scenarios}`, sub: `naive ${s.naive.scenarios_correct}/12 · wallet binding ${s.wallet_binding.scenarios_correct}/12 · business owner ${s.business_owner.scenarios_correct}/12 · payout hold ${s.escrow_payout_hold.scenarios_correct}/12`, tone: 'ok' },
          { k: 'Wrong-payee decisions', v: String(s.payonce.paid_wrong_payee), sub: `in ${s.payonce.runs} executed baseline decisions (naive agent: ${s.naive.paid_wrong_payee})`, tone: 'ok' },
          { k: 'Post-quantum record', v: '2 sigs', sub: 'ML-DSA-65 + SLH-DSA, anchored on Concordium' },
          { k: 'Keys anchored', v: 'on chain', sub: <a href={EXPLORER + KEY_ANCHOR_TX} target="_blank" rel="noreferrer">tx {KEY_ANCHOR_TX.slice(0, 10)}…</a>, tone: 'accent' },
        ]} />
        <p className="po-strip__links"><Link to="/app/pay">Run it on a real invoice</Link> · <a href="/proof#baselines">See the 12 scenarios</a> · <Link to="/app/proof/quantum">See the post-quantum record</Link></p>
      </div>
    </section>
  )
}
