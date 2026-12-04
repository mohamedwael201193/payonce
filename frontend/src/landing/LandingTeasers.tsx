// Short landing blocks that point to the longer pages (/how, /proof, /judges), so the landing stays short.
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { STORY_STEPS } from './Story'
import { IlloCheck, IlloInvoiceShield, IlloPayOnce, IlloReceipt } from '../design/Illos'

const ILLOS = [IlloInvoiceShield, IlloCheck, IlloPayOnce, IlloReceipt]

export function HowTeaser() {
  return (
    <section className="po-howt po-section" id="how" aria-labelledby="po-howt-h">
      <div className="po-wrap">
        <p className="po-kicker">How it works</p>
        <h2 id="po-howt-h" className="po-h2">How your agent checks who it pays</h2>
        <ol className="po-howt__grid">
          {STORY_STEPS.map((s, i) => {
            const I = ILLOS[i] ?? IlloCheck
            return (
              <li key={s.title} className="po-howt__card">
                <span className="po-howt__illo" aria-hidden><I size={64} /></span>
                <span className="po-howt__n">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            )
          })}
        </ol>
        <p className="po-howt__more"><Link to="/how">See the full story, step by step <ArrowRight size={16} aria-hidden /></Link></p>
      </div>
    </section>
  )
}

const DEEP = [
  { to: '/proof', k: 'Proof', t: 'Every claim has a transaction', s: 'Head-to-head against baselines, the tamper check, on-chain receipts and the PQ Bridge.' },
  { to: '/for-judges', k: 'For judges', t: 'Check it yourself in 60 seconds', s: 'The judge path, every attack re-run live, and three ways to give your agent the check.' },
  { to: '/app/proof/vault', k: 'CPQR-1 · Break the Vault', t: '100 testnet CCD behind one post-quantum lock', s: 'The contract releases it only for a hash-based signature from our published root, checked on chain. Try to break it.' },
  { to: '/how', k: 'How it works', t: 'The story, step by step', s: 'From the registered invoice to a receipt anyone can verify, and the agent’s last run as an inbox.' },
]

export function DeepLinks() {
  return (
    <section className="po-deep-links po-section" aria-label="Go deeper">
      <div className="po-wrap po-deep-links__grid">
        {DEEP.map((d) => (
          <Link key={d.to} to={d.to} className="po-deep-card">
            <span className="po-kicker">{d.k}</span>
            <b>{d.t}</b>
            <small>{d.s}</small>
            <span className="po-deep-card__go">Open <ArrowRight size={16} aria-hidden /></span>
          </Link>
        ))}
      </div>
    </section>
  )
}
