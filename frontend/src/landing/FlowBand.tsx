// Landing: the whole product flow on one orange band, each step a link into the real app. A connector draws itself
// across the steps as the band comes into view.
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

export const FLOW = [
  { to: '/app', k: 'Open the app', s: 'Home and the journey' },
  { to: '/app/pay', k: 'Connect wallet', s: 'Concordium Browser Wallet' },
  { to: '/app/pay/check', k: 'Check a payee', s: 'Who is behind the account' },
  { to: '/try', k: 'See a match', s: 'The guided tour, no wallet' },
  { to: '/app/pay', k: 'Pay once', s: 'v3 contract, exactly once' },
  { to: '/app/proof/judges#break-it', k: 'Watch refusals', s: 'Every attack re-run live' },
  { to: '/app/proof', k: 'Get the receipt', s: 'On-chain receipt per payment' },
  { to: '/app/proof/quantum', k: 'Verify post-quantum', s: 'ML-DSA-65 + SLH-DSA' },
] as const

export function FlowBand() {
  return (
    <section className="flb po-section" id="flow" aria-labelledby="flb-h" data-testid="flow-band">
      <div className="po-wrap">
        <div className="flb-head">
          <p className="lx-kicker lx-kicker--light">The whole flow, live</p>
          <h2 id="flb-h" className="lx-h2 lx-h2--light">From invoice to post-quantum receipt in eight clicks.</h2>
        </div>
        <div className="flb-track">
          <svg className="flb-line" viewBox="0 0 1000 20" preserveAspectRatio="none" aria-hidden>
            <path className="rv-draw" pathLength={1} d="M10 10 H990" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <ol className="flb-steps">
            {FLOW.map((f, i) => (
              <li key={f.k}>
                <Link to={f.to} className="flb-step" data-testid={`flow-${i + 1}`}>
                  <span className="flb-n">{i + 1}</span>
                  <b>{f.k}</b>
                  <small>{f.s}</small>
                  <ArrowRight size={16} aria-hidden className="flb-go" />
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
