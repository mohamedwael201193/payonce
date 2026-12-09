// /controls: three separate controls for every PayOnce agent, read live. GET /api/controls?network=
import { useDocumentTitle } from '../app/hooks'
import { Controls, FiveChecks, Loading, Pill, Shell, Src, useApi, type J } from './shared'

function Net({ network }: { network: 'testnet' | 'mainnet' }) {
  const path = `/api/controls?network=${network}`
  const q = useApi(path)
  return (
    <section className="ig-card">
      <h2>{network === 'mainnet' ? 'Mainnet' : 'Testnet'}</h2>
      <p>Source: <Src path={path} /></p>
      <Loading q={q} what={`the ${network} registry`} />
      <div className="ig-grid ig-grid--wide">
        {(q.data?.agents ?? []).map((a: J) => (
          <div key={a.token_id} className="ig-card" style={{ boxShadow: 'none' }}>
            <h3>Agent #{a.token_id} · {a.role} {network === 'mainnet' ? <Pill ok={null}>mainnet</Pill> : null}</h3>
            <Controls controls={a.controls ?? []} />
            <details style={{ marginTop: 10 }}><summary><strong>Five registry checks</strong></summary><FiveChecks checks={a.five_checks ?? []} /></details>
          </div>
        ))}
      </div>
    </section>
  )
}

export function ControlsPage() {
  useDocumentTitle('Three controls · PayOnce')
  return (
    <Shell title="Three separate controls" lead={<>For every agent, three questions with three answers from three records: who owns its identity (the CIS-8004 owner), who controls its signing key (the CIS-8 key registry), and who receives its payments (the agent wallet). PayOnce reads all three before an agent pays or gets paid.</>}>
      <section className="ig-card">
        <div className="ig-scroll">
          <table className="ig-table">
            <thead><tr><th>Control</th><th>Record</th><th>Contract (testnet · mainnet)</th></tr></thead>
            <tbody>
              <tr><td>Owner of the identity</td><td>CIS-8004 <code>owner_account</code></td><td><code>&lt;12802,0&gt;</code> · <code>&lt;10082,0&gt;</code></td></tr>
              <tr><td>Signing key</td><td>CIS-8 <code>owner_of_key</code></td><td><code>&lt;12801,0&gt;</code> · <code>&lt;10081,0&gt;</code></td></tr>
              <tr><td>Payment wallet</td><td>CIS-8004 <code>agentWallet</code></td><td><code>&lt;12802,0&gt;</code> · <code>&lt;10082,0&gt;</code></td></tr>
            </tbody>
          </table>
        </div>
        <p>Agent #1714 shows all three apart: a business-owned agent, an external key bound in CIS-8, and a separate payment wallet. Key lookup: <Src path="/api/cis8/key?token=1714" /></p>
      </section>
      <Net network="testnet" />
      <Net network="mainnet" />
    </Shell>
  )
}
