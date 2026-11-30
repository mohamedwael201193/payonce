// The agent's last run as an accounts-payable inbox, with its identities on the official registry.
// (It lived in the hero until R15; the hero now shows the product frame.)
import { Link } from 'react-router-dom'
import { AgentInboxPanel } from './AgentInbox'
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
          <HeroIdentity />
        </div>
      </div>
    </section>
  )
}
