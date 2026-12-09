// /claim: a business proves its name from its own wallet (challenge-bound, legalName + country only),
// and anyone searches the whole registry for agents using the same or a similar name.
import { useState } from 'react'
import { useDocumentTitle } from '../app/hooks'
import { WalletProvider, useWallet } from '../wallet/WalletContext'
import { ConnectWallet } from '../wallet/WalletUI'
import { PayeeProof } from '../wallet/PayeeProof'
import { Loading, Pill, Shell, Src, explorer, short, useApi, type J } from './shared'

const EXAMPLE = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue'

function ClaimFlow() {
  const w = useWallet()
  const acct = w.session?.account ?? null
  return (
    <section className="ig-card">
      <h2>Claim your business name</h2>
      <ol className="ig-steps">
        <li><strong>1. Connect</strong> the Concordium wallet that holds your business identity.</li>
        <li><strong>2. Prove</strong>: PayOnce anchors a request on chain; its challenge binds the proof to this request, so it cannot be replayed. Your wallet reveals only <code>legalName</code> and <code>country</code>.</li>
        <li><strong>3. Done</strong>: the official verifier checks the proof and an audit record is anchored. Payers who check your account see the proven name.</li>
      </ol>
      <p className="ig-cost" data-testid="claim-cost"><strong>Cost: 0 CCD for the payee (sponsored).</strong> Three steps, nothing to buy first. Testnet business identities are labelled Test IDP (Business).</p>
      <p>Starting from scratch? The <a href="/app/guide?claim=1">company checklist</a> walks through getting a Test IDP (Business) identity first.</p>
      <ConnectWallet purpose="prove your business name" />
      {acct ? <div style={{ marginTop: 14 }}><PayeeProof account={acct} defaultKind="business" /></div> : null}
    </section>
  )
}

function Example() {
  const q = useApi(`/api/wallet/payee-proof/${EXAMPLE}`)
  const p: J = q.data?.proof
  return (
    <section className="ig-card">
      <h2>A business proof on file (testnet)</h2>
      <p>Source: <Src path={`/api/wallet/payee-proof/${EXAMPLE}`} /></p>
      <Loading q={q} what="the proof" />
      {p ? (
        <dl className="ig-kv">
          <dt>Account</dt><dd><code>{p.account}</code></dd>
          <dt>Kind</dt><dd><Pill ok>{p.kind}</Pill></dd>
          <dt>Revealed</dt><dd>legalName <code>{p.attributes?.legalName ?? p.name}</code> · country <code>{p.attributes?.legalCountry ?? '–'}</code></dd>
          <dt>Issuer</dt><dd><code>{p.issuer}</code> (Test IDP, Business)</dd>
          <dt>Request anchor</dt><dd>{p.vra_tx ? <a href={explorer('testnet', p.vra_tx)} target="_blank" rel="noreferrer"><code>{short(p.vra_tx, 10)}</code></a> : '–'}</dd>
          <dt>Audit anchor</dt><dd>{p.vaa_tx ? <a href={explorer('testnet', p.vaa_tx)} target="_blank" rel="noreferrer"><code>{short(p.vaa_tx, 10)}</code></a> : '–'}</dd>
        </dl>
      ) : null}
      <p>On testnet, Test IDP (Business) is the route Concordium recommends, and it issues the company details the applicant enters. The proof shows exactly what that identity provider issued.</p>
    </section>
  )
}

function Lookalikes() {
  const [name, setName] = useState('PayOnce Seller')
  const [net, setNet] = useState<'testnet' | 'mainnet'>('testnet')
  const [run, setRun] = useState<string | null>(`/api/registry/lookalikes?name=${encodeURIComponent('PayOnce Seller')}&network=testnet`)
  const q = useApi(run)
  const d: J = q.data
  return (
    <section className="ig-card">
      <h2>Who else uses this name?</h2>
      <p>Searches the whole CIS-8004 registry by name and shows every agent with the same or a similar name, with its owner and payment wallet. These are facts from the chain; you decide.</p>
      <form className="ig-form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) setRun(`/api/registry/lookalikes?name=${encodeURIComponent(name.trim())}&network=${net}`) }}>
        <label>Agent or business name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label style={{ flex: '0 1 180px' }}>Network<select value={net} onChange={(e) => setNet(e.target.value as 'testnet' | 'mainnet')}><option value="testnet">testnet</option><option value="mainnet">mainnet, read-only</option></select></label>
        <button className="ig-btn" type="submit">Search</button>
      </form>
      {run ? <p>Source: <Src path={run} /></p> : null}
      <Loading q={q} what="the registry" />
      {d ? (
        <>
          <p>Registry <code>{d.registry}</code>: {d.registry_total_agents} agents · {d.scanned} name matches read · <strong>{d.same_name_count} with the exact same name</strong></p>
          <div className="ig-scroll">
            <table className="ig-table">
              <thead><tr><th>Agent</th><th>Name on card</th><th>Same name</th><th>Owner</th><th>Payment wallet</th><th>Card hash</th><th>Run by PayOnce</th></tr></thead>
              <tbody>
                {(d.hits ?? []).map((h: J) => (
                  <tr key={h.token_id}>
                    <td>#{h.token_id} <small>{h.status}</small></td>
                    <td>{h.name_on_card}</td>
                    <td>{h.same_name ? 'yes' : `similar (${Math.round(h.similarity * 100)}%)`}</td>
                    <td><code>{short(h.owner)}</code></td>
                    <td><code>{short(h.agent_wallet)}</code></td>
                    <td>{h.card_hash_matches ? 'matches chain' : 'differs from chain'}</td>
                    <td>{h.operated_by_payonce ? 'yes' : 'no'}{h.token_id === 2086 && d.network === 'testnet' ? ' (demonstration impostor)' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  )
}

export function ClaimPage() {
  useDocumentTitle('Business claim · PayOnce')
  return (
    <Shell title="Prove the business behind the account" lead={<>A business proves its name from its own wallet with a challenge-bound proof. Anyone can then see every registry agent that uses the same name, and which account actually proved it.</>}>
      <WalletProvider><ClaimFlow /></WalletProvider>
      <Example />
      <Lookalikes />
    </Shell>
  )
}
