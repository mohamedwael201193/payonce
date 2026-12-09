// /audit: PayOnce's own agent cards checked live against Concordium's registry, a live check of an agent
// PayOnce does not run (both directions), x402 conformance with the facilitator checks and safeguards,
// and the protect() wrapper for any x402 client.
import { Fragment } from 'react'
import { useDocumentTitle } from '../app/hooks'
import { FiveChecks, Loading, Pill, Shell, Src, short, useApi, type J } from './shared'

const RESULT: Record<string, string> = { ok: 'every check passes', stale: 'every identity and card-hash check passes · the card text names an earlier package version', mismatch: 'differs from chain', unreachable: 'host not answering yet, re-checking' }

function Agents() {
  const q = useApi('/api/agents/audit')
  const d: J = q.data
  return (
    <section className="ig-card">
      <h2>PayOnce agent cards vs. the chain</h2>
      <p>Source: <Src path="/api/agents/audit" /> · registry tools at <code>agent-registry-mcp.concordium.com</code>, always called with <code>network</code>.</p>
      <Loading q={q} what="the PayOnce agents on two networks" />
      {d ? (
        <>
          <p>{d.agents_count?.total ?? d.summary?.agents} agents ({d.agents_count?.testnet ?? '?'} testnet + {d.agents_count?.mainnet ?? '?'} mainnet) · {d.summary?.badges_valid} official badges valid · MCP server lists {d.facts?.mcp_tools} tools · settlement books {(d.facts?.books ?? []).filter((b: J) => b.kind === 'v3').map((b: J) => b.book).join(' and ')}</p>
          <div className="ig-scroll">
            <table className="ig-table">
              <thead><tr><th>Agent</th><th>Network</th><th>Badge</th><th>Five checks</th><th>Card fields</th><th>Endpoints</th><th>Result</th></tr></thead>
              <tbody>
                {(d.agents ?? []).map((a: J) => {
                  const five = (a.five_checks ?? []).filter((c: J) => c.status === 'ok').length
                  const card = a.card ?? []
                  const ends = a.endpoints ?? []
                  return (
                    <tr key={`${a.network}${a.token_id}`}>
                      <td><a href={`${import.meta.env.VITE_API_BASE ?? ''}/api/agents/audit/${a.network}/${a.token_id}`} target="_blank" rel="noreferrer">#{a.token_id}</a> {a.role}</td>
                      <td>{a.network === 'mainnet' ? 'mainnet' : 'testnet'}</td>
                      <td><Pill ok={a.badge?.valid}>{a.badge?.valid ? 'valid' : 'check'}</Pill></td>
                      <td>{five}/{(a.five_checks ?? []).length}</td>
                      <td>{card.filter((c: J) => c.status === 'ok').length}/{card.length - card.filter((c: J) => c.status === 'stale').length}{card.some((c: J) => c.status === 'stale') ? <small className="ig-muted" data-testid="version-note"> · {card.filter((c: J) => c.status === 'stale').map((c: J) => `${String(c.field).replace(/^claim /, 'text names ')} (${c.detail})`).join('; ')}</small> : null}</td>
                      <td>{ends.length === 0 ? <span data-testid="no-endpoints">No endpoints to check</span> : `${ends.filter((c: J) => c.status === 'ok').length}/${ends.length}`}</td>
                      <td>{a.result === 'ok' && ends.length === 0 ? 'registry and card checks pass · no endpoints to check' : (RESULT[a.result] ?? a.result)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  )
}

function Sequence({ steps }: { steps: string[] }) {
  const h = 70 + steps.length * 54
  return (
    <svg className="ig-seq" viewBox={`0 0 760 ${h}`} role="img" aria-label="Sequence of the two-direction agent check">
      {[['PayOnce buyer #1488', 110], ['CIS-8004 registry', 380], ['Third-party agent', 650]].map(([l, x]) => (
        <g key={l as string}>
          <rect x={(x as number) - 95} y={8} width={190} height={36} rx={8} fill="#0b1220" />
          <text x={x as number} y={31} fill="#fff" fontSize="14" fontWeight="700" textAnchor="middle">{l}</text>
          <line x1={x as number} y1={44} x2={x as number} y2={h - 6} stroke="#0b1220" strokeDasharray="4 4" />
        </g>
      ))}
      {steps.map((s, i) => {
        const y = 80 + i * 54
        const fromThird = s.startsWith('Third-party')
        const both = s.startsWith('Both')
        const x1 = fromThird ? 650 : 110
        const x2 = both ? 650 : 380
        return (
          <g key={i}>
            <line x1={x1} y1={y} x2={x2} y2={y} stroke={both ? '#0b7a3b' : '#0a3fb5'} strokeWidth={3} markerEnd="url(#ig-arr)" />
            <text x={380} y={y - 8} fontSize="12" textAnchor="middle" fill="#0b1220">{s.length > 96 ? `${s.slice(0, 95)}…` : s}</text>
          </g>
        )
      })}
      <defs><marker id="ig-arr" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#0b1220" /></marker></defs>
    </svg>
  )
}

function Outside() {
  const q = useApi('/api/a2a/outside')
  const d: J = q.data
  return (
    <section className="ig-card">
      <h2>An agent PayOnce does not run</h2>
      <p>Source: <Src path="/api/a2a/outside" /> · no contact with its owner; everything is read from public records.</p>
      <Loading q={q} what="the newest badged third-party agent" />
      {d?.third_party ? (
        <>
          <dl className="ig-kv">
            <dt>Agent</dt><dd>#{d.third_party.token_id} · card on <code>{d.third_party.card_host}</code> · <Pill ok={d.third_party.badge?.valid}>badge {d.third_party.badge?.valid ? 'valid' : 'invalid'}</Pill></dd>
            <dt>Owner</dt><dd><code>{d.third_party.owner}</code></dd>
            {(d.third_party.not_ours ?? []).map((c: J) => <Fragment key={c.check}><dt>{c.check}</dt><dd><Pill ok={c.ok}>{c.ok ? 'yes' : 'no'}</Pill></dd></Fragment>)}
          </dl>
          <Sequence steps={d.sequence ?? []} />
          <div className="ig-grid">
            {(d.directions ?? []).map((dir: J) => (
              <div key={dir.who} className="ig-card" style={{ boxShadow: 'none' }}>
                <h3>{dir.who}</h3>
                <FiveChecks checks={dir.five_checks ?? []} />
                <p><strong>{dir.outcome}</strong></p>
              </div>
            ))}
          </div>
          {d.outside_account ? <p>An outside account (<code>{short(d.outside_account.account, 8)}</code>, not run by PayOnce) has also paid a PayOnce x402 route: <a href={d.outside_account.payment?.explorer} target="_blank" rel="noreferrer">transaction</a> · <a href={`/accountability/${d.outside_account.payment?.tx}`}>who did what</a>.</p> : null}
        </>
      ) : null}
    </section>
  )
}

function X402() {
  const q = useApi('/api/x402/compliance')
  const d: J = q.data
  return (
    <section className="ig-card">
      <h2>x402 v2 conformance, live</h2>
      <p>Source: <Src path="/api/x402/compliance" /> · tests: <code>{d?.tests ?? 'api/test/x402-nine-checks.test.mjs'}</code></p>
      <Loading q={q} what="both paid routes" />
      {d ? (
        <>
          <ul>{(d.routes ?? []).map((r: J) => <li key={r.name}><Pill ok={r.passed === r.total}>{r.passed}/{r.total}</Pill> {r.name}</li>)}</ul>
          <div className="ig-grid">
            <div>
              <h3>Facilitator checks ({(d.facilitator_checks ?? []).length})</h3>
              <ol>{(d.facilitator_checks ?? []).map((c: J) => <li key={c.n}>{c.check}<br /><small>{c.where} · test “{c.test}”</small></li>)}</ol>
            </div>
            <div>
              <h3>Sponsor safeguards ({(d.sponsor_safeguards ?? []).length})</h3>
              <ol>{(d.sponsor_safeguards ?? []).map((c: J) => <li key={c.n}>{c.safeguard}<br /><small>{c.where} · test “{c.test}”</small></li>)}</ol>
            </div>
          </div>
        </>
      ) : null}
    </section>
  )
}

const PROTECT = `import { protect } from 'payonce-check-payee/protect'

// Wrap any x402 client. Fail-closed: a payment goes out only after
// network, payTo, amount cap, registry agent and payee name all pass.
const safe = protect(x402Client, {
  network: 'testnet',          // required
  name: 'PayOnce Labs',        // the payee name you expect
  maxAmount: 100000n,          // base units
})
await safe.pay(paymentRequired) // throws PaymentRefused with checks[] otherwise`

const ACTION = `- uses: mohamedwael201193/payonce/packages/check-payee-action@main
  with:
    network: testnet
    payee: 42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB
    name: PayOnce Labs
    require-agent: true   # payee must be a badged CIS-8004 agent`

function Protect() {
  return (
    <section className="ig-card">
      <h2>Put the checks in front of any x402 client</h2>
      <div className="ig-grid">
        <div><h3>protect() wrapper</h3><pre className="ig-pre">{PROTECT}</pre></div>
        <div><h3>GitHub Action gate</h3><pre className="ig-pre">{ACTION}</pre><p>Live workflow: <a href="https://github.com/mohamedwael201193/payonce/blob/main/.github/workflows/protect-gate.yml" target="_blank" rel="noreferrer">protect-gate.yml</a></p></div>
      </div>
    </section>
  )
}

export function AuditPage() {
  useDocumentTitle('Live audit · PayOnce')
  return (
    <Shell title="Live audit" lead={<>Every PayOnce agent card, checked against Concordium’s official registry right now. Mainnet agent #5729 is read, never written.</>}>
      <Agents />
      <Outside />
      <X402 />
      <Protect />
    </Shell>
  )
}
