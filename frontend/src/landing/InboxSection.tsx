// The agent's last run as an accounts-payable inbox, with its identities on the official registry.
// (It lived in the hero until R15; the hero now shows the product frame.)
import { Link } from 'react-router-dom'
import { AgentInboxPanel, inboxRows, useAgentRun } from './AgentInbox'
import { ReceiptPrinter } from '../design/ReceiptPrinter'
import { HeroIdentity } from './HeroIdentity'
import { goTo } from './scroll'

export function InboxSection() {
  return (
    <section className="po-inboxse po-section" id="inbox" aria-labelledby="po-inbox-h">
      <div className="po-wrap">
        <p className="po-eyebrow">The agent at work</p>
        <h2 className="po-h2" id="po-inbox-h">Its last run, as an accounts-payable inbox.</h2>
        <p className="po-inboxse__links">
          <Link to="/app/proof/agent" className="po-a">Watch the agent check</Link>
          <a href="#how" className="po-a" onClick={(e) => { if (goTo('#how')) e.preventDefault() }}>See how it works</a>
        </p>
        <div className="po-inboxse__grid">
          <AgentInboxPanel />
          <div className="po-inboxse__side">
            <LatestReceipt />
            <HeroIdentity />
          </div>
        </div>
      </div>
    </section>
  )
}

/** The last invoice the agent paid, printed as a receipt (real values from the run record). */
function LatestReceipt() {
  const loaded = useAgentRun()
  // The newest paid decision of the run (the agent works the inbox in order), not the first one listed.
  const paid = loaded ? inboxRows(loaded.run).filter((r) => r.outcome === 'paid') : []
  const top = paid.length ? paid.reduce((a, b) => (b.order > a.order ? b : a)) : null
  if (!top) return null
  return (
    <ReceiptPrinter
      testid="landing-receipt"
      title={`Paid once to ${top.supplier}`}
      lines={[
        { k: 'Check', v: 'Match' },
        { k: 'Amount', v: top.amount ?? '—', strong: true },
        { k: 'Paid', v: 'exactly once' },
        { k: 'Second try', v: 'refused by the contract' },
      ]}
      foot={top.href ? <Link to={top.href}>Open the receipt</Link> : null}
    />
  )
}
