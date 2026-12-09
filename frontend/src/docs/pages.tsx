// Docs pages. Facts come from README.md, docs/CPQR-1.md, docs/proof/* and the live API (4 Dec 2026).
import { PllMigration } from '../components/pq/PllMigration'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AgentFlow, AttackPlayground, CodeTabs, MerklePath, VaultLive, VopFlow, WotsChains } from '../components/pq'
import { ATTACKS, DEVMO, REPO, RELEASE, V1_HISTORY, VAULT, VAULT_MODULE } from './data'
import { API_URL, CHECK_PAYEE, CPQR_INTEGRATE, PQ_VERIFY } from './snippets'
import { C, Callout, Ext, H2, Inst, Table, Tx } from './ui'

export type Group = 'Start' | 'PayOnce app' | 'Protocol (CPQR-1)' | 'Reference'
export type DocPage = { slug: string; group: Group; title: string; nav?: string; lead: string; sections: Array<{ id: string; title: string }>; keywords: string; body: () => ReactNode }

const SCOPE = (
  <Callout tone="ok">
    <p><b>Scope, exactly.</b> PayOnce payment records are post-quantum signed (ML-DSA-65 and SLH-DSA), and the CPQR-1 release condition is a hash-based (SHA-256) signature checked on chain. Concordium accounts, transaction signatures and consensus are Concordium's own Ed25519; Concordium's PQC Attestation Layer covers the chain, and PayOnce's records are built to carry it as a second witness.</p>
  </Callout>
)
const API = (p: string) => <Ext href={`${API_URL}${p}`}><code>{p}</code></Ext>

export const PAGES: DocPage[] = [
  {
    slug: '', group: 'Start', title: 'Invoices can name anyone. PayOnce checks who’s behind the account. Post-quantum signed receipt.', nav: 'Overview',
    lead: 'It proves the account belongs to the name on the invoice. The record of who was paid, and why, stays verifiable after Q-day: post-quantum signed, anchored on Concordium.',
    sections: [{ id: 'built-on', title: 'Built on Concordium' }, { id: 'problem', title: 'The problem' }, { id: 'flow', title: 'The flow' }, { id: 'two-parts', title: 'Two parts' }, { id: 'scope', title: 'Scope' }, { id: 'next', title: 'Where to go next' }],
    keywords: 'story problem accountable agent three controls identity signing key payments payonce overview',
    body: () => (
      <>
        <H2 id="built-on">Built on Concordium</H2>
        <Table head={['Concordium component', 'How PayOnce uses it', 'Proof']} rows={[
          ['Concordium ID, Verify and Access', 'Payees prove their verified legal name from their own wallet with a Concordium identity proof (a company, or a person who chooses to reveal it); visitors prove 18+', <Tx h="1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3" />],
          ['Agent Registry and badge', 'Seven PayOnce agents with a valid badge (six on testnet <12802,0>, one on mainnet <10082,0>); the payment contract reads agentOf in the same transaction', <Tx h="15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc" />],
          ['Agent Registry MCP server', 'Badge checks and agent lookups through Concordium\'s own MCP server', <Ext href="https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9XawpXHMjTN5ocrA5a?network=testnet">badge check</Ext>],
          ['x402 payments', 'PayOnce sells check_payee over x402 and its buyer agent pays x402 sellers on a Match', <Tx h="e0af30e15bc128ca2ffee14c4c35eb2e6e2206669c42db7d20a1ad32c54cb51f" />],
          ['Sponsored transactions', 'Payers and agents send only the amount; PayOnce sponsors the fees', <Tx h="9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e" />],
          ['Protocol-Level Tokens', 'The same payee check on the EUDemo rail, payable id in the transfer memo', <Tx h="7ddeb8280c8e85dd42c2c691d1b308117d09cf0534cee7c02b18abb65a60eb8b" />],
          ['registerData anchors', 'Ledger heads (PVOH1) and PQ key fingerprints (PVOK1) anchored on chain', <Tx h="498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984" />],
        ]} />
        <H2 id="problem">The problem</H2>
        <p>An AI agent that pays has three separate controls: who owns its identity, who controls its signing key, and who receives its payments. Concordium puts it this way: <Ext href="https://x.com/i/status/2128120025957740802">“On Concordium, these don't have to be the same party”</Ext>. The Agent Registry and the account answer the first two. <b>PayOnce answers the third:</b> before money moves, the agent checks that the receiving account belongs to the name on the invoice, and it pays exactly once.</p>
        <p>An invoice can say “Acme ApS” and carry anyone's account. A wallet check proves that the agent controls a wallet. It does not prove who will receive the money. PayOnce checks that.</p>
        <H2 id="flow">The flow</H2>
        <AgentFlow />
        <H2 id="two-parts">Two parts, one product</H2>
        <div className="pd-cards">
          <Link className="pd-card" to="/docs/vop"><span className="pq-tag">PayOnce app</span><b>Verification of Payee for agents</b><span>Four verdicts from Concordium identity proofs and the payee book. Preview, spend caps, x402, 18+ gate, receipts.</span></Link>
          <Link className="pd-card" to="/protocol"><span className="pq-tag">Protocol</span><b>CPQR-1: Concordium PQ Release</b><span>A release condition: a hash-based post-quantum signature verified on chain, to a payee with a VoP Match. Moves to Protocol-Level Locks.</span></Link>
        </div>
        <H2 id="scope">Scope</H2>
        {SCOPE}
        <p>PayOnce's payment contract never holds funds: <C>pay_ccd</C> forwards in the same transaction. The CPQR-1 reference vault is a separate public challenge that holds a testnet bounty; in production CPQR runs as a release condition and moves to Protocol-Level Locks. PayOnce runs on Concordium testnet.</p>
        <H2 id="next">Where to go next</H2>
        <ul>
          <li><Link to="/docs/quickstart">Five-minute integration</Link>: add a payee check to your agent.</li>
          <li><Link to="/docs/break-the-vault">Break the Vault</Link>: 100 testnet CCD behind a post-quantum signature. Try the attacks live.</li>
          <li><Link to="/docs/api">API reference</Link> and <Link to="/docs/mcp">MCP tools</Link>.</li>
        </ul>
      </>
    ),
  },
  {
    slug: 'quickstart', group: 'Start', title: 'Five-minute integration',
    lead: 'Check the payee before your agent pays. Read-only: none of these sign or pay.',
    sections: [{ id: 'check', title: '1. Check a payee' }, { id: 'decide', title: '2. Decide' }, { id: 'preview', title: '3. Preview the payment' }, { id: 'verify', title: '4. Verify the record' }],
    keywords: 'quickstart install npx npm check-payee mcp config cursor claude integrate 5 minute',
    body: () => (
      <>
        <H2 id="check">1. Check a payee</H2>
        <p>Node 18+ for <C>payonce-check-payee</C>, Node 20+ for <C>payonce-pq-verify</C>. Concordium testnet.</p>
        <CodeTabs id="qs-check" tabs={CHECK_PAYEE} />
        <H2 id="decide">2. Decide on the verdict</H2>
        <Table head={['Verdict', 'API value', 'CLI exit', 'What the agent does']} rows={[
          ['Match', <C>MATCH</C>, '0', 'Pay once, to this account only'],
          ['Close match', <C>CLOSE_MATCH</C>, '2', 'A person signs an approval with the payer wallet first'],
          ['No match', <C>NO_MATCH</C>, '1', 'Do not pay'],
          ['Not possible', <C>UNVERIFIED</C>, '3', 'Do not pay; the chain refuses a payment (-36)'],
        ]} />
        <H2 id="preview">3. Preview the payment</H2>
        <p>{API(`/api/vop/preview?payee=${DEVMO}&name=devmo`)} returns the verdict plus node dry runs of what the v3 book would do. Its <C>decision</C> is <C>pay</C>, <C>pay_after_acknowledgment</C>, <C>person_decides</C>, <C>do_not_pay</C> or <C>retry</C>. See <Link to="/docs/preview">Preview before you pay</Link>.</p>
        <H2 id="verify">4. Verify the record, without trusting us</H2>
        <CodeTabs id="qs-pq" tabs={PQ_VERIFY} />
      </>
    ),
  },
  {
    slug: 'identity', group: 'PayOnce app', title: 'Identity and the Agent Registry',
    lead: 'The payee proves its legal name from its own Concordium wallet; agents carry the official registry badge.',
    sections: [{ id: 'name-proof', title: 'Name proof' }, { id: 'registry', title: 'Agent Registry' }, { id: 'census', title: 'Registry census' }],
    keywords: 'identity business test idp legalname legalcountry claim registry cis-8004 badge agentwallet agentof census 12802',
    body: () => (
      <>
        <H2 id="name-proof">Name proof from the payee's own wallet</H2>
        <p>Company proofs ask business identity providers only (on testnet: <b>Test IDP (Business)</b>, provider 2) and reveal <C>legalName</C> and <C>legalCountry</C>. The proof is checked by a keyless verifier that anyone can re-run. The payee then signs its own binding into the payee book.</p>
        <p>Live example: devmo (Test IDP (Business), EG) is bound as its own payee on the live book <Inst i={13172} /> by its own signature (<Tx h="1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3" />), and {API(`/api/check-payee?payee=${DEVMO}&legal_name=devmo`)} answers MATCH, payable, <C>standin: false</C>. A company starts at <Ext href="https://payonce-tau.vercel.app/claim">/claim</Ext>.</p>
        <H2 id="registry">On the official Agent Registry</H2>
        <p>Seven PayOnce agents hold a valid Concordium badge on the CIS-8004 registries (six on testnet <Inst i={12802} />, one on mainnet <Inst i={10082} />); each agentWallet is bound by that wallet's own signature.</p>
        <Table head={['Agent', 'Role', 'Badge check']} rows={[
          ['#1476', 'Seller', <Ext href="https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9XawpXHMjTN5ocrA5a?network=testnet">badge_valid</Ext>],
          ['#1488', 'Buyer agent', <Ext href="https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9Xp5bhbLsQrw7yTyph?network=testnet">badge_valid</Ext>],
          ['#1506', 'Seller 2', <Ext href="https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9Y9nGU4KaM7DBDXRgm?network=testnet">badge_valid</Ext>],
          ['#1554', 'check_payee service', <Ext href="https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9UE8M6sTcxSaorAr8W?network=testnet">badge_valid</Ext>],
        ]} />
        <p>Business-owned agent <b>#1714</b> is registered from the devmo account, which holds a Test IDP (Business) identity (register <Tx h="ffe7d1771206f288de9b3fa920b1875c26ae8a1befb154d3f92dbb777cede339" />). In devmo's paid run the contract read the registry (<C>agentOf</C>) in the same transaction as the payment (<Tx h="15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc" />).</p>
        <H2 id="census">Registry census</H2>
        <p>{API('/api/census')} is refreshed every 6 hours by GitHub. On 3 Dec 2026, 5 of 5,697 mainnet agents and 11 of 1,710 testnet agents met the preconditions of a payee check (valid badge, agentWallet set, business identity on the payee account). Live view: <Ext href="https://payonce-tau.vercel.app/app/proof/census">/app/proof/census</Ext>.</p>
      </>
    ),
  },
  {
    slug: 'vop', group: 'PayOnce app', title: 'Verification of Payee',
    lead: 'Before money moves, the agent checks that the receiving account belongs to the name on the invoice.',
    sections: [{ id: 'try', title: 'Try it live' }, { id: 'verdicts', title: 'Four verdicts' }, { id: 'books', title: 'Payee books (v3)' }, { id: 'proof', title: 'Proof' }],
    keywords: 'vop verification of payee match close match no match not possible unverified eu 2024/886 payee book 13172 13173 cooling-off acknowledge pay once',
    body: () => (
      <>
        <H2 id="try">Try it live</H2>
        <VopFlow />
        <H2 id="verdicts">Four verdicts</H2>
        <p>The four outcomes EU banks show under Regulation (EU) 2024/886, applied to agents.</p>
        <Table head={['Verdict', 'Meaning', 'Payable']} rows={[
          ['Match', 'The account belongs to the verified name on the invoice', 'Yes, once'],
          ['Close match', 'Nearly the same name (a typo, a lookalike)', 'Only after a wallet-signed approval'],
          ['No match', 'The account belongs to someone else', 'No'],
          ['Not possible', 'No name proof for this account', 'No; the book refuses (-36)'],
        ]} />
        <p>A Close match approval is signed by the payer's wallet over the payee, name, amount, verdict evidence hash, invoice hash and expiry (<C>POST /api/approvals/request</C>, <C>/api/approvals/:id/verify</C>), checked against the account keys on chain and chained into the verdict ledger.</p>
        <H2 id="books">Payee books (v3)</H2>
        <Table head={['Book', 'Contract', 'Cooling-off']} rows={[
          ['Live book', <Inst i={13172} />, '600 s'],
          ['Demo book (/demo)', <Inst i={13173} />, '90 s'],
        ]} />
        <p>Both run module <Ext href="https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946"><code>8641046e…</code></Ext>, a verifiable build shown as Verified on CCDExplorer. The chain enforces the payee's signature, the cooling-off, the book version, the buyer acknowledgment and pay-once; reject codes -28 … -36.</p>
        <H2 id="proof">Proof</H2>
        <ul>
          <li>Every attack in the live catalogue refused with the expected answer (live count): {API('/api/proof/attacks')}</li>
          <li>0 false MATCH in 1,060 impostor checks: {API('/api/proof/false-green')}</li>
          <li>Executed baselines: PayOnce 12/12 scenarios, 0 wrong-payee decisions in 36 executed baseline decisions (decision only, no payment sent).</li>
        </ul>
      </>
    ),
  },
  {
    slug: 'preview', group: 'PayOnce app', title: 'Preview before you pay',
    lead: 'The verdict plus what the contract would do, as node dry runs. Nothing signed, nothing sent.',
    sections: [{ id: 'request', title: 'Request' }, { id: 'decisions', title: 'Decisions' }, { id: 'mcp', title: 'As an MCP tool' }],
    keywords: 'preview dry run invokeinstance decision pay pay_after_acknowledgment person_decides do_not_pay retry preview_payment',
    body: () => (
      <>
        <H2 id="request">Request</H2>
        <p><C>GET /api/vop/preview?payee=&lt;account&gt;&amp;name=&lt;invoice payee name&gt;[&amp;payer=&lt;account&gt;][&amp;payable_id=&lt;id&gt;][&amp;delivery_hash=&lt;64 hex&gt;]</C></p>
        <p>It returns the check_payee verdict and runs <C>register_payable</C>, <C>acknowledge_payee</C> and, with <C>payable_id</C>, <C>pay_ccd</C> on the v3 demo book <Inst i={13173} /> as InvokeInstance dry runs on the current finalized state. Example: {API(`/api/vop/preview?payee=${DEVMO}&name=devmo`)}.</p>
        <H2 id="decisions">Decisions</H2>
        <Table head={['decision', 'When']} rows={[
          [<C>pay</C>, 'Match, and the contract dry run of this payment (payable_id given) would succeed'],
          [<C>pay_after_acknowledgment</C>, 'Match; the payer records an acknowledgment of this payee first (sponsored)'],
          [<C>person_decides</C>, 'Close match or Not possible: a person decides; Close match needs a signed approval'],
          [<C>do_not_pay</C>, 'No match, or a Match the contract would refuse'],
          [<C>retry</C>, 'The node did not answer a dry run; nothing was decided'],
        ]} />
        <H2 id="mcp">As an MCP tool</H2>
        <p>The same answer is the hosted MCP tool <C>preview_payment</C>. See <Link to="/docs/mcp">MCP tools</Link>.</p>
      </>
    ),
  },
  {
    slug: 'spend-caps', group: 'PayOnce app', title: 'Spend caps (signed mandate)',
    lead: 'The human sets the limits; the agent enforces them before it signs, and the seller checks them again.',
    sections: [{ id: 'mandate', title: 'The mandate' }, { id: 'enforce', title: 'Enforcement' }],
    keywords: 'spend mandate caps limit budget 0.1 ccd 1 ccd buyer agent 1488 anchored verify-mandate',
    body: () => (
      <>
        <H2 id="mandate">The mandate</H2>
        <p>The buyer account of agent #1488 signed a text: <b>0.1 CCD per purchase, 1 CCD total, until 12 Dec 2026</b>, and anchored it on chain from that account (<Tx h="20532cf4ef2ce8416f5c307510ac8893f9eadc1f9039a80d81653e98fa828a68" />).</p>
        <H2 id="enforce">Enforcement</H2>
        <p>The agent checks the mandate before it builds a payment: a 2 CCD buy is refused even with a person's approval. The x402 seller re-checks it. Endpoints: <C>GET /api/mandate</C>, <C>/api/mandate/:hash</C>, <C>/api/mandate/:hash/spend</C>. Verify from the repo: <C>node api/scripts/verify-mandate.mjs</C>.</p>
      </>
    ),
  },
  {
    slug: 'x402', group: 'PayOnce app', title: 'x402: pay and get paid',
    lead: 'PayOnce sells check_payee over x402 for 0.01 testnet CCD, and its buyer agent pays x402 sellers only on a Match.',
    sections: [{ id: 'sell', title: 'Paid checks' }, { id: 'gate', title: 'Two-way gate' }, { id: 'runs', title: 'Live runs' }, { id: 'buy', title: 'Buying from others' }],
    keywords: 'x402 402 payment paid check 0.01 ccd sponsored delivery read-back agent-check-payee sales buy probe',
    body: () => (
      <>
        <H2 id="sell">Paid checks</H2>
        <p><C>GET /api/x402/check-payee?payee=&lt;account&gt;&amp;name=&lt;name&gt;</C> answers 402 (0.01 CCD, fee sponsored), then the verdict after payment. Sales: {API('/api/x402/sales')}.</p>
        <H2 id="gate">Two-way gate</H2>
        <p><C>GET /api/x402/agent-check-payee</C> verifies the <b>buyer</b> before it settles: a registry agent, <C>agentWallet == payer</C>, a valid badge, and a signed spend mandate. A refused buyer gets 403 and is not charged.</p>
        <H2 id="runs">Live runs (4 Dec 2026)</H2>
        <Table head={['Run', 'Settlement', 'Delivered']} rows={[
          ['1: buyer #1488 → PayOnce', <Tx h="d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61" />, 'UNVERIFIED for the queried account (no name proof)'],
          ['2: buyer #1488 → devmo', <Tx h="e0af30e15bc128ca2ffee14c4c35eb2e6e2206669c42db7d20a1ad32c54cb51f" />, 'MATCH, via delivery read-back'],
        ]} />
        <p>Delivery read-back: <C>GET /api/x402/delivery?tx=&lt;hash&gt;&amp;payee=&lt;account&gt;&amp;name=&lt;name&gt;</C> reads the submitted transfer back from the chain and delivers once per payment; a repeat read returns the same recorded delivery.</p>
        <H2 id="buy">Buying from others</H2>
        <p>Read any seller's 402 for free and check its payTo: <C>npx payonce-check-payee x402 &lt;seller url&gt; --name "Seller"</C>, or the MCP tool <C>check_x402_seller</C>. Sellers run by other teams are listed at <C>/api/x402/sellers</C> and paid by a capped reference buyer on Match only.</p>
      </>
    ),
  },
  {
    slug: 'age', group: 'PayOnce app', title: '18+ gate',
    lead: 'An age proof from the visitor\'s own Concordium wallet, checked against the chain.',
    sections: [{ id: 'wallet', title: 'Visitor wallet' }, { id: 'hosted', title: 'Hosted prover' }],
    keywords: 'age 18+ proof gate wallet presentation verify-age zero knowledge',
    body: () => (
      <>
        <H2 id="wallet">Visitor wallet</H2>
        <p><C>POST /api/wallet/age-proof/request</C> then <C>POST /api/wallet/age-proof/verify</C> take a presentation from the visitor's own Concordium wallet and check it against the chain. Try it at <Ext href="https://payonce-tau.vercel.app/app/proof/age">/app/proof/age</Ext>.</p>
        <H2 id="hosted">Hosted prover</H2>
        <p>The hosted scoped prover uses one PayOnce testnet credential (<C>POST /api/age-proof/v1</C>, health at {API('/api/age-proof/health')}), for visitors without a wallet.</p>
      </>
    ),
  },
  {
    slug: 'pq-bridge', group: 'PayOnce app', title: 'PQ Bridge: records that last',
    lead: 'Every PayOnce payment gets a record signed with ML-DSA-65 and SLH-DSA, pinned to its Concordium blocks and kept for EU AI Act Art. 12.',
    sections: [{ id: 'receipts', title: 'Payment records' }, { id: 'anchors', title: 'On-chain anchors' }, { id: 'ledger', title: 'Verdict ledger' }, { id: 'verify', title: 'Verify it' }],
    keywords: 'pq bridge ml-dsa-65 fips 204 slh-dsa fips 205 pvopq2 pvok1 pvopb1 pvoxb1 pvopc1 pvoh1 pvor1 ledger repair art 12 retention q-day',
    body: () => (
      <>
        <H2 id="receipts">Payment records (PVOPQ2)</H2>
        <p>The record pins the <C>pay_ccd</C> block and the payee's own binding block, carries the verdict the agent acted on, is chained into the verdict ledger, and is signed with <b>ML-DSA-65</b> (NIST FIPS 204) and <b>SLH-DSA-SHA2-128f</b> (NIST FIPS 205). Receipts also carry an EU AI Act Art. 12 field list and are retained for at least 6 months; only the record's hash goes on chain. Latest: {API('/api/pq/receipts')}.</p>
        <Callout><p>This complements Concordium's PQC Attestation Layer (planned for January 2027), where validators sign post-quantum attestations of the chain. PayOnce records pin their Concordium blocks today, and the verifier adds those attestations as a second witness when they ship. Records and formats stay the same.</p></Callout>
        <H2 id="anchors">On-chain anchors</H2>
        <Table head={['Format', 'What it binds', 'Tx']} rows={[
          [<C>PVOK1</C>, 'PayOnce\'s ML-DSA and SLH-DSA key fingerprints', <Tx h="498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984" />],
          [<C>PVOPB1</C>, 'A payee\'s own ML-DSA-65 key, signed by that key and its Concordium wallet (devmo)', <Tx h="ead9f5826cf0ab8b424f2ac2ae52e6b30db521a0d5fb0f608c40eb146d2b9f19" />],
          [<C>PVOXB1</C>, 'An EVM or Solana address bound to the payee by both keys', <><Tx h="c92fb9522e67a5bae8f96f87db4234a1482ae02d4a9e505d5e457a045a65810d" label="EVM" /> · <Tx h="52a95f05c795b966bb67f216f697ca1d2d2fe0d537d70b04c1321b770bab81e7" label="Solana" /></>],
          [<C>PVOPC1</C>, 'Challenge-response: the payee holds the bound key now', <C>POST /api/pq/challenge</C>],
        ]} />
        <p>Agents can require it: <C>require_pq=1</C> on any check means no PQ binding, not payable. Transport is hybrid TLS <C>X25519MLKEM768</C> at both edges.</p>
        <H2 id="ledger">Verdict ledger and PVOR1</H2>
        <p>Every verdict and approval is hash-chained ({API('/api/vop/ledger/head')}, <C>/api/vop/ledger/verify</C>); the head is co-signed with both families and anchored with registerData <C>PVOH1</C>. A <C>PVOR1</C> chain_repair may attest one exact prev-link break, and is accepted only with both pinned PQ signatures and a finalized matching anchor. The published repair at seq 8120 attests the prev-link at seq 7714 (<Tx h="faad4acc0d15066e93baa9ffcc6b562b7d55f5cd3ad83c35bbf075d0eefd88f6" />). Appends use compare-and-set, so two instances write one chain.</p>
        <H2 id="verify">Verify it</H2>
        <CodeTabs id="pqb" tabs={PQ_VERIFY} />
        {SCOPE}
      </>
    ),
  },
  // ---------------- Protocol (CPQR-1) ----------------
  {
    slug: 'cpqr', group: 'Protocol (CPQR-1)', title: 'CPQR-1: Concordium PQ Release',
    lead: 'A release condition for Concordium: a testnet contract that holds a small test balance and releases it only for a hash-based post-quantum signature verified on chain, to a payee with a VoP Match. Never on the payment path.',
    sections: [{ id: 'what', title: 'What it does' }, { id: 'flow', title: 'Roles and flow' }, { id: 'pll', title: 'Protocol-Level Locks' }, { id: 'deployment', title: 'Reference vault' }, { id: 'cost', title: 'Cost' }, { id: 'standards', title: 'Standards' }],
    keywords: 'cpqr cpqr-1 cpqr-1.1 concordium pq release vault 13231 13228 wots+ merkle xmss register lock release rotate recovery network id attempt_release cost energy nrg eur',
    body: () => (
      <>
        <H2 id="what">What it does</H2>
        <p>The CPQR-1 reference vault is a release-condition contract that holds a small test balance on testnet. A release checks a WOTS+ signature (w=16, SHA-256, under a Merkle tree of one-time keys) over the network (genesis hash), vault, lock, seller, payee, amount and payable reference, from the lock owner's registered PQ key. A valid signature always consumes its one-time key, even when a later check refuses the release, and the last key of every tree is kept for rotation. For any payee other than the owner, the payee also needs a recorded VoP Match on the PayOnce book. There is no admin key, no upgrade path and no classical withdrawal entrypoint.</p>
        <H2 id="flow">Roles and flow</H2>
        <ol className="pd-steps">
          <li><b>keygen</b>: 2^h one-time WOTS+ keys → one Merkle root, plus a committed next key. The secret stays in the owner's key file.</li>
          <li><b>register_pq_key</b>: root, seed, height, alg, plus a proof of possession signed by one-time key 0.</li>
          <li><b>lock</b> (payable): CCD and a 32-byte payable_ref → lock_id.</li>
          <li><b>release</b>: a ReleaseParam signed by the next unused one-time key → CCD to the payee. The signature is checked and its key spent first; the lock and the VoP Match are checked after.</li>
          <li><b>rotate</b>: signed by the current key (the reserved last key works too) and the committed next key; a root is never reused.</li>
          <li><b>begin / finish_recovery</b>: if the key is lost, reveal the committed next key and wait out a time lock; the current key can cancel. Recovery bumps the key epoch.</li>
        </ol>
        <p>Anyone may call <C>attempt_release</C>: a refusal is recorded on chain (a counter and a <C>Refused</C> event) instead of reverting. <C>release</C> is the strict form.</p>
        <H2 id="pll">Migration to Protocol-Level Locks</H2>
        <p>On Concordium's roadmap, Protocol-Level Locks keep a Protocol-Level Token in the owner's account while it is earmarked for a recipient: Simple locks in January 2027, Enhanced locks in March 2027, where every lock function is authorized by a smart contract that returns true or false. Locks hold PLTs, not CCD.</p>
        <p>CPQR-1's check is that true-or-false contract: the post-quantum signature over the exact release plus the VoP Match. In production the funds sit in a lock on a PLT (for example EUDemo) in the owner's account, and the CPQR verdict decides the release. The contract never needs to hold them.</p>
        <PllMigration />
        <H2 id="deployment">Reference vault (public break-it challenge)</H2>
        <p>Until locks ship, the reference vault shows the same check end to end on testnet. It holds a testnet bounty for anyone who can release it without the owner's key.</p>
        <VaultLive compact />
        <p>CPQR-1.1 module <C>{VAULT_MODULE.slice(0, 16)}…</C> (<C>cpqr_v1_1</C>), verifiable build. First release: <Tx h={RELEASE.tx} /> (1 CCD to devmo from lock {RELEASE.lockId}, one-time key {RELEASE.leaf}). The first module <C>{V1_HISTORY.vault}</C> stays on chain as v1 history.</p>
        <H2 id="cost">Cost</H2>
        <Table head={['Operation', 'Energy (NRG)']} rows={[
          ['WOTS+ h=10 verify alone', '4,348 – 4,956'],
          ['Full release on testnet, CPQR-1.1 (VoP cross-calls + verify + transfer)', '7,660'],
          ['register_pq_key with proof of possession and next-key commitment', '5,602'],
        ]} />
        <p>Concordium prices energy in euros (€0.00002 per NRG), so a full release costs about <b>€0.15</b> (estimate from 7,660 NRG), the same as about 15 simple transfers. With sponsored transactions the payee and the agent pay nothing.</p>
        <H2 id="standards">Standards</H2>
        <ul>
          <li><Ext href="https://www.rfc-editor.org/rfc/rfc8391">RFC 8391 (XMSS)</Ext>: WOTS+ under a Merkle tree, strictly sequential leaves.</li>
          <li><Ext href="https://csrc.nist.gov/pubs/fips/205/final">NIST FIPS 205 (SLH-DSA)</Ext>: seeded tweakable hash with typed addresses.</li>
          <li><Ext href="https://csrc.nist.gov/pubs/fips/180-4/upd1/final">NIST FIPS 180-4</Ext>: SHA-256, the only hash in the release path.</li>
          <li><Ext href="https://csrc.nist.gov/pubs/sp/800/208/final">NIST SP 800-208</Ext>: stateful signer rules.</li>
        </ul>
        <p>Full spec: <Ext href={`${REPO}/blob/main/docs/CPQR-1.md`}>docs/CPQR-1.md</Ext>.</p>
      </>
    ),
  },
  {
    slug: 'cpqr-signatures', group: 'Protocol (CPQR-1)', title: 'Signatures and the tree',
    lead: 'How one release signature is made and checked. Both figures compute real SHA-256 in your browser with the spec\'s public test key.',
    sections: [{ id: 'wots', title: 'WOTS+ chains' }, { id: 'merkle', title: 'Merkle path' }, { id: 'params', title: 'Parameters' }, { id: 'digest', title: 'What is signed' }],
    keywords: 'wots+ winternitz chain digit checksum merkle auth path root leaf adrs tweakable hash domain separation digest release param 2548 bytes',
    body: () => (
      <>
        <H2 id="wots">WOTS+ chains</H2>
        <p>The digest is cut into 64 four-bit digits plus a 3-digit checksum. For each of the 67 chains the signer hashes its secret forward as many times as the digit says; the verifier hashes the rest of the way to 15 and must land on the public key.</p>
        <WotsChains />
        <H2 id="merkle">Merkle path</H2>
        <p>The 67 public-key values compress into one leaf hash; the leaf and its sibling hashes fold up to the root the owner registered on chain.</p>
        <MerklePath />
        <H2 id="params">Parameters (alg 1)</H2>
        <Table head={['Parameter', 'Value']} rows={[
          ['hash', 'SHA-256, n = 32 bytes'], ['Winternitz w', '16 (4-bit digits)'], ['chains', 'len1 = 64, len2 = 3, len = 67'],
          ['signature', '67 × 32 = 2,144 bytes'], ['tree height', '1..20 (live vault key: 10, 1,024 releases)'], ['ReleaseParam at height 10', '2,548 bytes'],
        ]} />
        <p>Every hash call is keyed by the public seed and a 16-byte address (<C>kind ‖ 0x000000 ‖ a ‖ b ‖ c</C>), which blocks multi-target attacks across chains, leaves and keys.</p>
        <H2 id="digest">What is signed</H2>
        <p><C>release digest = SHA256(“Concordium/CPQR1/release” ‖ vault ‖ owner ‖ root ‖ leaf ‖ lock_id ‖ seller ‖ payee ‖ amount ‖ payable_ref)</C>. The digest binds the contract instance, the owner and root, the one-time key number, the lock, both parties, the amount and the payable reference. Separate 24-byte tags for release, rotate and key proof mean a signature for one purpose never verifies for another.</p>
      </>
    ),
  },
  {
    slug: 'cpqr-rules', group: 'Protocol (CPQR-1)', title: 'Contract rules and errors',
    lead: 'The order the contract checks a release in, and what answers each attack.',
    sections: [{ id: 'order', title: 'Check order' }, { id: 'threats', title: 'Attacks and answers' }, { id: 'signer', title: 'Signer rules' }],
    keywords: 'rules order error codes -8 locknotopen -9 leafused -10 leafoutoforder -13 badsignature -15 payeenotinbook -19 vopnotmatch threat model replay',
    body: () => (
      <>
        <H2 id="order">Check order (refuse at the first failure)</H2>
        <ol>
          <li>Lock exists and is open (<C>-7</C>, <C>-8</C>); owner has a key (<C>-5</C>); keys left (<C>-11</C>).</li>
          <li>One-time key not spent (<C>-9</C>) and equal to the next unused key (<C>-10</C>); signature shape (<C>-12</C>).</li>
          <li>VoP gate when payee ≠ owner: book readable (<C>-14</C>), payee in book (<C>-15</C>), Bound (<C>-16</C>), matured (<C>-17</C>), owner's acknowledgment (<C>-18</C>) for the current version (<C>-20</C>) with verdict Match (<C>-19</C>).</li>
          <li>WOTS+ and Merkle verify (<C>-13</C>).</li>
        </ol>
        <p>Every refusable condition is checked before the signature, so a valid one-time signature is never consumed by a release that would fail for another reason. A refund (payee = owner) skips the VoP gate and still needs the PQ signature.</p>
        <H2 id="threats">Attacks and answers</H2>
        <Table head={['Attacker tries', 'Answer']} rows={[
          ['Forge signatures with a quantum computer', 'No elliptic-curve or RSA math in the release path; SHA-256 keeps about 128-bit security against Grover'],
          ['Replay a published release', 'Lock no longer open (-8), key spent (-9)'],
          ['Re-aim a signature at another lock, payee or amount', 'All are inside the digest (-13)'],
          ['Pick another one-time key', 'Keys are strictly sequential (-9, -10)'],
          ['Replay across vaults or keys', 'Vault address, owner and root are in the digest'],
          ['Register someone else\'s root', 'Proof of possession bound to vault and owner; roots are single-use (-24, -26)'],
          ['Pay an unverified payee with a valid signature', 'VoP gate: Bound, matured, Match acknowledged by the owner'],
          ['Steal the owner\'s Ed25519 account key', 'Cannot release: every release needs the PQ key'],
        ]} />
        <H2 id="signer">Signer rules</H2>
        <p>The signer advances and saves <C>next_leaf</C> before it returns any signature. One key file per owner and vault; never restore an older copy; back it up after each signature; rotate before <C>next_leaf</C> reaches 2^h.</p>
      </>
    ),
  },
  {
    slug: 'break-the-vault', group: 'Protocol (CPQR-1)', title: 'Break the Vault',
    lead: 'The CPQR-1.1 reference vault is a public break-it challenge: a testnet bounty in lock 0 behind a post-quantum signature. Send the attacks yourself.',
    sections: [{ id: 'vault', title: 'The vault, live' }, { id: 'playground', title: 'Send an attack' }, { id: 'onchain', title: 'Attacks sent on chain' }, { id: 'rules', title: 'Challenge rules' }],
    keywords: 'break the vault challenge bounty attack playground 100 ccd lock 0 refused attempts replay payee swap forged signature reserved last key',
    body: () => (
      <>
        <H2 id="vault">The vault, live</H2>
        <VaultLive />
        <H2 id="playground">Send an attack</H2>
        <AttackPlayground />
        <H2 id="onchain">Attacks sent on chain</H2>
        <Table head={['Attack', 'Refused with', 'Tx']} rows={ATTACKS.map((a) => [a.kind.replace(/_/g, ' '), <C>{`${a.expected_code} ${a.expected}`}</C>, <Tx h={a.tx} />])} />
        <H2 id="rules">Challenge rules</H2>
        <p>Release the testnet bounty in lock 0 of <C>{VAULT}</C> (CPQR-1.1) without the owner's post-quantum key. Every attempt through <C>attempt_release</C> is counted on chain. Rules: <Ext href={`${REPO}/blob/main/docs/challenge/BREAK_THE_VAULT.md`}>BREAK_THE_VAULT.md</Ext>.</p>
      </>
    ),
  },
  {
    slug: 'cpqr-integrate', group: 'Protocol (CPQR-1)', title: 'Integrate CPQR-1',
    lead: 'Generate a key, register it, lock CCD, release with a post-quantum signature. Signing is local; nothing is sent for you.',
    sections: [{ id: 'steps', title: 'Steps' }, { id: 'code', title: 'Code' }],
    keywords: 'integrate cpqr keygen register sign verify status signrelease verifyrelease concordiumpqrelease sdk 5 minute',
    body: () => (
      <>
        <H2 id="steps">Steps</H2>
        <ol className="pd-steps">
          <li>Create a key file with <C>cpqr keygen</C> and keep it out of any repo.</li>
          <li>Build the <C>register_pq_key</C> parameter and send it from the owner account.</li>
          <li>Send <C>lock</C> with the CCD and a 32-byte payable reference.</li>
          <li>Sign the release with <C>cpqr sign</C> (it cross-checks the contract's <C>release_digest</C> view for the PayOnce vault) and send <C>release</C> from any account.</li>
        </ol>
        <H2 id="code">Code</H2>
        <CodeTabs id="cpqr-int" tabs={CPQR_INTEGRATE} />
      </>
    ),
  },
  // ---------------- Reference ----------------
  {
    slug: 'sdk', group: 'Reference', title: 'SDK: payonce-pq-verify',
    lead: 'A CLI, a library and a stdio MCP server. All crypto runs locally.',
    sections: [{ id: 'install', title: 'Install' }, { id: 'commands', title: 'Commands' }, { id: 'library', title: 'Library' }],
    keywords: 'sdk npm payonce-pq-verify cli receipt binding head ledger xchain cpqr library exports',
    body: () => (
      <>
        <H2 id="install">Install</H2>
        <p><C>npm i payonce-pq-verify</C> (Node 20+) or run with <C>npx</C>. Package: <Ext href="https://www.npmjs.com/package/payonce-pq-verify">npmjs.com/package/payonce-pq-verify</Ext>.</p>
        <H2 id="commands">Commands</H2>
        <Table head={['Command', 'Checks']} rows={[
          [<C>receipt [--tx &lt;payment tx&gt;] [--q-day] [--tamper]</C>, 'A PVOPQ2 payment record: 11 checks'],
          [<C>binding &lt;account&gt;</C>, 'A payee\'s PVOPB1 key binding: 6 checks'],
          [<C>head</C>, 'Both ledger-head signatures and the PVOK1 anchor: 5 checks'],
          [<C>ledger</C>, 'The hash-chained verdict ledger, including PVOR1 repairs'],
          [<C>xchain &lt;account&gt; [evm|solana]</C>, 'A PVOXB1 cross-chain address binding'],
          [<C>cpqr keygen|register|sign|verify|status</C>, 'CPQR-1 signer and verifier'],
        ]} />
        <CodeTabs id="sdk-cli" tabs={PQ_VERIFY.slice(0, 1)} />
        <H2 id="library">Library</H2>
        <p>Exports <C>.</C> (with <C>concordiumPqRelease</C>), <C>./cpqr</C>, <C>./cpqr-tools</C> and <C>./mcp</C>. The CPQR-1 module exposes <C>keygen</C>, <C>saveKey</C>, <C>signRegister</C>, <C>signRelease</C>, <C>signRotate</C>, <C>verifyRelease</C>, <C>releaseDigest</C>, <C>verify</C> and the encoders, byte-for-byte with the contract and checked against the spec's test vectors.</p>
      </>
    ),
  },
  {
    slug: 'mcp', group: 'Reference', title: 'MCP tools',
    lead: 'A hosted server for payee checks and payments, and a local server for post-quantum verification and CPQR-1.',
    sections: [{ id: 'hosted', title: 'Hosted (payonce)' }, { id: 'local', title: 'Local (payonce-pq-mcp)' }, { id: 'config', title: 'Config' }],
    keywords: 'mcp tools check_payee preview_payment check_x402_seller get_payee_card verify_pq_receipt verify_pq_binding list_payables check_payable receipt concordium_pq_keygen concordium_pq_sign_release concordium_pq_verify_release concordium_pq_vault_status a2a',
    body: () => (
      <>
        <H2 id="hosted">Hosted: {API_URL}/mcp</H2>
        <Table head={['Tool', 'What it does']} rows={[
          [<C>check_payee</C>, 'Verification of Payee for the account and the invoice name'],
          [<C>preview_payment</C>, 'Verdict plus contract dry runs; nothing signed'],
          [<C>check_x402_seller</C>, 'Read a seller\'s 402 without paying, then check its payTo'],
          [<C>get_payee_card</C>, 'Public payee card: proven name, book status'],
          [<C>list_payables</C>, 'Payables on the registry (read-only)'],
          [<C>check_payable</C>, 'Full verdict on one payable before paying'],
          [<C>receipt</C>, 'Receipt for a paid payable, with the Art. 12 record'],
          [<C>verify_pq_receipt</C>, 'Verify a PVOPQ2 payment record'],
          [<C>verify_pq_binding</C>, 'Check a payee\'s PVOPB1 binding'],
        ]} />
        <p>Agent-to-agent: <C>POST {API_URL}/a2a</C> (JSON-RPC <C>message/send</C>, card at <C>/.well-known/agent.json</C>).</p>
        <H2 id="local">Local: payonce-pq-mcp (stdio)</H2>
        <Table head={['Tool', 'What it does']} rows={[
          [<C>verify_pq_receipt</C>, 'ML-DSA-65 + SLH-DSA record, ledger entry, blocks re-read from chain'],
          [<C>verify_pq_binding</C>, 'PVOPB1 proof of possession and its anchor'],
          [<C>verify_pq_ledger_head</C>, 'Ledger-head co-signatures and the PVOK1 anchor'],
          [<C>verify_pq_ledger</C>, 'The hash chain, PVOR1 repairs included'],
          [<C>verify_xchain</C>, 'PVOXB1 cross-chain binding'],
          [<C>concordium_pq_keygen</C>, 'New CPQR-1 key file (mode 600, never overwrites)'],
          [<C>concordium_pq_sign_register</C>, 'register_pq_key parameter with proof of possession'],
          [<C>concordium_pq_sign_release</C>, 'ReleaseParam from the next unused one-time key'],
          [<C>concordium_pq_verify_release</C>, 'Verify a ReleaseParam locally or against the chain'],
          [<C>concordium_pq_vault_status</C>, 'Live state of the reference vault'],
        ]} />
        <H2 id="config">Config</H2>
        <CodeTabs id="mcp-cfg" tabs={[CHECK_PAYEE[3], PQ_VERIFY[1]]} />
      </>
    ),
  },
  {
    slug: 'api', group: 'Reference', title: 'API reference',
    lead: `Base URL ${API_URL}. JSON over HTTPS, CORS open. Testnet.`,
    sections: [{ id: 'payee', title: 'Payee checks' }, { id: 'pay', title: 'Payments and x402' }, { id: 'pq', title: 'PQ Bridge' }, { id: 'cpqr', title: 'CPQR-1' }, { id: 'proof', title: 'Proof and status' }, { id: 'errors', title: 'Errors' }],
    keywords: 'api reference endpoints rest http get post vop check preview ledger x402 cpqr pq receipts status health config census',
    body: () => (
      <>
        <H2 id="payee">Payee checks</H2>
        <Table head={['Endpoint', 'Purpose']} rows={[
          [<C>GET /api/check-payee?payee=&amp;legal_name=[&amp;require_pq=1]</C>, 'Verdict for an account and a name'],
          [<C>GET /api/vop/check?seller=&amp;payee=&amp;name=</C>, 'Full VoP check against the payee book'],
          [<C>GET /api/vop/preview?payee=&amp;name=…</C>, 'Verdict plus contract dry runs'],
          [<C>GET /api/p/:account</C>, 'Public payee card (also /badge.svg, /check)'],
          [<C>GET /api/badge/:account.svg</C>, 'Embeddable badge'],
          [<C>POST /api/approvals/request</C>, 'Start a wallet-signed Close match approval'],
          [<C>POST /api/approvals/:id/verify</C>, 'Verify the signed approval'],
          [<C>GET /api/vop/config</C>, 'Books, network, explorer'],
        ]} />
        <H2 id="pay">Payments and x402</H2>
        <Table head={['Endpoint', 'Purpose']} rows={[
          [<C>GET /api/x402/check-payee</C>, 'Paid check: 402, then the verdict'],
          [<C>GET /api/x402/agent-check-payee</C>, 'Agents-only paid check with the buyer gate'],
          [<C>GET /api/x402/delivery?tx=&amp;payee=&amp;name=</C>, 'Delivery read-back for a confirmed payment'],
          [<C>GET /api/x402/sales</C>, 'Sales of the paid check'],
          [<C>GET /api/x402/sellers</C>, 'x402 sellers run by other teams'],
          [<C>POST /api/x402/probe</C>, 'Read a seller\'s 402 without paying'],
          [<C>GET /api/mandate</C>, 'The buyer agent\'s signed spend mandate'],
          [<C>GET /api/payables/:id/receipt</C>, 'Receipt for a paid payable'],
          [<C>POST /api/delivery-ref</C>, 'Payer-signed delivery reference, appended to the ledger'],
          [<C>GET /api/fees</C>, 'Measured fees'],
        ]} />
        <H2 id="pq">PQ Bridge</H2>
        <Table head={['Endpoint', 'Purpose']} rows={[
          [<C>GET /api/pq/key</C>, 'PayOnce\'s ML-DSA-65 and SLH-DSA public keys'],
          [<C>GET /api/pq/receipts</C>, 'Latest 25 payment records'],
          [<C>GET /api/pq/receipt/:tx</C>, 'One PVOPQ2 record'],
          [<C>GET /api/pq/payee/:account</C>, 'A payee\'s PVOPB1 binding'],
          [<C>POST /api/pq/challenge</C>, 'PVOPC1 challenge to the bound key'],
          [<C>GET /api/vop/ledger</C>, 'The verdict ledger (also /head, /verify)'],
          [<C>GET /api/xchain/payee/:account</C>, 'PVOXB1 bindings'],
        ]} />
        <H2 id="cpqr">CPQR-1</H2>
        <Table head={['Endpoint', 'Purpose']} rows={[
          [<C>GET /api/cpqr</C>, 'Protocol and deployment summary'],
          [<C>GET /api/cpqr/vault</C>, 'Live vault state from the node'],
          [<C>GET /api/cpqr/attempts</C>, 'Refused and released events'],
          [<C>GET /api/cpqr/digest?lock_id=&amp;seller=&amp;payee=&amp;leaf=</C>, 'The digest a signer signs, cross-checked with the contract'],
          [<C>POST /api/cpqr/verify {'{'}param_hex, lock_id?{'}'}</C>, 'Verify a ReleaseParam; no signing, no transaction'],
        ]} />
        <H2 id="proof">Proof and status</H2>
        <Table head={['Endpoint', 'Purpose']} rows={[
          [<C>GET /api/proof/attacks</C>, 'Live attack catalogue (?fresh=1 re-runs)'],
          [<C>GET /api/proof/false-green</C>, 'Impostor benchmark'],
          [<C>GET /api/census</C>, 'Agent Registry census'],
          [<C>GET /api/status</C>, 'Service status'],
          [<C>GET /api/health</C>, 'Health'],
        ]} />
        <H2 id="errors">Errors</H2>
        <p>Errors are JSON: <C>{'{ "error": { "code", "layer", "message", "retryable" } }'}</C>. An answer with <C>"retryable": true</C> can be asked again a moment later.</p>
      </>
    ),
  },
  {
    slug: 'faq', group: 'Reference', title: 'FAQ',
    lead: 'Short answers, each with where to check it.',
    sections: [{ id: 'q', title: 'Questions' }],
    keywords: 'faq questions custody mainnet post-quantum cost key lost',
    body: () => (
      <>
        <H2 id="q">Questions</H2>
        <h3>Does PayOnce hold my money?</h3>
        <p>No. PayOnce's payment contract never holds funds: <C>pay_ccd</C> forwards in the same transaction. The CPQR-1 reference vault is a separate public break-it challenge with a testnet bounty; in production CPQR runs as a release condition on a Protocol-Level Lock.</p>
        <h3>What exactly is post-quantum?</h3>
        <p>PayOnce's payment records (ML-DSA-65 and SLH-DSA) and the CPQR-1 release condition (SHA-256 hash-based signatures checked on chain). Concordium accounts still sign with Ed25519; Concordium's PQC Attestation Layer (planned January 2027) covers the chain, and PayOnce adds it as a second witness.</p>
        <h3>Why one-time keys?</h3>
        <p>WOTS+ is the most conservative post-quantum choice: it rests only on SHA-256. Each one-time key signs once; the tree gives 1,024 releases per key at height 10, and rotation moves to a new tree.</p>
        <h3>What does a release cost?</h3>
        <p>7,660 NRG, about €0.15 (estimate; Concordium prices energy at €0.00002 per NRG). See <Link to="/docs/cpqr#cost">Cost</Link>.</p>
        <h3>Does it work on mainnet?</h3>
        <p>Yes. PayOnce runs on mainnet and testnet with one switch. Mainnet has the payee book <C>&lt;10115,0&gt;</C>, agent #5729, the live identity check (<C>network=mainnet</C>), the registry-checked co-signer and the history root anchored on mainnet. The full payment flow, receipts and the 41 attacks run on testnet.</p>
        <h3>How do I re-run the proof?</h3>
        <p>Every public claim is re-checked by GitHub every 6 hours (<C>node tools/census/check-live.mjs</C>). For the PQ records: <C>npx payonce-pq-verify receipt</C>.</p>
      </>
    ),
  },
]

export const GROUPS: Group[] = ['Start', 'PayOnce app', 'Protocol (CPQR-1)', 'Reference']
export const pageBySlug = (slug: string) => PAGES.find((p) => p.slug === slug)
