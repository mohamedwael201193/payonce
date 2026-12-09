// Four PayOnce agents on the official CIS-8004 registry. "Verified by Concordium"
// and "15/15" are printed only from a live badge-check that returned badge_valid true.
import { useEffect, useState } from 'react'
import { AGENTS, OFFICIAL_REGISTRY, badgeCheckUrl, badgeResultText, useBadgeCheck, type AgentIdentity } from './identity'
import './officialBadges.css'

function useLiveBadge(badge: string) {
  const { result, check } = useBadgeCheck(badge)
  useEffect(() => { void check() }, [check])
  return result
}

function Card({ agent }: { agent: AgentIdentity }) {
  const result = useLiveBadge(agent.badge)
  const text = badgeResultText(result) || 'Asking the official registry'
  const tone = result.state === 'valid' ? 'ok' : result.state === 'idle' || result.state === 'checking' ? 'idle' : 'bad'
  const score = result.state === 'valid' || result.state === 'invalid' ? `${result.passed}/${result.total}` : null
  return (
    <li className={`ob-card ob-card--${tone}`} data-testid="official-badge">
      <p className="ob-role">{agent.role}</p>
      <p className="ob-name">{agent.name} <b>#{agent.token}</b></p>
      {result.state === 'valid' && score ? <p className="ob-score" data-testid="official-badge-score">{score}</p> : null}
      <p className={`ob-res ob-res--${tone}`} role="status">{text}</p>
      <p className="ob-links">
        <a href={badgeCheckUrl(agent.badge)} target="_blank" rel="noreferrer">Official check</a>
        <a href={agent.card} target="_blank" rel="noreferrer">Agent card</a>
      </p>
    </li>
  )
}

export function OfficialBadges({ title = 'Official badges, checked live' }: { title?: string }) {
  // The single agent list: GET /api/agents/audit agents_count (OUR_AGENTS in the API). Plain fetch so pages without a query client can render it.
  const [audit, setAudit] = useState<{ total: number; testnet: number; mainnet: number } | undefined>(undefined)
  useEffect(() => {
    let live = true
    const base = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''
    fetch(`${base}/api/agents/audit`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (live && j?.agents_count) setAudit(j.agents_count) }).catch(() => {})
    return () => { live = false }
  }, [])
  return (
    <section className="ob" aria-label="Official Concordium agent badges" data-testid="official-badges">
      <h2 className="ob-h">{title}</h2>
      <p className="ob-lead">
        PayOnce runs {audit?.total ?? 7} agents on Concordium’s official CIS-8004 registries: {audit?.testnet ?? 6} on {`<${OFFICIAL_REGISTRY.index},${OFFICIAL_REGISTRY.subindex}>`}, testnet, and {audit?.mainnet ?? 1} on the mainnet registry. The {AGENTS.length} testnet agents below are checked live from this browser.
        Each line is a live check from this browser. The official label is printed only when the registry returns badge_valid true.
      </p>
      <ul className="ob-grid">
        {AGENTS.map((a) => (
          <Card key={a.key} agent={a} />
        ))}
      </ul>
    </section>
  )
}
