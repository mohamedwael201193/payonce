// The accountable-agent flow with its post-quantum ends: a verified human authorizes, the badged agent
// checks the payee and pays, and the record is signed post-quantum. Each stop links to its docs page.
import { Link } from 'react-router-dom'
import './pq.css'

const STOPS = [
  { k: '01', t: 'Verified human', s: 'Concordium identity, name proven from the wallet', to: '/docs/identity', pq: false },
  { k: '02', t: 'Badged agent', s: 'Agent Registry <12802,0>, valid badge', to: '/docs/identity#registry', pq: false },
  { k: '03', t: 'Human sets the caps', s: 'signed spend mandate, checked before the agent signs', to: '/docs/spend-caps', pq: false },
  { k: '04', t: 'Check the payee', s: 'Match · Close match · No match · Not possible', to: '/docs/vop', pq: false },
  { k: '05', t: 'Pay once (x402)', s: 'contract refuses a second payment', to: '/docs/x402', pq: false },
  { k: '06', t: 'Record that lasts', s: 'post-quantum signed, Art. 12 retention', to: '/docs/pq-bridge', pq: true },
]
export function AgentFlow() {
  return (
    <div className="pq pq-agentflow">
      <div className="pq-head">
        <h4 className="pq-title">One accountable payment, end to end</h4>
        <span className="pq-tag"><i className="pq-dot pqk" /> post-quantum step</span>
      </div>
      <ol className="pq-af">
        {STOPS.map((x, i) => (
          <li key={x.k} style={{ animationDelay: `${i * 90}ms` }} className={x.pq ? 'pqk' : ''}>
            <Link to={x.to}>
              <span className="n">{x.k}</span>
              <b>{x.t}</b>
              <span className="s">{x.s}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}
