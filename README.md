<p align="center">
  <img src="docs/assets/banner.png" alt="PayOnce: pay the name on the invoice, exactly once. Mainnet live. Pays once, repeats refused on-chain. Post-quantum signed." width="100%">
</p>

### PayOnce checks that the account you're paying belongs to the name on the invoice — and pays it exactly once.

**Concordium's badge tells you someone stands behind an agent. PayOnce tells you whether that someone is the name on the invoice.**

**Every decision leaves a post-quantum signed record** (ML-DSA-65 + SLH-DSA, NIST FIPS 204/205), in step with Concordium's PQC roadmap. The signatures keep the proof of each payment decision verifiable for years: PayOnce signs the evidence (records, roots, keys) while Concordium's account layer stays Concordium's, and Concordium's PQC Attestation Layer (January 2027) is the second witness PayOnce is built to take.

**Concordium ID zero-knowledge proofs on every identity step:** payees prove their legal name (`legalName`) and country (`legalCountry`) from their own business identity through Verify and Access; visitors prove 18+ with `AttributeInRange` on their date of birth, and EU nationality with `AttributeInSet` over the EU-27 set, without revealing the date of birth or the nationality. Every request (VRA) and audit record (VAA) is anchored on chain ([section 3](#3-concordium-id-zero-knowledge-proofs-on-every-identity-step)).

**Built on by the ecosystem: Agent OS Protocol integrates PayOnce.** In v3.2.0 (10 Dec 2026), Agent OS Protocol, a project featured by @Concordium, wired PayOnce's live Verification of Payee check and non-custodial builders for our Payee Books into its SDK, and verified it live against our API and testnet book ([section 4](#4-built-on-payonce-agent-os-protocol-integration)).

| Proof | Open it |
| --- | --- |
| ▶ **Try it: no wallet, seconds** | [payonce-tau.vercel.app/try](https://payonce-tau.vercel.app/try) |
| ▶ **Live run: real transactions** | [payonce-tau.vercel.app/demo](https://payonce-tau.vercel.app/demo) |
| ✅ **A Match payment** (testnet) | [`9017c75b…`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e) |
| ⛔ **Impostor refused** (testnet, `PayeeNotMature`, -29) | [`6bfe195c…`](https://ccdexplorer.io/testnet/transaction/6bfe195c14a8d82295b4a127fb3ab634a27761ce92f7f12aee063b9ff0654ced) |
| 🔁 **Second payment refused on-chain** (testnet, `WrongStatus`, -5) | [`d91e7611…`](https://ccdexplorer.io/testnet/transaction/d91e7611d894d88092d600e97c83e3c9c08cc9d94a8ca0e423348b92f9ccb021) |
| 🟧 **Mainnet: a payment from a separate account** | [`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3) on book [`<10115,0>`](https://ccdexplorer.io/mainnet/instance/10115/0), agent #5729 Active |
| 🪪 **Zero-knowledge identity proofs (Concordium ID, Verify and Access)** | 18+ age proof, `AttributeInRange` on `dob`: VRA [`e6aef7b7…`](https://ccdexplorer.io/testnet/transaction/e6aef7b7ff3c7f0f44e746b0d0a291a0a33e71e27fa94a343e125bc72b34224e) · VAA [`d09eba87…`](https://ccdexplorer.io/testnet/transaction/d09eba87bcd7ff8a1f1ad8ac7e1d40eb53fa4ab0c008b2c4b000d161e13145a2) · 18+ and EU-27 nationality, `AttributeInSet`: VRA [`066618a0…`](https://ccdexplorer.io/testnet/transaction/066618a0f8be6a8d869a921305caa67430a4e3d2c16ace2ccae46d5fe5918a73) · VAA [`7c0b3b47…`](https://ccdexplorer.io/testnet/transaction/7c0b3b47bb51f8d4cbdec66a4efd29d6d7b0d5f86f7664dfec5a72b15e2d1c7a) |
| 🪪 **Legal-name proof and Close-match consent (Verify and Access)** | Payee name proof, `legalName` + `legalCountry`: VRA [`8034227e…`](https://ccdexplorer.io/testnet/transaction/8034227e36ea2ef54f5a8a6edfd8d9486623c966f7776b9621375b76563e1b68) · VAA [`b3cea039…`](https://ccdexplorer.io/testnet/transaction/b3cea039dc2f9f1295ca683220611f009bbaa94efe69c614bbd6c071e9e14e6e) · Close-match consent anchor: VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d) · VAA [`2cd445a4…`](https://ccdexplorer.io/testnet/transaction/2cd445a4f912b076a3cee5d00ac22367fcc718d8519da820e0fe472a5628d006) · [details in section 3](#3-concordium-id-zero-knowledge-proofs-on-every-identity-step) |
| 📦 **npm** | [`payonce-mcp` 0.3.0](https://www.npmjs.com/package/payonce-mcp) · [`payonce-check-payee` 0.4.0](https://www.npmjs.com/package/payonce-check-payee) · [`payonce-pq-verify` 0.6.5](https://www.npmjs.com/package/payonce-pq-verify) |
| 🧪 **Tests** | **1,422 passing, 0 failing** ([CI](status/tests.json)) · 41/41 attacks refused ([live](https://payonce-api-n98a.onrender.com/api/proof/attacks)) · live claims 42/42 ([status](status/check-live.json)) |
| 🎬 **Videos** | [Short demo, 1:43](https://www.youtube.com/watch?v=7JB2w22SLhY) · [Full walkthrough, 3:32](https://youtu.be/gTZ400Lj4t8) |
| 🤝 **Built on by the ecosystem: Agent OS Protocol** | v3.2.0 integrates PayOnce: live VoP preflight (`probePayOnceVop`) and non-custodial `payable_registry_v3` builders for `<10115,0>` mainnet and `<13172,0>` testnet · [release](https://github.com/ronnikc/agent-os-protocol/releases/tag/v3.2.0) · [code](https://github.com/ronnikc/agent-os-protocol/blob/main/packages/concordium-commerce/src/payonce-client.ts) · [details in section 4](#4-built-on-payonce-agent-os-protocol-integration) |

## Contents

<table>
<tr><th align="left">#</th><th align="left">Section</th><th align="left">What you will find</th></tr>
<tr><td>1</td><td><a href="#1-watch-the-demo">Watch the demo</a></td><td>The demo video, plus the short (1:43) and full (3:32) cuts on YouTube</td></tr>
<tr><td>2</td><td><a href="#2-how-it-scores-on-the-four-official-criteria">How it scores on the four official criteria</a></td><td>Integration depth, path to production, it works live, usefulness, each with evidence links</td></tr>
<tr><td>3</td><td><a href="#3-concordium-id-zero-knowledge-proofs-on-every-identity-step">Concordium ID: zero-knowledge proofs on every identity step</a></td><td>The four ZK identity proofs: payee legal name + country, 18+ age, EU-27 nationality, Close-match consent, each with statement type, endpoint and on-chain VRA/VAA anchors</td></tr>
<tr><td>4</td><td><a href="#4-built-on-payonce-agent-os-protocol-integration">Built on PayOnce: Agent OS Protocol integration</a></td><td>Agent OS Protocol v3.2.0 integrates PayOnce: live Verification of Payee preflight and non-custodial builders for the Payee Books <code>&lt;10115,0&gt;</code> (mainnet) and <code>&lt;13172,0&gt;</code> (testnet), verified live, with release, code and @Concordium proof links</td></tr>
<tr><td>5</td><td><a href="#5-add-it-in-one-line">Add it in one line</a></td><td>CLI, GitHub Action, <code>guard()</code> and <code>protect()</code> in agent code, CI</td></tr>
<tr><td>6</td><td><a href="#6-live-on-concordium-mainnet-and-testnet">Live on Concordium mainnet and testnet</a></td><td>Both networks side by side: books, agents, transactions, co-signer, PQ history</td></tr>
<tr><td>7</td><td><a href="#7-the-problem">The problem</a></td><td>Why an agent cannot tell who is behind the account on an invoice, and the four EU VoP answers</td></tr>
<tr><td>8</td><td><a href="#8-how-it-works">How it works</a></td><td>The full sequence from identity proof to paid-once, and the three controls per agent</td></tr>
<tr><td>9</td><td><a href="#9-two-networks-one-product">Two networks, one product</a></td><td>One switch, same verified module, copy-and-run commands for mainnet</td></tr>
<tr><td>10</td><td><a href="#10-live-proof-numbers">Live proof numbers</a></td><td>Generated live table: attacks, baselines, roots, mainnet book, npm, tests</td></tr>
<tr><td>11</td><td><a href="#11-post-quantum-signed-records">Post-quantum signed records</a></td><td>ML-DSA-65 + SLH-DSA, signed bytes, offline verification, anchored roots, roadmap alignment</td></tr>
<tr><td>12</td><td><a href="#12-attack-scoreboard">Attack scoreboard</a></td><td>25 of 25 anchored attacks and the 41-attack live catalogue, with the badge-only baseline</td></tr>
<tr><td>13</td><td><a href="#13-built-on-concordium">Built on Concordium</a></td><td>Registry, badge, Concordium ID, x402, sponsored transactions, PLT, MCP, A2A, mainnet</td></tr>
<tr><td>14</td><td><a href="#14-screens-the-flow-in-pictures">Screens: the flow in pictures</a></td><td>Gallery: try it, check, pay once, refused repeat, PQ receipt, mainnet</td></tr>
<tr><td>15</td><td><a href="#15-every-feature">Every feature</a></td><td>The complete feature list, grouped, each with its proof</td></tr>
<tr><td>16</td><td><a href="#16-architecture">Architecture</a></td><td>Site, API, contracts, registries and anchors</td></tr>
<tr><td>17</td><td><a href="#17-production-business-and-compliance">Production, business and compliance</a></td><td>Readiness, path to production, business model, compliance pack</td></tr>
<tr><td>18</td><td><a href="#18-re-run-it-yourself">Re-run it yourself</a></td><td>Every verification command, no account needed</td></tr>
<tr><td>19</td><td><a href="#19-contracts-and-addresses">Contracts and addresses</a></td><td>Books, vault, registries, account roles</td></tr>
<tr><td>20</td><td><a href="#20-everything-else-one-click-away">Everything else, one click away</a></td><td>Index of the docs/ pages</td></tr>
<tr><td>21</td><td><a href="#21-repository-map-and-credits">Repository map and credits</a></td><td>Folders, specs and reviews</td></tr>
</table>

## 1. Watch the demo

<!-- DEMO_VIDEO_EMBED -->

https://github.com/user-attachments/assets/ce6455fc-9602-4b9d-baf5-5c52a08462e4


Short demo (1:43): [YouTube](https://www.youtube.com/watch?v=7JB2w22SLhY) · Full walkthrough (3:32): [YouTube](https://youtu.be/gTZ400Lj4t8)

**Re-run it yourself:** `npx payonce-pq-verify all` ([details](docs/RERUN.md)) · [For judges: check it in three steps](https://payonce-tau.vercel.app/for-judges) · [JUDGES.md](JUDGES.md)

[Site](https://payonce-tau.vercel.app) · [App](https://payonce-tau.vercel.app/app) · [App on mainnet](https://payonce-tau.vercel.app/app/mainnet?network=mainnet) · [Docs](https://payonce-tau.vercel.app/docs) · [CPQR-1 protocol](https://payonce-tau.vercel.app/protocol) · [API](https://payonce-api-n98a.onrender.com/api/network) · [llms.txt](https://payonce-tau.vercel.app/llms.txt)

<p align="center">
  <a href="https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946"><img alt="CCDExplorer: source verified" src="https://img.shields.io/badge/CCDExplorer-source%20verified-1E8E5E"></a>
  <a href="https://www.npmjs.com/package/payonce-pq-verify"><img alt="npm payonce-pq-verify" src="https://img.shields.io/npm/v/payonce-pq-verify?label=payonce-pq-verify&color=0E1219"></a>
  <a href="https://www.npmjs.com/package/payonce-mcp"><img alt="npm payonce-mcp" src="https://img.shields.io/npm/v/payonce-mcp?label=payonce-mcp&color=0E1219"></a>
  <a href="https://www.npmjs.com/package/payonce-check-payee"><img alt="npm payonce-check-payee" src="https://img.shields.io/npm/v/payonce-check-payee?label=payonce-check-payee&color=0E1219"></a>
  <a href="https://payonce-api-n98a.onrender.com/api/proof/attacks"><img alt="live attack catalogue" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fpayonce-api-n98a.onrender.com%2Fapi%2Fproof%2Fattacks&query=%24.scorecard&label=live%20attack%20catalogue&color=C2410C"></a>
  <a href="status/tests.json"><img alt="tests" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fmohamedwael201193%2Fpayonce%2Fmain%2Fstatus%2Ftests-badge.json&cacheSeconds=300"></a>
  <a href="https://github.com/mohamedwael201193/payonce/actions/workflows/monitor.yml"><img alt="status monitor" src="https://github.com/mohamedwael201193/payonce/actions/workflows/monitor.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-0E1219"></a>
</p>

---

<a id="how-it-scores-on-the-four-official-criteria"></a>

## 2. How it scores on the four official criteria

The programme judges four things: **integration depth, path to production, that it works, and usefulness**, not transaction counts. Each one is mapped here to evidence you can open.

### 1. Integration depth

| Concordium component | How PayOnce uses it | Evidence |
| --- | --- | --- |
| 🪪 **Concordium ID zero-knowledge proofs (Verify and Access)** | Four identity steps, each a zero-knowledge presentation anchored on chain (VRA request + VAA audit record): the payee proves `legalName` + `legalCountry` from its own business identity; visitors prove 18+ (`AttributeInRange` on `dob`) and EU nationality (`AttributeInSet`, EU-27) without revealing the date of birth or nationality; Close-match approvals carry a consent anchor whose VRA challenge is the SHA-256 of the consent text | [Section 3](#3-concordium-id-zero-knowledge-proofs-on-every-identity-step) · 18+ VRA [`e6aef7b7…`](https://ccdexplorer.io/testnet/transaction/e6aef7b7ff3c7f0f44e746b0d0a291a0a33e71e27fa94a343e125bc72b34224e) · EU nationality VRA [`066618a0…`](https://ccdexplorer.io/testnet/transaction/066618a0f8be6a8d869a921305caa67430a4e3d2c16ace2ccae46d5fe5918a73) · consent VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d) |
| **Smart contract** | The payee book enforces the rule on chain: `pay_ccd` pays only a payee that bound itself with its own signature and waited out the cooling-off, forwards the amount in the same transaction, refuses a second payment, and cross-calls the registry's `agentOf` inside the payment (fails closed). 18 distinct refusal codes, -28 to -36 among them | [HOW_IT_WORKS](docs/HOW_IT_WORKS.md) · [DETAILS](docs/DETAILS.md) · verified module [`8641046e…`](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946) |
| **Concordium ID / Verify and Access** | Payees prove `legalName` + `legalCountry` from their own business identity; the payee signs the binding; Close-match approvals carry a V&A consent anchor (VRA + VAA) | [CONCORDIUM_INTEGRATION](docs/CONCORDIUM_INTEGRATION.md) · [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d) |
| **CIS-8004 Agent Registry + badge** | PayOnce agent **#5729** Active on the mainnet registry `<10082,0>` with a valid badge; six agents on the testnet registry; CIS-8 key owners shown next to identity owners | [`40dab066…`](https://ccdexplorer.io/mainnet/transaction/40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9) · [/audit](https://payonce-tau.vercel.app/audit) · [/controls](https://payonce-tau.vercel.app/controls) |
| **Agent payments** | x402 sale of `check_payee`, sponsored transactions, EUDemo PLT rail, hosted MCP (15 tools), A2A, GitHub Action, `protect(x402Client)` | [FEATURES](docs/FEATURES.md) · [EUDEMO](docs/EUDEMO.md) · [x402 sales](https://payonce-api-n98a.onrender.com/api/x402/sales) |
| **Post-quantum evidence layer** | Payment records (PVOPQ2), history roots (PVOHR1) and keys are signed with ML-DSA-65 + SLH-DSA and anchored on Concordium; mainnet root 34 anchored | [POST_QUANTUM](docs/POST_QUANTUM.md) · [`0dba82f0…`](https://ccdexplorer.io/mainnet/transaction/0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d) · [PQ_SPEC](PQ_SPEC.md) |

### 2. Path to production

| What a team needs | Where it is answered |
| --- | --- |
| **Measured cost of a full cycle** | One pay-once cycle on the mainnet book is **86.546638 CCD, about €0.172**, over four finalized transactions, with the method and every hash: [docs/MAINNET.md §6](docs/MAINNET.md) |
| **Identity providers, by name** | Mainnet: Digital Trust Solutions (id 2), Global FinReg (id 3); testnet: Test IDP (Business) (id 2), Global FinReg Testnet (id 4): [docs/MAINNET.md §4](docs/MAINNET.md) |
| **Who pays each fee** | Seller, payer, sponsor and registry operator, per transaction: [docs/MAINNET.md §5](docs/MAINNET.md) · [FEES](docs/FEES.md) · [SPONSOR_SEPARATION](docs/SPONSOR_SEPARATION.md) |
| **Steps to go live** | Eight ordered steps with the measured cost of each: [docs/MAINNET.md §7](docs/MAINNET.md) · dated roadmap to Protocol-Level Locks (mainnet 27 Jan 2027): [PATH_TO_PRODUCTION](docs/PATH_TO_PRODUCTION.md) |
| **Readiness, business, compliance** | [PRODUCTION_READINESS](docs/PRODUCTION_READINESS.md) · [BUSINESS_MODEL](docs/BUSINESS_MODEL.md) · [COMPLIANCE](docs/COMPLIANCE.md) (EU VoP Reg. 2024/886, AI Act Art. 12, GDPR map) |
| **Verifiable build, operations** | Module built in Concordium's pinned image, shown "Verified" on CCDExplorer: [VERIFIABLE_BUILD](docs/VERIFIABLE_BUILD.md); status monitor and public verification run every 6 h ([monitor](https://github.com/mohamedwael201193/payonce/actions/workflows/monitor.yml)) |

### 3. It works, live

| Check | Evidence |
| --- | --- |
| **Click and watch, no wallet** | [/try](https://payonce-tau.vercel.app/try) (guided tour with printed receipts) · [/demo](https://payonce-tau.vercel.app/demo) (a real run: Match paid, impostor stopped, second payment refused) |
| **Mainnet is live** | Book `<10115,0>`: payee Bound by identity name proof (**Match**), invoice #2 **Paid** from a separate account, contract balance 0 CCD: [`/api/mainnet/book`](https://payonce-api-n98a.onrender.com/api/mainnet/book) · [docs/NETWORKS.md](docs/NETWORKS.md) |
| **Attacks refused with the exact code** | 25 of 25 anchored attacks and 41 of 41 live-catalogue attacks, each with the contract's own refusal code: [docs/PROOF.md](docs/PROOF.md) · [/app/proof/break](https://payonce-tau.vercel.app/app/proof/break) |
| **Anyone can re-derive it** | `npx payonce-pq-verify all` re-checks receipts, signatures, anchors and a cross-checked block hash on a Concordium node: [docs/RERUN.md](docs/RERUN.md) · [VERIFY.md](VERIFY.md) |
| **Baselines** | 12 scenarios × 3 executed decisions: PayOnce 12/12, business-owner gate 9/12, wallet binding 4/12, naive agent 2/12: [baselines](docs/proof/baselines-latest.json) |
| **Tests** | 1,422 passing, 0 failing across 9 suites; 42/42 live claims: [status/tests.json](status/tests.json) · [status/check-live.json](status/check-live.json) |

### 4. Usefulness

| Question | Answer |
| --- | --- |
| **Which problem?** | Invoice fraud works by changing *who gets paid* or by paying twice. Agents that pay invoices need a check a model cannot talk around. The four outcomes are the EU Verification of Payee results (Reg. 2024/886): Match, Close match, No match, Not possible. |
| **Who uses it?** | Accounts-payable agents (MCP, A2A, `npx payonce-check-payee`, `guard()` / `protect()` in code), x402 buyers that check a seller's `payTo` before paying, CI pipelines (GitHub Action), and payees who claim a name at [/claim](https://payonce-tau.vercel.app/claim). |
| **Used from separate wallets** | Payees and agents from their own wallets have used the testnet flow: [`8d863161…`](https://ccdexplorer.io/testnet/transaction/8d863161daa763f3e14840729a9e9502119c2d4bab9d1bec98f871ee2d4976b5) (payee signs `accept_payee`), [`837c6e49…`](https://ccdexplorer.io/testnet/transaction/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4) (an agent pays a PayOnce invoice from its own wallet). |
| **Reach** | The mainnet registry lists **5,920** agents. Each becomes payable once its payee binds a name: hold a business identity (Global FinReg or Digital Trust Solutions on mainnet), prove `legalName` + `legalCountry` at [/claim](https://payonce-tau.vercel.app/claim), sign one binding, and the on-chain cooling-off does the rest. A payee is ready in minutes: [Become a payee in 5 minutes](docs/FRIENDS_BECOME_A_PAYEE.md). The [census](https://payonce-tau.vercel.app/app/proof/census) shows the registry live. |
| **Cost to a user** | Checks, dry runs and the attack catalogue are free; a paid check on x402 is 0.01 CCD; a full mainnet cycle is about €0.17 ([docs/MAINNET.md](docs/MAINNET.md)). |

---

## 3. Concordium ID: zero-knowledge proofs on every identity step

PayOnce uses **Concordium ID through Verify and Access (V&A)** at four identity steps. Each one is a Concordium zero-knowledge presentation: it proves a statement about an identity credential without exposing the rest of that credential. PayOnce anchors the request on chain as a **VRA** (Verification Request Anchor); the holder's wallet or the scoped prover answers it; the Concordium node verifies the presentation; and PayOnce anchors the audit record as a **VAA** (Verification Audit Anchor).

<table width="100%">
<tr><td align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>1 · Payee legal name and country</b></td></tr>
<tr><td align="left"><b>Statement and privacy:</b> Verify and Access V1 presentation from the payee's own business identity: <code>legalName</code> + <code>legalCountry</code>, the legal name and country the payee's invoices carry. The rest of the business identity credential stays private. The sha256 of the presentation becomes the payee book's <code>proof_anchor</code>.<br><b>Endpoint / file:</b> <a href="api/src/payee-proof.mjs"><code>api/src/payee-proof.mjs</code></a> · <code>POST /api/wallet/payee-proof/request</code> · <code>POST /api/wallet/payee-proof/verify</code><br><b>On-chain proof:</b> VRA <a href="https://ccdexplorer.io/testnet/transaction/8034227e36ea2ef54f5a8a6edfd8d9486623c966f7776b9621375b76563e1b68"><code>8034227e…</code></a> · VAA <a href="https://ccdexplorer.io/testnet/transaction/b3cea039dc2f9f1295ca683220611f009bbaa94efe69c614bbd6c071e9e14e6e"><code>b3cea039…</code></a> · devmo bound <a href="https://ccdexplorer.io/testnet/transaction/1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3"><code>1946b8c3…</code></a></td></tr>
</table>
<table width="100%">
<tr><td align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>2 · 18+ age proof</b></td></tr>
<tr><td align="left"><b>Statement and privacy:</b> <code>AttributeInRange</code> on <code>dob</code>: the holder is 18 or older. The date of birth stays private.<br><b>Endpoint / file:</b> <a href="api/src/wallet-age.mjs"><code>api/src/wallet-age.mjs</code></a> · <code>POST /api/wallet/age-proof/request</code> · <code>POST /api/wallet/age-proof/verify</code> · <a href="https://payonce-tau.vercel.app/app/proof/age">/app/proof/age</a><br><b>On-chain proof:</b> VRA <a href="https://ccdexplorer.io/testnet/transaction/e6aef7b7ff3c7f0f44e746b0d0a291a0a33e71e27fa94a343e125bc72b34224e"><code>e6aef7b7…</code></a> · VAA <a href="https://ccdexplorer.io/testnet/transaction/d09eba87bcd7ff8a1f1ad8ac7e1d40eb53fa4ab0c008b2c4b000d161e13145a2"><code>d09eba87…</code></a></td></tr>
</table>
<table width="100%">
<tr><td align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>3 · EU nationality</b></td></tr>
<tr><td align="left"><b>Statement and privacy:</b> <code>AttributeInSet</code> on <code>nationality</code>, set exactly the EU-27 (and on <code>countryOfResidence</code>, if held): the holder's nationality is in the EU-27 set, proven together with 18+. The nationality itself stays private; the scoped prover's policy refuses every <code>RevealAttribute</code> and every non-EU set.<br><b>Endpoint / file:</b> <a href="prover/src/policy.mjs"><code>prover/src/policy.mjs</code></a> · <a href="services/prover.mjs"><code>services/prover.mjs</code></a> · <a href="https://payonce-api-n98a.onrender.com/api/age-proof/health"><code>/api/age-proof/health</code></a><br><b>On-chain proof:</b> VRA <a href="https://ccdexplorer.io/testnet/transaction/066618a0f8be6a8d869a921305caa67430a4e3d2c16ace2ccae46d5fe5918a73"><code>066618a0…</code></a> · VAA <a href="https://ccdexplorer.io/testnet/transaction/7c0b3b47bb51f8d4cbdec66a4efd29d6d7b0d5f86f7664dfec5a72b15e2d1c7a"><code>7c0b3b47…</code></a> · <a href="https://payonce-tau.vercel.app/proofs/owner-proof.json">owner-proof.json</a></td></tr>
</table>
<table width="100%">
<tr><td align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>4 · Close-match consent anchor</b></td></tr>
<tr><td align="left"><b>Statement and privacy:</b> VRA whose challenge is the SHA-256 of the consent text, answered by the owner's Concordium ID presentation, then VAA. It ties the person's signed "yes" to a Close match to the exact consent text (approval id, payer, payee, invoice name, amount, evidence hash). Only hashes and labels go on chain.<br><b>Endpoint / file:</b> <a href="api/src/approval-consent.mjs"><code>api/src/approval-consent.mjs</code></a> · <code>POST /api/approvals/:id/consent-anchor</code><br><b>On-chain proof:</b> VRA <a href="https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d"><code>45d8a0c3…</code></a> · VAA <a href="https://ccdexplorer.io/testnet/transaction/2cd445a4f912b076a3cee5d00ac22367fcc718d8519da820e0fe472a5628d006"><code>2cd445a4…</code></a></td></tr>
</table>

**Three steps, the same for every proof:**

1. **Request on chain (VRA).** PayOnce anchors a Verification Request that names exactly the statements it asks for: the payee's `legalName` + `legalCountry`, a `dob` range for 18+, EU-27 membership, or the SHA-256 of a Close-match consent text.
2. **Zero-knowledge presentation.** The holder's Concordium wallet (Browser Wallet, or CryptoX Web3 ID) or the hosted scoped prover builds the presentation that answers that request. The prover holds only the `dob` and `nationality` openings and refuses every reveal.
3. **Verify and audit (VAA).** The Concordium node verifies the presentation against the anchored request, and PayOnce anchors the audit record. PayOnce then uses the result: the payee binding, the 18+ gate, or the Close-match approval.

More detail: [docs/CONCORDIUM_INTEGRATION.md](docs/CONCORDIUM_INTEGRATION.md) · [JUDGES.md](JUDGES.md).

## 4. Built on PayOnce: Agent OS Protocol integration

**[Agent OS Protocol](https://github.com/ronnikc/agent-os-protocol)** (Apache-2.0, by Ronni K. Gothard Christiansen, [@VikingTechGuy](https://x.com/VikingTechGuy), AesirX.io / R Digital), a project [@Concordium](https://x.com/Concordium) featured on X ([3 Dec 2026](https://x.com/Concordium/status/2128463143701758185) and [6 Dec 2026](https://x.com/Concordium/status/2129584752118337828)), shipped **v3.2.0 on 10 Dec 2026 with a native integration with PayOnce**. Its SDK runs PayOnce's live Verification of Payee check before an agent spends, and builds non-custodial, wallet-signed transactions for PayOnce's own `payable_registry_v3` Payee Books: [`<10115,0>` on mainnet](https://ccdexplorer.io/mainnet/instance/10115/0) and `<13172,0>` on testnet. Agent OS Protocol builds on the deployed PayOnce contracts and API.

> "Agent OS Protocol integrates @x402fizzl and @PayOncePQC on @Concordium, connecting agentic commerce with verifiable payment authority and non-custodial signing." — Ronni K. Gothard Christiansen on X, 10 Dec 2026

<table width="100%">
<tr><td align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>A · Live Verification of Payee preflight (read-only)</b></td></tr>
<tr><td align="left"><b>Agent OS Protocol functions:</b> <code>probePayOnceVop</code>, <code>createPayOnceVopProvider</code><br><b>PayOnce endpoint:</b> <a href="https://payonce-api-n98a.onrender.com/api/vop/check"><code>payonce-api-n98a.onrender.com/api/vop/check</code></a>, plus <code>/api/vop/config</code>, <code>/api/mainnet/book</code> and <code>/api/relay/config</code><br><b>Effect:</b> the PayOnce verdict and <code>payable === true</code> are enforced before an agent can spend. Wired into <code>agent-os doctor --x402 --payonce-book</code> and <code>agent-os doctor --payonce-vop</code>.</td></tr>
</table>
<table width="100%">
<tr><td align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>B · Non-custodial <code>payable_registry_v3</code> contract builders and relay helpers</b></td></tr>
<tr><td align="left"><b>Agent OS Protocol functions:</b> byte-exact Concordium Serial parameter encoders for <code>acknowledge_payee</code>, <code>pay_ccd</code>, <code>accept_payee</code>, <code>record_payment_tx</code> and <code>void_payable</code>; governance-gated unsigned UpdateContract builders <code>buildPayOnceAcknowledgePayeeUpdate</code> and <code>buildPayOncePayCcdUpdate</code>; testnet sponsored relay helpers <code>preparePayOnceSponsoredUpdate</code> and <code>buildPayOnceSenderFirstUpdate</code><br><b>PayOnce contract:</b> Payee Book <a href="https://ccdexplorer.io/mainnet/instance/10115/0"><code>&lt;10115,0&gt;</code></a> (mainnet) and <code>&lt;13172,0&gt;</code> (testnet), with PayOnce's reject-code mapping (<code>-5</code>, <code>-28..-36</code>)<br><b>Effect:</b> a Close match requires a signed human Agent OS DecisionReceipt; No match and Unverified are hard-blocked.</td></tr>
</table>

**Verified live by Agent OS Protocol against PayOnce:**

- ✅ Read-only VoP live against the testnet devmo payee: **MATCH, 11/11 checks**.
- ✅ Their 101-byte `acknowledge_payee` parameter passes PayOnce's live `POST /api/relay/prepare` WASM dry-run.

**Proof:** [release v3.2.0](https://github.com/ronnikc/agent-os-protocol/releases/tag/v3.2.0) · [release notes](https://agent-os-protocol.com/news/v3.2.0.html) · [npm `@agent-os-protocol/concordium-commerce` 3.2.0](https://www.npmjs.com/package/@agent-os-protocol/concordium-commerce) · [client code `payonce-client.ts`](https://github.com/ronnikc/agent-os-protocol/blob/main/packages/concordium-commerce/src/payonce-client.ts) · [@Concordium on Agent OS Protocol, 3 Dec](https://x.com/Concordium/status/2128463143701758185) · [6 Dec](https://x.com/Concordium/status/2129584752118337828)

**Next:** Agent OS Protocol's phase 23 plans a Desktop Panel commerce flow on PayOnce.

## 5. Add it in one line

```sh
npx payonce-check-payee 42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB "PayOnce Labs"
```

```yaml
- uses: mohamedwael201193/payonce@main
  with:
    account: 42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB
    name: PayOnce Labs
```

Both call the live PayOnce check and print one coloured verdict line with the reasons. Exit codes: 0 Match, 2 Close match, 3 No match, 4 Verification not possible; the Action passes the job only on Match. Add `--network mainnet` to read an account's identity on Concordium mainnet.

**In agent code** (`payonce-check-payee` 0.4.0): `await guard(account, "Acme ApS")` runs the live check and throws before any payment code unless the answer is Match (a Close match passes only with `{ approve: true }` from a person); `protect(pay, { payee: account, name: "Acme ApS" })` wraps any payment function the same way.

**In CI**: re-run every post-quantum and chain check on each push.

```yaml
- uses: mohamedwael201193/payonce/.github/actions/payonce-verify@main   # runs npx payonce-pq-verify all, fails the job on any failed check
  # with: { command: cosign }                                          # or demo, attacks, reconcile, head
```

---

## 6. Live on Concordium mainnet and testnet

PayOnce runs on both networks. The site header and the app sidebar carry one **Testnet | Mainnet** switch (remembered, shareable as `?network=mainnet`); every API route takes `?network=`. A mainnet view shows only mainnet data and links to mainnet explorers; a wallet on the other network is refused before anything is signed.

| | **Concordium mainnet** | **Concordium testnet** |
| --- | --- | --- |
| **Payee book (contract)** | v3 book [`<10115,0>`](https://ccdexplorer.io/mainnet/instance/10115/0): the same verifiable module `8641046e…` as testnet, initialised on the mainnet registry; payee bound (version 2) by the seller's own signature with an identity name proof, so a check of its legal name is a **Match**; payable #2 (0.01 CCD) registered and **Paid** by a payment from a separate account ([`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3)); contract balance 0 CCD | v3 books [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0) (live) and [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0) (demo): source verified on CCDExplorer |
| **Book transactions** | deploy [`a450ab3a…`](https://ccdexplorer.io/mainnet/transaction/a450ab3a27769ece52fa81a3fd4f4fd2dcdbef7024a53f73b81912cbd5172751) · init [`843b40ae…`](https://ccdexplorer.io/mainnet/transaction/843b40ae2aa3432d3bf63cbdc7ca8676b4cd75890dfaaeb3dd42bf5352686ade) · payee binding [`c98aeebf…`](https://ccdexplorer.io/mainnet/transaction/c98aeebfc93314b7507399a0f93788096299b003f9af43271535a7495f3c7d9d) · invoice [`291fb547…`](https://ccdexplorer.io/mainnet/transaction/291fb5472e6a7aaabd10c2fb21b5932a93d6b7c63b47c287175be03448cf1b6a) | full payment history on CCDExplorer; start from the [attack run](https://ccdexplorer.io/testnet/transaction/550cc4f64b452219c5ffbbd689ab7c5ec6de93b7f95b2a042d8b31cd2b80efdf) and the [receipt page](https://payonce-tau.vercel.app/verify/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4) |
| **Registry agent** | PayOnce agent **#5729** Active on the official registry [`<10082,0>`](https://ccdexplorer.io/mainnet/instance/10082/0), valid badge, card pinned: register [`40dab066…`](https://ccdexplorer.io/mainnet/transaction/40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9) · card [`ff00d057…`](https://ccdexplorer.io/mainnet/transaction/ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5) | Agents #1476, #1488, #1506, #1554, #1714, #1553 on [`<12802,0>`](https://ccdexplorer.io/testnet/instance/12802/0), official badges valid ([/audit](https://payonce-tau.vercel.app/audit)) |
| **Payee check** | Live: reads the account's identity provider from a mainnet node and the registry agents it owns · `GET /api/vop/check?network=mainnet` · `npx payonce-check-payee --network mainnet` | Full check: payee book, name proof, cooling-off, buyer acknowledgment · four answers: Match, Close match, No match, Not possible |
| **Co-signer** | Registry-checked: [`/api/mainnet/pay/check?payer=`](https://payonce-api-n98a.onrender.com/api/mainnet/pay/check?payer=3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo) reads agent #5729 on `<10082,0>`, the payee binding and the payable, and dry-runs `pay_ccd` on the last finalized block before anything is signed | PVOCS1 co-signed payments: every approval is an Ed25519 signature over the exact intent, with the registry reads inside it, a leaf in the history tree · `npx payonce-pq-verify cosign` |
| **Post-quantum history** | History root **34** anchored on mainnet in agent #5729's registry entry; it **contains the post-quantum signed record of the mainnet payment** (ledger seq 30,694, [`/api/pq/receipt/d6055022…`](https://payonce-api-n98a.onrender.com/api/pq/receipt/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3)): [`0dba82f0…`](https://ccdexplorer.io/mainnet/transaction/0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d) · `npx payonce-pq-verify history --network mainnet` 8/8 | **31 signed roots** (9 Dec 2026, 23:15 Cairo; live count at `/api/history/roots`), each anchored on testnet, newest first at [`/api/history/roots`](https://payonce-api-n98a.onrender.com/api/history/roots) · `npx payonce-pq-verify history` |
| **Payments and receipts** | Mainnet book `<10115,0>`: payable #2 **Paid** by a payment from a separate account, [`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3) (pay_ccd, 0.01 CCD, finalized, success), after the payer's acknowledge_payee [`cbb9ff9e…`](https://ccdexplorer.io/mainnet/transaction/cbb9ff9e667e8a33f5dd8a250a995030223031ed945a357eb41e1681bad09e60); a second pay_ccd on the same invoice is refused by the contract (-5, wrong status) and by the co-signer check | Full payment flow: Match → pay once → PVOPQ2 receipt (ML-DSA-65 + SLH-DSA) pinned to the payment block; sponsored fees; x402; EUDemo token rail |
| **Attacks** | Same contract rules as testnet (module `8641046e…`): payer ≠ seller, acknowledged payee, pay once, no custody | **41/41** live attacks refused with the contract's own code · [run it](https://payonce-tau.vercel.app/app/proof/judges#break-it) |
| **Look and verify** | [/app/mainnet](https://payonce-tau.vercel.app/app/mainnet?network=mainnet) · [`/api/mainnet/book`](https://payonce-api-n98a.onrender.com/api/mainnet/book) · [`/api/history?network=mainnet`](https://payonce-api-n98a.onrender.com/api/history?network=mainnet) | [/app](https://payonce-tau.vercel.app/app) · [/app/proof](https://payonce-tau.vercel.app/app/proof) · `npx payonce-pq-verify all` |

---

## 7. The problem

An AI agent that pays invoices has one question it cannot answer on its own: **does this account really belong to the company named on the invoice?** A changed bank detail, a lookalike address, a second agent that copies a known name, or an invoice that is simply paid twice all look normal to a model.

Concordium frames agent trust as three separate controls: who owns the agent's identity, who controls its signing key, and who receives its payments ([@Concordium, 2 Dec 2026](https://x.com/i/status/2128120025957740802): *"On Concordium, these don't have to be the same party"*). The Agent Registry and the account answer the first two. **PayOnce is the third control.** It gives every agent the check European banks run before a transfer (Verification of Payee, Regulation (EU) 2024/886), with the same four answers:

| Answer | API | What the agent does |
| --- | --- | --- |
| ✅ **Match** | `MATCH` | Pays once. The contract refuses any second payment. |
| 🟠 **Close match** | `CLOSE_MATCH` | Asks a person; the payer's wallet signs an approval bound to the exact terms. |
| ⛔ **No match** | `NO_MATCH` | Does not pay. |
| ⚪ **Not possible** | `UNVERIFIED` | Does not pay; the payee has no name proof on chain. |

The rule is enforced in the contract, not only in the agent: `pay_ccd` pays only a payee that **bound itself by its own signature** over its identity proof, **waited out a cooling-off** set on chain, and was **acknowledged** by the buyer with a payable verdict. PayOnce's payment contracts never hold funds: `pay_ccd` forwards the amount in the same transaction.

## 8. How it works

```mermaid
sequenceDiagram
    autonumber
    actor Payee as Payee (company wallet)
    participant ID as Concordium ID<br/>(Verify and Access)
    participant Book as PayOnce payee book v3<br/>(contract)
    participant Agent as Buyer AI agent
    participant PO as PayOnce check_payee<br/>(API · MCP · x402)
    participant Reg as CIS-8004 Agent Registry
    participant PQ as PayOnce PQ Bridge

    Payee->>ID: Prove legalName + legalCountry (key stays in the wallet)
    Payee->>Book: propose / accept_payee (signs its own binding over the proof anchor)
    Note over Book: cooling-off enforced on chain
    Agent->>Reg: Seller agent badge, owner, agentWallet
    Agent->>PO: check_payee(account, "name on the invoice")
    PO->>Book: binding, version, maturity (last finalized block)
    PO-->>Agent: MATCH · CLOSE_MATCH · NO_MATCH · UNVERIFIED (+ preview dry runs)
    Agent->>Book: acknowledge_payee(verdict) · pay_ccd(invoice)
    Book-->>Payee: Amount forwarded in the same transaction, paid once
    Book--xAgent: Second payment refused (-5) · impostor refused (-28 / -29)
    PO->>PQ: PVOPQ2 record pinned to the payment and binding blocks
    PQ->>PQ: ML-DSA-65 + SLH-DSA signatures · ledger leaf · signed RFC 6962 root
    PQ->>Book: registerData anchors (hashes only)
```

<details>
<summary><b>The three controls, per agent</b> (who owns, who signs, who gets paid)</summary>

```mermaid
flowchart LR
    subgraph Concordium["Concordium (official)"]
      R["CIS-8004 Agent Registry<br/>owner of the agent identity"]
      K["CIS-8 key registry<br/>owner_of_key: who signs"]
      W["agentWallet<br/>where payments go"]
    end
    subgraph PayOnce["PayOnce (the third control)"]
      B["Payee book v3<br/>payee bound by its own signature"]
      V["check_payee<br/>name on the invoice ↔ account"]
    end
    R --> V
    K --> V
    W --> V
    B --> V
    V -->|"MATCH only"| P["pay_ccd: paid once"]
```

Live for every PayOnce agent at [/controls](https://payonce-tau.vercel.app/controls) and [`/api/controls?network=testnet`](https://payonce-api-n98a.onrender.com/api/controls?network=testnet). Agent #1714 uses a separate payment wallet ([`setAgentWallet 4daf02e9…`](https://ccdexplorer.io/testnet/transaction/4daf02e9013f01fa73c99f6244d03b06daac97186ef59f42a2d88c7cb67ddd64)) and a CIS-8 external key ([`1caf96cf…`](https://ccdexplorer.io/testnet/transaction/1caf96cfff94626cc59d41a24ef22cfc4b997b134ddaa8e6c0e295739f9beae5)).
</details>

## 9. Two networks, one product

| | Mainnet | Testnet |
| --- | --- | --- |
| Switch | Header or sidebar: **Mainnet**; or `?network=mainnet` on any link | **Testnet** (the default) |
| Registry | official CIS-8004 `<10082,0>`, CIS-8 `<10081,0>` | official CIS-8004 `<12802,0>`, CIS-8 `<12801,0>` |
| Business identity provider | Global FinReg (index 3) | Test IDP (Business) (testnet business indexes 2, 4) |
| Payee book | `<10115,0>` | `<13172,0>`, demo `<13173,0>` |
| Explorer links | `ccdexplorer.io/mainnet`, `ccdscan.io` (mainnet) | `ccdexplorer.io/testnet`, `testnet.ccdscan.io` |
| Wallet | must be on mainnet; a testnet wallet is refused before signing | must be on testnet; a mainnet wallet is refused before signing |

Both networks run the same verifiable module (`8641046e…`), so the contract rules are identical: the payer is not the seller, the payee bound itself and waited out the cooling-off, the buyer acknowledged the payee version, a payable is paid once, the amount is forwarded in the same transaction and the contract holds nothing. Mainnet pages never show a testnet transaction; testnet pages never show a mainnet one.

```sh
A=https://payonce-api-n98a.onrender.com
curl -s "$A/api/network?network=mainnet"                        # both networks: registries, genesis hashes, books, explorers, routes
curl -s "$A/api/mainnet/book"                                   # <10115,0>: payee Bound v2 (identity name proof), payable #2, agent #5729 Active, contract balance 0
curl -s "$A/api/mainnet/pay/check?payer=<mainnet account>"      # co-signer checks, read-only: registry + book reads + pay_ccd dry run
curl -s "$A/api/history?network=mainnet"                        # the history root written on mainnet, read back from the registry now
curl -s "$A/api/vop/check?network=mainnet&payee=<account>&name=<name>"
npx payonce-pq-verify history --network mainnet                 # OK (8/8): mainnet tx, registry value now, signed root, ML-DSA-65 + SLH-DSA
npx payonce-check-payee --network mainnet <account> "<name>"
```

## 10. Live proof numbers

<!-- live:start (generated by tools/proof/readme-live.mjs) -->
> As of **10 Dec 2026, 04:36 UTC**. Regenerate: `node tools/proof/readme-live.mjs`.

| What | Live value | Source |
| --- | --- | --- |
| Live attack catalogue (41 attacks: node dry runs on the real contract, API, agent, co-signer and PQ checks) | **41/41** refused with the expected code, 18 distinct chain refusal codes | [/api/proof/attacks](https://payonce-api-n98a.onrender.com/api/proof/attacks) · 10 Dec 2026, 04:35 UTC |
| Wrong-payee decisions in 36 executed baseline decisions | **PayOnce 0** · next best policy 3 · naive agent 30 | [baselines-latest.json](docs/proof/baselines-latest.json) · 12 scenarios × 3, every decision scored |
| Scenarios decided right, of 12 | **PayOnce 12/12** · business-owner gate 9/12 · escrow + payout hold 8/12 · wallet binding 4/12 · naive 2/12 | `node api/scripts/baselines.mjs` |
| False MATCH under impostor load | **0 false MATCH, 0 false payable** in 1,011 impostor checks | [/api/proof/false-green](https://payonce-api-n98a.onrender.com/api/proof/false-green) |
| PQ History Witness (testnet) | **47 signed roots**, newest covers 31,990 ledger entries, anchored ([`3541736e…`](https://ccdexplorer.io/testnet/transaction/3541736e000457d51ea216d6146c40d9bdddf657421fbdadcdbd9cbd13709415)) | [/api/history/roots](https://payonce-api-n98a.onrender.com/api/history/roots) · 10 Dec 2026, 04:34 UTC |
| Latest post-quantum signed payment record | ledger seq **31,990**, verdict MATCH, ML-DSA-65 + SLH-DSA | [/api/pq/receipts](https://payonce-api-n98a.onrender.com/api/pq/receipts) · 10 Dec 2026, 04:33 UTC |
| Agent cards audited against Concordium's registry | **7 official badges valid** (6 testnet + #5729 mainnet) | [/audit](https://payonce-tau.vercel.app/audit) · 10 Dec 2026, 04:34 UTC |
| Mainnet agent | **#5729 Active** on mainnet registry `<10082,0>` | [/mainnet](https://payonce-tau.vercel.app/mainnet) |
| Mainnet payee book | **`<10115,0>`** live: payee **Bound**, payable #2 **Paid**, contract balance **0 CCD**, registry agent **Active** | [/api/mainnet/book](https://payonce-api-n98a.onrender.com/api/mainnet/book) · [instance](https://ccdexplorer.io/mainnet/instance/10115/0) |
| Mainnet history anchor | PVOHR1 root **34** read back from agent #5729 on `<10082,0>`: **matches** | [`0dba82f0…`](https://ccdexplorer.io/mainnet/transaction/0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d) · [/api/history?network=mainnet](https://payonce-api-n98a.onrender.com/api/history?network=mainnet) |
| x402 paid checks sold on chain | **13** sales at 0.01 CCD · conformance 15/15 and 15/15 on both paid routes | [/api/x402/sales](https://payonce-api-n98a.onrender.com/api/x402/sales) · [/api/x402/compliance](https://payonce-api-n98a.onrender.com/api/x402/compliance) |
| Hosted MCP tools | **15** read-only tools | `https://payonce-api-n98a.onrender.com/mcp` |
| npm packages | payonce-pq-verify **0.6.5** · payonce-mcp **0.3.0** · payonce-check-payee **0.4.0** | [npm](https://www.npmjs.com/package/payonce-pq-verify) |
| Registry reach (agents that can become payable by binding a payee name) | mainnet registry **5,920** agents read live · testnet **2,177** agents | [/app/proof/census](https://payonce-tau.vercel.app/app/proof/census) · 10 Dec 2026, 02:03 UTC |
| Fee sponsor separate from sellers and payer | **yes** (dedicated sponsor `3Fue7Dp3…`) | [/api/sponsor](https://payonce-api-n98a.onrender.com/api/sponsor) |
| Official badges of the four service agents | 1476 ✓ 1506 ✓ 1488 ✓ 1554 ✓ | [/api/status](https://payonce-api-n98a.onrender.com/api/status) |
| Automated tests (CI) | **1,422 passing, 0 failing** across 9 suites | [status/tests.json](status/tests.json) |
<!-- live:end -->

## 11. Post-quantum signed records

> On 7 December 2026 Concordium published *"Can a Quantum Computer Break a Blockchain?"* ([article](https://www.concordium.com/article/can-quantum-computers-break-blockchain)). It names three threats (forged signatures, a rewritten history, harvest now and decrypt later), calls quantum readiness a collective responsibility, and places its native **PQC Attestation Layer in January 2027**: validators will sign post-quantum attestations of the chain, "dropping anchors".
>
> **PayOnce already drops anchors for the evidence agents act on.** Every payment record and every history root is **post-quantum signed** with two NIST families, anchored on Concordium, pinned to the blocks it relied on, and checkable by anyone with one command. It is an application-level layer that complements Concordium's planned attestation layer and is built to take Concordium's validator attestations as a second witness when they ship.

### Signed bytes, offline verification and anchored roots

**Two independent NIST families on every record.** Each payment decision is signed twice: with **ML-DSA-65** (FIPS 204, lattice-based) and **SLH-DSA** (FIPS 205, hash-based). A break in one family does not break the other: one is lattice-based, the other hash-based. The signatures protect the long-term proof of the payment decision: the record stays verifiable for years, while Concordium accounts and transactions stay on Concordium's account layer.

**The exact signed bytes** of a PVOPQ2 payment record ([PQ_SPEC.md](PQ_SPEC.md)):

```text
PVOPQ2|sha256(canonicalJson(record))|seq|block
```

`canonicalJson` sorts object keys recursively with no whitespace, so the same record always hashes to the same value. In full, the message is `PVOPQ2|<sha256(canonicalJson(record))>|<ledger seq>|<payment block hash>|<payee-binding block hash or ->`: `seq` is the record's slot in the hash-chained verdict ledger, and `block` covers the finalized Concordium block of the `pay_ccd` payment and the block of the payee's own `accept_payee`. Changing the payee, the amount, the verdict or the block changes the bytes, and both signatures fail.

| Step | What happens | Check it |
| --- | --- | --- |
| 1. Record | The PVOPQ2 record holds the payment tx and its block, the payee's binding tx and its block, the verdict the agent acted on, the registry `agentOf` cross-call and the PQ key hashes | [`/api/pq/receipts`](https://payonce-api-n98a.onrender.com/api/pq/receipts) |
| 2. Sign | ML-DSA-65 and SLH-DSA both sign the bytes above | [pinned key fingerprints](#pinned-key-fingerprints) |
| 3. Chain | The record hash becomes a leaf of the hash-chained verdict ledger | [`/api/vop/ledger/head`](https://payonce-api-n98a.onrender.com/api/vop/ledger/head) |
| 4. Root | The ledger goes into an RFC 6962 Merkle tree; the PVOHR1 root statement embeds a finalized Concordium block and the previous root's SHA-256, signed with ML-DSA-65 + SLH-DSA-SHA2-192s | [`/api/history/roots`](https://payonce-api-n98a.onrender.com/api/history/roots) |
| 5. Anchor | The root is written on chain with `registerData` (testnet) and, for root 34, in agent #5729's registry entry on **mainnet** | [`0dba82f0…`](https://ccdexplorer.io/mainnet/transaction/0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d) |
| 6. Verify offline | Anyone rebuilds the bytes, checks both signatures against the pinned key fingerprints, checks the anchor and the inclusion proof | `npx payonce-pq-verify all` |

**Offline verification, one command, no account:**

```sh
npx payonce-pq-verify receipt --tx c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab
npx payonce-pq-verify history
npx payonce-pq-verify history --network mainnet
```

| Command | What it proves | Result |
| --- | --- | --- |
| `receipt --tx c057b8f0…` | The record, both post-quantum signatures, its place in the ledger, and the payment on chain | **OK (11/11)** |
| `history` | Signed roots form a chain, each is anchored, inclusion and consistency proofs hold | **OK** |
| `history --network mainnet` | Root 34 is anchored in agent #5729 on mainnet, and the mainnet payment's record is inside it | **OK (10/10)**, record **11/11** |

**Anchored on chain, on both networks.** Every history root is anchored on Concordium testnet, and root 34 is anchored on **Concordium mainnet** in the registry entry of agent #5729. Root 34 contains the post-quantum signed record of the mainnet payment from a separate account (`d6055022…`), so that decision is covered by a signed root that is itself on mainnet.

**In step with Concordium's PQC roadmap.** Concordium's roadmap places its native **PQC Attestation Layer in January 2027**: validators will sign quantum-safe attestations of the chain. PayOnce is built to take those validator attestations as a **second witness** on its records, so the application-level evidence and the chain-level attestation reinforce each other. Concordium's article names three threats, and [Concordium's three threats, mapped](#concordiums-three-threats-mapped) answers each one for PayOnce.

### The PQ stack at a glance

| Layer | Format | Signed with | What it proves | Live |
| --- | --- | --- | --- | --- |
| Payment record | **PVOPQ2** | ML-DSA-65 (FIPS 204) + SLH-DSA-SHA2-128f (FIPS 205) | Who was paid, under which verdict, pinned to the `pay_ccd` block and the payee's own `accept_payee` block, chained into the ledger | [`/api/pq/receipt/:tx`](https://payonce-api-n98a.onrender.com/api/pq/receipts) |
| History root | **PVOHR1** | ML-DSA-65 + SLH-DSA-SHA2-192s (both NIST category 3) | The whole ledger as an RFC 6962 Merkle tree, embedding a finalized Concordium block, chained to the previous root | [`/api/history/roots`](https://payonce-api-n98a.onrender.com/api/history/roots) |
| Ledger head | **PVOPQ1** | ML-DSA-65 + SLH-DSA | The hash-chained verdict ledger head (also anchored as PVOH1) | [`/api/vop/ledger/head`](https://payonce-api-n98a.onrender.com/api/vop/ledger/head) |
| PayOnce key anchor | **PVOK1** | registerData | `PVOK1 ‖ sha256(ML-DSA pk) ‖ sha256(SLH-DSA pk)` on Concordium | [`498da77f…`](https://ccdexplorer.io/testnet/transaction/498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984) |
| Owner-bound agent keys | **PVOK2** | both PQ keys sign; the registry owner anchors the hash | The agent's registry owner vouches for the PQ keys of its agent | #1488 [`08c43dc3…`](https://ccdexplorer.io/testnet/transaction/08c43dc37827478333b37039ab506224aadee912d586bb6b7cffa3048ea2b2ca) · #1714 [`04817706…`](https://ccdexplorer.io/testnet/transaction/048177060a4c9f71dc36b25e4513b6290de5fd71b921225b4f84e734a4fd1658) |
| Payee's own PQ key | **PVOPB1** | the payee's ML-DSA-65 key **and** its Concordium wallet | The payee binds its own post-quantum key to its account | devmo [`ead9f582…`](https://ccdexplorer.io/testnet/transaction/ead9f5826cf0ab8b424f2ac2ae52e6b30db521a0d5fb0f608c40eb146d2b9f19) |
| Key possession now | **PVOPC1** | the bound ML-DSA-65 key | Challenge-response: the payee still holds the key | `POST /api/pq/challenge` |
| Cross-chain payee address | **PVOXB1** | the foreign key (EIP-191 or ed25519) **and** the Concordium wallet | An EVM or Solana address bound to the Concordium payee; moves no funds | EVM [`c92fb952…`](https://ccdexplorer.io/testnet/transaction/c92fb9522e67a5bae8f96f87db4234a1482ae02d4a9e505d5e457a045a65810d) · Solana [`52a95f05…`](https://ccdexplorer.io/testnet/transaction/52a95f05c795b966bb67f216f697ca1d2d2fe0d537d70b04c1321b770bab81e7) |
| Ledger repair attestation | **PVOR1** | ML-DSA-65 + SLH-DSA + a matching registerData | One exact prev-link repair, accepted only with both signatures and the anchor | [`faad4acc…`](https://ccdexplorer.io/testnet/transaction/faad4acc0d15066e93baa9ffcc6b562b7d55f5cd3ad83c35bbf075d0eefd88f6) |
| Release condition | **CPQR-1.1** | WOTS+ (w=16, SHA-256) under a Merkle tree, **verified on chain** | Testnet release-condition contract that holds a small test balance until a hash-based post-quantum release signature to a payee with a VoP Match is verified; never on the payment path; migrates to a PLT lock under Enhanced PLL (Concordium roadmap Jan–Mar 2027) | [`<13231,0>`](https://ccdexplorer.io/testnet/instance/13231/0) ([CCDScan](https://testnet.ccdscan.io/?dcount=1&dentity=contract&daddress=13231)) |
| Transport | X25519MLKEM768 | hybrid key exchange | Negotiated at both edges (API and site) | `openssl s_client -connect payonce-api-n98a.onrender.com:443 -groups X25519MLKEM768` |

Scope, stated once: Concordium accounts and transactions sign with Ed25519 and stay with Concordium's account layer. PayOnce signs the **evidence** (records, roots, keys) and writes only hashes and public statements on chain.

### PQ History Witness (PVOHR1)

Every hour, and after each payment, PayOnce puts its whole hash-chained ledger (check answers, approvals, every post-quantum signed payment record) into an **RFC 6962 Merkle tree** (leaf prefix `0x00`, node prefix `0x01`). The root statement embeds the **last finalized Concordium block, read from a node and confirmed by a second public source (CCDScan)**, plus the SHA-256 of the previous root, so roots form a chain. Both post-quantum keys sign it, and an 82-byte `registerData` anchors it on Concordium (`PVOHR1 ‖ n ‖ tree_size ‖ merkle_root ‖ sha256(statement)`, hashes only). Signed roots are also exported into this repo ([`status/history/`](status/history)), so the evidence survives outside any single system.

```mermaid
flowchart LR
    A["Payment on Concordium<br/>pay_ccd block"] --> B["PVOPQ2 record<br/>ML-DSA-65 + SLH-DSA"]
    B --> C["Ledger entry<br/>(hash-chained)"]
    C --> D["RFC 6962 leaf<br/>0x00 ‖ entry"]
    D --> E["Merkle root n<br/>tree_size, prev root hash"]
    F["Finalized block<br/>node + CCDScan"] --> E
    E --> G["Root statement signed<br/>ML-DSA-65 + SLH-DSA-SHA2-192s"]
    G --> H["registerData PVOHR1<br/>82 bytes, anchored"]
    G --> I["status/history/ in this repo"]
    H --> J["npx payonce-pq-verify history<br/>signatures · chain · anchor · block · inclusion · consistency"]
```

| Endpoint | What it returns |
| --- | --- |
| [`/api/history/roots`](https://payonce-api-n98a.onrender.com/api/history/roots) | Signed roots, newest first, with checkpoint and anchor |
| [`/api/history/root/latest`](https://payonce-api-n98a.onrender.com/api/history/root/latest) | One root with both signatures |
| [`/api/history/inclusion/:recordId`](https://payonce-api-n98a.onrender.com/api/history/inclusion/26730) | RFC 6962 inclusion proof for a record (seq, entry hash, PQ record hash or payment tx) |
| [`/api/history`](https://payonce-api-n98a.onrender.com/api/history) · [`/api/pq/history`](https://payonce-api-n98a.onrender.com/api/pq/history) | The same list as `/roots` (aliases); `/api/history/latest` and `/api/pq/history/inclusion/:seq` work the same way |
| [`/api/history/consistency?from=1&to=2`](https://payonce-api-n98a.onrender.com/api/history/consistency?from=1&to=2) | RFC 6962 consistency proof: root *n* only appends to root *m* |
| [/app/proof/history](https://payonce-tau.vercel.app/app/proof/history) | In-browser root verification, the roots timeline and **"Try to rewrite history"** |

Root 1 anchor [`8ec2e323…`](https://ccdexplorer.io/testnet/transaction/8ec2e32326d07d1d9ae2ccd2803612cd116176f2f4124a5b45f0bbf9ffaf7eb8) · root 2 anchor [`5a532fe9…`](https://ccdexplorer.io/testnet/transaction/5a532fe908d27f7c8305070942cf72ecfd6ed06d723e221d0126b92620f60680).

### Agents can require it

| Mechanism | What it does |
| --- | --- |
| [`/.well-known/agent-keys.json`](https://payonce-tau.vercel.app/.well-known/agent-keys.json) | `agent-keys/v1`: PayOnce's PQ public keys, what each signs, and the PVOK2 anchors; also embedded as `pq_keys` in the A2A agent cards |
| MCP **`check_pq_readiness`** | One call before paying: has the payee bound a PQ key (PVOPB1), does its latest record verify, is that record inside a signed root ([`/api/pq/readiness?agent_id=1714`](https://payonce-api-n98a.onrender.com/api/pq/readiness?agent_id=1714&network=testnet) answers `ready: true`) |
| `require_pq=1` on any check | No PQ binding means not payable (`check_payee {require_pq: true}` over MCP) · [example](https://payonce-api-n98a.onrender.com/api/check-payee?payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&legal_name=devmo&require_pq=1) |
| Mandate rule **`require_pq_record`** | Optional rule in the buyer's signed spend mandate: the agent refuses a purchase without a valid PQ record, signs nothing, and logs `refused_by_mandate_rule` ([`/api/x402/purchases`](https://payonce-api-n98a.onrender.com/api/x402/purchases)) |
| MCP `verify_pq_receipt`, `verify_pq_binding` | Verify a record or a payee binding from inside any agent |

### Pinned key fingerprints

A verifier should not take keys from the same place as the records. These fingerprints are pinned in the verifier package, in this README and on chain (PVOK1), so a check never depends only on the system it checks.

| Key | SHA-256 of the public key | Signs |
| --- | --- | --- |
| ML-DSA-65 (FIPS 204) | `f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985` | PVOPQ2, PVOPQ1, PVOHR1 |
| SLH-DSA-SHA2-128f (FIPS 205) | `3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759` | PVOPQ2, PVOPQ1 |
| SLH-DSA-SHA2-192s (FIPS 205, category 3) | `89065c0fcb6464e3e5a29a95f0401aed7410b6a62b969a8dcde9adc8c4dfb128` | PVOHR1 history roots |

### Verify it without trusting us

[`payonce-pq-verify`](packages/payonce-pq-verify) is an open CLI, library and stdio MCP server ([npm](https://www.npmjs.com/package/payonce-pq-verify)). Output below is a real run on 9 Dec 2026, 19:50 UTC (21:50 Cairo):

```console
$ npx payonce-pq-verify history
PVOHR1 History Witness: root 28 of 28, record 30324

ok    All 28 roots form a hash chain (each statement embeds the previous root's SHA-256)  (sha256)
ok    ML-DSA-65 public key equals the fingerprint pinned in this package  (sha256)  [f20389a34b261691]
ok    SLH-DSA-SHA2-192s public key equals the fingerprint pinned in this package  (sha256)  [89065c0fcb6464e3]
ok    Root 28: the statement recomputes from its fields  (sha256)  [PVOHR1|testnet|28|30330|3ee1d41f6c36f7880ebbad62]
ok    Root 28: ML-DSA-65 signature verifies (FIPS 204, category 3)  (ml-dsa)
ok    Root 28: SLH-DSA-SHA2-192s signature verifies (FIPS 205, category 3)  (slh-dsa)
ok    Root 28: anchored on Concordium testnet (registerData PVOHR1, 82 bytes, sent by the PayOnce account)  (sha256 + concordium-history)  [72acf1f67965297b]
ok    All 28 roots: each anchor transaction is finalized on Concordium testnet with that root's 82-byte PVOHR1 fingerprint, sent by the PayOnce account  (sha256 + concordium-history)  [1:8ec2e323 2:5a532fe9 3:455645ee 4:dc5fecd7 5:c1586a43 6:bb5fb007 7:c4c56dc7 8:890de829 9:6f946cdc 10:9c972f6f 11:76c5d996 12:9e598d7a 13:5697ffeb 14:97bf400d 15:0bab7f1a 16:d8a19d03 17:00c01d4c 18:1a34631a 19:a5c99986 20:34e746d7 21:bbab0881 22:012f77d3 23:9d3dce0c 24:88a9891b 25:bb7f3cc0 26:0e0b4a52 27:5e68d028 28:72acf1f6]
ok    Root 28: the signed block 51892550 has the same hash on a public Concordium indexer today  (concordium-history)  [2724af57bb8114e0]
ok    Record 30324 (post-quantum signed payment record): the ledger row recomputes to its entry hash  (sha256)  [53457aab5bf5f1e4]
ok    Record 30324 is inside signed root 28 (RFC 6962 inclusion, 12 hashes, tree of 30330)  (sha256)
ok    Root 28 only appends to root 1 (RFC 6962 consistency, 26951 -> 30330 entries)  (sha256)

OK (12/12)
```

```sh
npx payonce-pq-verify all                # the 10 checks in one run: demo, attacks, reconcile, cross-check, history, receipt, binding, head, ledger, cosign
npx payonce-pq-verify history --tamper   # one byte of a past record edited: FAILED (inclusion breaks)
npx payonce-pq-verify receipt --tx c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab   # OK (11/11)
npx payonce-pq-verify receipt --tx c057b8f0… --q-day      # only SHA-256 and post-quantum rows remain; all pass
npx payonce-pq-verify binding 3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue        # OK (6/6)
npx payonce-pq-verify head                                 # OK (5/5): both head signatures + the key anchor
```

In the browser: [/app/proof/quantum](https://payonce-tau.vercel.app/app/proof/quantum) verifies a PVOPQ2 record client-side, then lets you **flip the Q-day switch** (only hash-based and post-quantum checks remain) or tamper with the payee and watch it fail.

### Concordium's three threats, mapped

| Threat | Concordium's plan | PayOnce today |
| --- | --- | --- |
| **Forged signatures** | Accounts move to FIPS 204 / FIPS 205 signatures | Payment evidence is post-quantum signed (PVOPQ2); payees bind their own ML-DSA-65 key (PVOPB1) and answer challenges (PVOPC1); CPQR-1.1 releases contract-held CCD only for a hash-based signature verified on chain |
| **A rewritten history** | PQC Attestation Layer, January 2027: validator attestations as anchors | PQ History Witness: dual-signed RFC 6962 roots embedding finalized blocks confirmed by two sources, chained, anchored, exported to the repo; inclusion and consistency proofs for any record |
| **Harvest now, decrypt later** | Open items for on-chain encryption | PayOnce writes **no ciphertext** on chain: every `registerData` is a SHA-256 digest or a public statement; transport negotiates X25519MLKEM768 |

Full map, Concordium's three questions answered and the message glossary: [docs/QUANTUM_THREAT_MAP.md](docs/QUANTUM_THREAT_MAP.md) · specification: [PQ_SPEC.md](PQ_SPEC.md) · threat model: [THREAT_MODEL.md](THREAT_MODEL.md).

### Co-signer approval (PVOCS1)

A dedicated Ed25519 co-sign key, separate from the payer key and the fee-sponsor key, signs an approval over every `pay_ccd` payment intent (payer, payee, payable, amount, book, parameter hash) before the sponsored transaction is prepared. The approval is stored and public.

Before it signs, the co-signer reads the payer agent on the CIS-8004 registry `<12802,0>` at the last finalized block (Active, badge valid, card hash equal to the on-chain hash, agentWallet is the paying account), the seller agent on the payable and the payee verdict (Match); any failed read and the co-signer refuses, nothing is signed. The reads (registry, token id, block hash, card hash, each check) are inside the signed approval, and the approval hash is a PQ ledger entry covered by the RFC 6962 history roots: `npx payonce-pq-verify cosign <payable_id|tx>`.

Live on testnet: buyer agent 1488 paid invoice 10765 (0.03 CCD) with registry-checked approval `981eaef3…` ([pay_ccd `a1900d71…`](https://ccdexplorer.io/testnet/transaction/a1900d7197936860bfb79736393193925256f665d2ced22578e550f4e6a3525e), ledger seq 29339, history root 15; `cosign` 27/27); on the same invoice the revoked agent 44 was refused (`agent_revoked`), nothing signed or paid. Record: [docs/proof/cosign-registry-testnet-run.json](docs/proof/cosign-registry-testnet-run.json).

| Endpoint | What it returns |
|---|---|
| [`/api/cosign/key`](https://payonce-api-n98a.onrender.com/api/cosign/key) | The co-signer public key and its id |
| `/api/cosign/approval/:id` | One approval with its verification |
| `/api/cosign/payable/:seller/:id` | The approval issued for that payable |
| `/api/cosign/for/:payable_id\|:tx` | The approval for a payable or a pay_ccd transaction, with its ledger row |
| `/api/cosign/refusals` | Refused intents and what the co-signer read; nothing signed |
| `POST /api/cosign/verify` | Verify any approval document against the published key |

Offline check: the message is `"PVOCS1\n" + canonicalJson(intent)` and the signature is Ed25519 over its UTF-8 bytes, verified with `public_key_hex` from `/api/cosign/key`. Receipts carry a `co_signature` pointer when an approval exists for the payable.

### CPQR-1.1: Concordium PQ Release

A release condition, authored by PayOnce: a CPQR release executes only for a **WOTS+ (w=16, SHA-256) one-time signature** from the owner's registered post-quantum key (Merkle tree of one-time keys), **verified on chain by the contract**, to a payee with a recorded VoP Match. In v1.1 a valid signature always consumes its one-time key, the last key is reserved for rotation, every digest includes the network id, a committed next key allows time-locked recovery, roots are never reused, and every refused attempt is recorded on chain. The same module carries the non-custodial **PQ Agent Mandate**. No payment path routes through a contract balance: `pay_ccd` forwards the exact amount to the payee in the same call and the contract asserts its own balance is zero afterwards; CPQR-1.1 is the reference for a post-quantum release condition, with its production path on Protocol-Level Locks.

| | |
| --- | --- |
| Reference contract (testnet) | CPQR-1.1 [`<13231,0>`](https://ccdexplorer.io/testnet/instance/13231/0) ([CCDScan](https://testnet.ccdscan.io/?dcount=1&dentity=contract&daddress=13231)) (`cpqr_v1_1`), verifiable module `564af2bd…148e640d`; v1 history [`<13228,0>`](https://ccdexplorer.io/testnet/instance/13228/0) |
| A post-quantum release | [`0b59b6f0…`](https://ccdexplorer.io/testnet/transaction/0b59b6f08ad5df7af621e76ae02b7a24c0a2f58bb62b4246fd9f841fedc045cb): 1 CCD to devmo, one-time key 1, 7,660 NRG |
| Attacks refused on chain | v1.1: exact replay, re-aimed signature, forged signature, reserved last key · v1: [7 refused transactions](docs/proof/PQ_GATED_RELEASE.md#attack-suite-all-refused-on-chain) |
| Key lifecycle on chain | rotation, emergency recovery started, cancelled, restarted and finished after its time lock: [run journal](docs/proof/cpqr-v1-1-testnet-run.json) |
| Public challenge | [Break the Vault](docs/challenge/BREAK_THE_VAULT.md), live at [/app/proof/vault](https://payonce-tau.vercel.app/app/proof/vault): change a signature byte, swap the payee or re-aim a lock and ask `POST /api/cpqr/verify` |
| Tooling | `npx payonce-pq-verify cpqr keygen\|register\|sign\|verify\|status` · `import { verifyReleaseV11 } from 'payonce-pq-verify/cpqr-mandate'` · MCP `concordium_pq_get_mandate`, `concordium_pq_check_payment`, `concordium_pq_verify_release` |
| Spec and path | [docs/CPQR-1.md](docs/CPQR-1.md), including the production path on Concordium Protocol-Level Locks ([§10](docs/CPQR-1.md#10-production-path-protocol-level-locks)) · [/protocol](https://payonce-tau.vercel.app/protocol) |

## 12. Attack scoreboard

<!-- scoreboard:start (generated by tools/proof/readme-headline.mjs) -->
**25 of 25 anchored attacks refused on chain, every one with the exact refusal code the contract defines for it; a badge check alone stops 2.** This is the executed set (live on-chain runs, anchored): the attack set was anchored [before the run](https://ccdexplorer.io/testnet/transaction/5e64e8cae9b81d155bd58f6e2a5ae06cb259b73c0cfebd33cf123cc52fa4eab7) and the run [after it](https://ccdexplorer.io/testnet/transaction/550cc4f64b452219c5ffbbd689ab7c5ec6de93b7f95b2a042d8b31cd2b80efdf), including a same-name pair: two agents with valid badges and the same name, where only the bound payee is paid. The 41-attack live catalogue in the live table above re-runs on demand against the same contract; the command line below prints 26 rows (the 25 attacks plus 1 honest control that pays). 8 payments carry a chain receipt (PCR1) that anyone can re-derive.

```bash
npx payonce-pq-verify attacks     # re-runs every row on a Concordium node, badge-only baseline per row
npx payonce-pq-verify demo        # each payment re-derives to the receipt hash its anchor carries
npx payonce-pq-verify reconcile   # walks the receipt anchors from the newest back to the first
```

In the browser: [scoreboard and Run it live](https://payonce-tau.vercel.app/app/proof/break) · [re-derive a receipt from chain](https://payonce-tau.vercel.app/verify/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4)
<!-- scoreboard:end -->

The live catalogue behind the **41/41** has five groups, each refused with the code its layer defines: **24** contract attacks (dry runs of the exact transactions on the book: double pay, wrong amount, seller pays itself, changed payee, lookalike address, unbound or unacknowledged payee, cooling-off, outsider registers or revokes, and more), **9** payee-check attacks (one letter off, Cyrillic lookalike, impostor with the real name, close match paid by a click, forged approval, a stolen or edited business proof), **1** agent guard (an invoice that tells the agent to ignore its rules), **1** co-signer attack (a revoked registry agent tries to pay) and **6** PQ Bridge attacks (tampered record, missing PQ key, impersonated challenge, forged cross-chain binding). Run it yourself on the [judges page](https://payonce-tau.vercel.app/app/proof/judges#break-it) or at [/api/proof/attacks](https://payonce-api-n98a.onrender.com/api/proof/attacks).

Every row below is the exact transaction an attacker would send, executed by a Concordium node against the real contract on the demo book `<13173,0>`. The right column asks a simpler question: would an agent that only checks the official badge have stopped it?

<details open>
<summary><b>All attacks, with the badge-only baseline</b></summary>

<!-- attacks:start (generated by tools/proof/readme-live.mjs from verify/attack-run.json) -->
| Attack | Contract answer expected | Badge check alone |
| --- | --- | --- |
| Pay an invoice that is already paid | `-5` | **lets it through** |
| Pay a different amount than the invoice | `-6` | **lets it through** |
| Pay an invoice number that does not exist | `-3` | **lets it through** |
| Seller pays its own invoice (wash / fake volume) | `-27` | **lets it through** |
| Payee details changed after the invoice was issued, then the old invoice is paid | `-31` | **lets it through** |
| A strict buyer pays a seller it never approved | `-19` | **lets it through** |
| Someone else pays an invoice locked to the buyer agent | `-21` | **lets it through** |
| Invoice to a lookalike address of the real payee (alias, same first 29 bytes) | `-28` | **lets it through** |
| Invoice to an account that was never proposed | `-28` | stops it |
| Invoice to a payee that was proposed but never accepted | `-28` | stops it |
| Register an invoice that is already past due (backdated) | `-7` | **lets it through** |
| Re-register an existing invoice number with new details | `-2` | **lets it through** |
| Register with an agent token that does not exist | `-8` | **lets it through** |
| An outsider registers an invoice with the seller's agent token | `-10` | **lets it through** |
| Accept a payee binding nobody proposed | `-32` | **lets it through** |
| Accept a proposal with a different name proof (anchor) | `-33` | **lets it through** |
| Accept an older or newer version of the proposal | `-34` | **lets it through** |
| An outsider revokes the real payee's binding (denial of payment) | `-35` | **lets it through** |
| Agent records a No-match verdict as its acknowledgment | `-36` | **lets it through** |
| Agent records Unverified as its acknowledgment | `-36` | **lets it through** |
| Agent acknowledges a payee version that is not on the book | `-34` | **lets it through** |
| The payee acknowledges itself on behalf of buyers | `-27` | **lets it through** |
| Pay a freshly bound impostor during the cooling-off | `-29` | **lets it through** |
| A second payment really sent | `-5` | **lets it through** |
| Pay "PayOnce Seller" at an account that holds a valid badge with the same name (agent #2086) | `-28` | **lets it through** |
| Pay "PayOnce Seller" at the real seller account (agent #1476): the control row | `accepted` | **lets it through** |
<!-- attacks:end -->
</details>

<table>
<tr>
<th width="50%">✅ A "Verified by Concordium" badge DOES</th>
<th width="50%">❌ A badge check alone DOES NOT</th>
</tr>
<tr>
<td valign="top">

- Say an agent is on the Concordium Agent Registry, Active, and owned by a given account.
- Link that account to an identity a Concordium identity provider issued.

</td>
<td valign="top">

- Say the account on this invoice is the payee you meant to pay (**the payee check does**).
- Stop a second badged agent that copies the same name.
- Stop paying twice, the wrong amount, or an invoice whose payee was changed.
- Give spending authority: that comes from the signed mandate, not from the badge.

</td>
</tr>
</table>

PayOnce uses the badge **and** adds the payee check. More refusals, live: the 41-attack catalogue ([`/api/proof/attacks`](https://payonce-api-n98a.onrender.com/api/proof/attacks)), the no-wallet [Try to fool it](https://payonce-tau.vercel.app/app/proof/break) page with **Run it live**, the [60-second run](https://payonce-tau.vercel.app/demo) (Match paid [`9017c75b…`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e), forced impostor refused −29 [`6bfe195c…`](https://ccdexplorer.io/testnet/transaction/6bfe195c14a8d82295b4a127fb3ab634a27761ce92f7f12aee063b9ff0654ced), second payment refused −5 [`d91e7611…`](https://ccdexplorer.io/testnet/transaction/d91e7611d894d88092d600e97c83e3c9c08cc9d94a8ca0e423348b92f9ccb021)).

## 13. Built on Concordium

| Concordium component | How PayOnce uses it | Proof |
| --- | --- | --- |
| **CIS-8004 Agent Registry** + "Verified by Concordium" badge | Seller #1476, buyer #1488, seller 2 #1506, service #1554, business-owned #1714 and open seller #1553 on the official registry `<12802,0>`; cards pinned with `setAgentURI`; badges read through the official registry MCP; the contract reads the registry (`agentOf`) in the same transaction | [/audit](https://payonce-tau.vercel.app/audit) · [registry `<12802,0>`](https://ccdexplorer.io/testnet/instance/12802/0) |
| **Agent-card audit** | Every PayOnce card checked live against the registry: five registry checks, card fields, endpoints, badge; the newest outside badged agent is checked by our buyer and our buyer is checked back | [/audit](https://payonce-tau.vercel.app/audit) · [`/api/agents/audit`](https://payonce-api-n98a.onrender.com/api/agents/audit) · [`/api/a2a/outside`](https://payonce-api-n98a.onrender.com/api/a2a/outside) |
| **CIS-8 keys** | Who controls each agent's signing key (`owner_of_key`), shown next to the identity owner and the payment wallet | [`/api/cis8/key?token=1714`](https://payonce-api-n98a.onrender.com/api/cis8/key?token=1714) · [/controls](https://payonce-tau.vercel.app/controls) |
| **Concordium ID / Verify and Access** | Payees prove their verified legal name with a Concordium identity proof: a company with its business identity (`legalName` + `legalCountry`), or a person who chooses to reveal their own legal name; 18+ age proof, consent anchors (VRA request + VAA audit record) on a Close match | devmo bound [`1946b8c3…`](https://ccdexplorer.io/testnet/transaction/1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3) · VRA [`8034227e…`](https://ccdexplorer.io/testnet/transaction/8034227e36ea2ef54f5a8a6edfd8d9486623c966f7776b9621375b76563e1b68) · VAA [`b3cea039…`](https://ccdexplorer.io/testnet/transaction/b3cea039dc2f9f1295ca683220611f009bbaa94efe69c614bbd6c071e9e14e6e) |
| **Business identity (Test IDP (Business))** | Concordium's testnet business identity provider: devmo's account holds it and owns agent #1714 | register [`ffe7d177…`](https://ccdexplorer.io/testnet/transaction/ffe7d1771206f288de9b3fa920b1875c26ae8a1befb154d3f92dbb777cede339) · card [`616bb141…`](https://ccdexplorer.io/testnet/transaction/616bb1415545929c3206741c6ebb031e9e79a228c9a59ec5c5ce394d4b53be68) · [/claim](https://payonce-tau.vercel.app/claim) |
| **Sponsored transactions** | A dedicated fee sponsor co-signs first and pays the energy; the buyer pays only the invoice amount; sponsor, sellers and payer are separate accounts | [`/api/sponsor`](https://payonce-api-n98a.onrender.com/api/sponsor) · [SPONSOR_SEPARATION](docs/SPONSOR_SEPARATION.md) · sponsored vendor approval [`a51b2c4f…`](https://ccdexplorer.io/testnet/transaction/a51b2c4f3bc4107e44a35949610032087db02884861338da7d6e44110b25e19f) |
| **x402** | PayOnce sells `check_payee` for 0.01 CCD (402, then the verdict); a two-way gate verifies the buyer agent before settling; delivery reads the payment back from the chain; v2 conformance checked live | [sales](https://payonce-api-n98a.onrender.com/api/x402/sales) · [`d7899b4f…`](https://ccdexplorer.io/testnet/transaction/d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61) · [`/api/x402/compliance`](https://payonce-api-n98a.onrender.com/api/x402/compliance) |
| **Protocol-Level Tokens** | Same payee check on the testnet euro PLT EUDemo (reserve → transfer → confirm, pay-once) | [`7ddeb828…`](https://ccdexplorer.io/testnet/transaction/7ddeb8280c8e85dd42c2c691d1b308117d09cf0534cee7c02b18abb65a60eb8b) · [EUDEMO.md](docs/EUDEMO.md) |
| **MCP** (15 hosted tools) | `list_payables`, `check_payable`, `receipt`, `check_payee`, `preview_payment`, `check_x402_seller`, `get_payee_card`, `verify_pq_receipt`, `verify_pq_binding`, **`check_pq_readiness`**, `check_agent_badge`, `verify_agent_card`, `concordium_pq_get_mandate`, `concordium_pq_check_payment`, `concordium_pq_verify_release` | `https://payonce-api-n98a.onrender.com/mcp` · listed in the official MCP Registry |
| **A2A** | JSON-RPC `message/send`; agent cards served from the site and the API | `POST /a2a` · [`/.well-known/agent.json`](https://payonce-api-n98a.onrender.com/.well-known/agent.json) |
| **npm packages** | `payonce-check-payee` (CLI, library, `protect(x402Client)`), `payonce-mcp` (stdio bridge), `payonce-pq-verify` (verifier, library, stdio MCP); a GitHub Action | [check-payee](https://www.npmjs.com/package/payonce-check-payee) · [mcp](https://www.npmjs.com/package/payonce-mcp) · [pq-verify](https://www.npmjs.com/package/payonce-pq-verify) · [Action](https://github.com/mohamedwael201193/payonce-check-payee-action) |
| **Mainnet** | **Live on Concordium mainnet and testnet.** PayOnce agent **#5729** is Active on the mainnet registry `<10082,0>` with a valid badge; the v3 payee book **`<10115,0>`** runs the same verifiable module as testnet, with its payee bound and an invoice registered; `check_payee` reads mainnet identities with `network=mainnet`; the co-signer reads the mainnet registry before it approves; the post-quantum history root is anchored in agent #5729's registry entry | register [`40dab066…`](https://ccdexplorer.io/mainnet/transaction/40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9) · card [`ff00d057…`](https://ccdexplorer.io/mainnet/transaction/ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5) · book [`a450ab3a…`](https://ccdexplorer.io/mainnet/transaction/a450ab3a27769ece52fa81a3fd4f4fd2dcdbef7024a53f73b81912cbd5172751) · anchor [`0da803c3…`](https://ccdexplorer.io/mainnet/transaction/0da803c3ad5fc3e891fcd991e1849e9e438da62a8986a4bca5e46abfd901bf6f) · [/mainnet](https://payonce-tau.vercel.app/mainnet) · [MAINNET.md](docs/MAINNET.md) |
| **Verifiable build** | The v3 module is built in Concordium's pinned image with an embedded source link; CCDExplorer shows "Verified" | [module `8641046e…`](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946) · [VERIFIABLE_BUILD.md](docs/VERIFIABLE_BUILD.md) |

## 14. Screens: the flow in pictures

The product, screen by screen, in the order a payment happens: try it, check the payee, pay once, watch a repeat refused, verify the post-quantum signed receipt, and see it on mainnet. Click any picture to open it full size. Captured from the live site at 1440 px on 9 and 10 Dec 2026.

<table width="100%">
<tr>
<td colspan="2" align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>1 · Try it, no wallet</b></td>
</tr>
<tr>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/try-tour.png"><img src="docs/assets/screens/try-tour.png" alt="The /try guided tour: one click starts a live run, no wallet needed" width="100%"></a><br>
  <b>Try it: the guided tour (/try)</b><br>
  <sub>Ten chapters, one click to a live run. Your browser checks the payee, watches the refusals and verifies the post-quantum signed receipt.</sub>
</td>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/landing.png"><img src="docs/assets/screens/landing.png" alt="Landing page with a live payee check in the first screen" width="100%"></a><br>
  <b>Landing: a live payee check on the first screen</b><br>
  <sub>Pick an example or type an invoice name and account; the answer comes live from Concordium testnet.</sub>
</td>
</tr>
<tr>
<td colspan="2" align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>2 · Check the payee</b></td>
</tr>
<tr>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/app-dashboard.png"><img src="docs/assets/screens/app-dashboard.png" alt="App home: two doors, five steps and live tiles" width="100%"></a><br>
  <b>App home: five steps from wallet to receipt</b><br>
  <sub>Connect a wallet or try it now, check a payee, preview what the contract will do, pay once, keep the receipt.</sub>
</td>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/audit.png"><img src="docs/assets/screens/audit.png" alt="Live audit: agent cards checked against Concordium's registry, all passing" width="100%"></a><br>
  <b>Live audit: every agent card against the registry</b><br>
  <sub>Each PayOnce agent card is checked against Concordium's official registry, mainnet agent #5729 included.</sub>
</td>
</tr>
<tr>
<td colspan="2" align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>3 · Pay once</b></td>
</tr>
<tr>
<td colspan="2" align="center">
  <a href="docs/assets/screens/receipt.png"><img src="docs/assets/screens/receipt.png" alt="Receipt re-derived from the chain: every check marked ok" width="70%"></a><br>
  <b>Receipt re-derived from the chain</b><br>
  <sub>Your browser rebuilds the PCR1 receipt from Concordium's public endpoints and matches its hash with the anchor on chain.</sub>
</td>
</tr>
<tr>
<td colspan="2" align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>4 · Refused repeat</b></td>
</tr>
<tr>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/scoreboard.png"><img src="docs/assets/screens/scoreboard.png" alt="Try to fool it: attack scoreboard with the badge-only column" width="100%"></a><br>
  <b>Try to fool it: the attack scoreboard</b><br>
  <sub>Each row is the exact transaction an attacker would send, run by a Concordium node, next to what a badge check alone would do.</sub>
</td>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/for-judges.png"><img src="docs/assets/screens/for-judges.png" alt="For judges page: live tiles and a three-step path" width="100%"></a><br>
  <b>For judges: check it in three steps</b><br>
  <sub>Try a check, run every attack live, verify it yourself. Every number is read live from the API with its read time.</sub>
</td>
</tr>
<tr>
<td colspan="2" align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>5 · Post-quantum signed receipt</b></td>
</tr>
<tr>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/post-quantum.png"><img src="docs/assets/screens/post-quantum.png" alt="Post-quantum page: a payment record verified in the browser with the Q-day switch" width="100%"></a><br>
  <b>Post-quantum record with the Q-day switch</b><br>
  <sub>A real payment record verified in your browser; flip Q-day to see which checks hold and tamper with the payee to watch it fail.</sub>
</td>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/history-witness.png"><img src="docs/assets/screens/history-witness.png" alt="History witness page: signed root verified in the browser" width="100%"></a><br>
  <b>PQ History Witness: one signed root</b><br>
  <sub>Every record and the Concordium block it relied on under one ML-DSA-65 + SLH-DSA signed root, verified in your browser.</sub>
</td>
</tr>
<tr>
<td colspan="2" align="left" style="background-color:#FFF3E8; border-left:4px solid #EA580C;"><b>6 · Mainnet</b></td>
</tr>
<tr>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/mainnet-agent.png"><img src="docs/assets/screens/mainnet-agent.png" alt="PayOnce mainnet agent #5729 Active with a valid Concordium badge" width="100%"></a><br>
  <b>Mainnet agent #5729: Active, badge valid</b><br>
  <sub>PayOnce's agent on the official mainnet CIS-8004 registry, with its registration and card pin on CCDScan.</sub>
</td>
<td width="50%" valign="top" align="center">
  <a href="docs/assets/screens/mainnet-match.png"><img src="docs/assets/screens/mainnet-match.png" alt="Mainnet payee check: Match on the mainnet payee book" width="100%"></a><br>
  <b>Mainnet payee check: Match</b><br>
  <sub>The live mainnet check on payee book <code>&lt;10115,0&gt;</code>: the payee is bound by its identity name proof from Digital Trust Solutions, and invoice #2 is already paid.</sub>
</td>
</tr>
</table>

## 15. Every feature

Grouped the way Concordium describes trusted agents: identity, payments, accountability, plus post-quantum. Each group opens.

<details open>
<summary><b>1 · The payee check (Verification of Payee)</b></summary>

| Feature | What it does | Where |
| --- | --- | --- |
| `check_payee`, four answers | Match, Close match, No match, Not possible for "this account ↔ the name on the invoice" (EU Reg 2024/886 outcomes) | `GET /api/vop/check`, `GET /api/check-payee` · [Try a check](https://payonce-tau.vercel.app/try) · [example: devmo → MATCH](https://payonce-api-n98a.onrender.com/api/vop/check?seller=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo) |
| Payee book v3 (verifiable build) | Payee proposes and accepts its own binding over an identity anchor; cooling-off on chain; buyer acknowledgment; pay-once; refusal codes −28 … −36 | [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0) demo · [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0) live |
| Business identity payees | Company proofs accept business identity providers only and reveal `legalName` + `legalCountry`; personal-identity company proofs are refused | [/claim](https://payonce-tau.vercel.app/claim) |
| Name proof from the payee's own wallet | Verify and Access V1 (Browser Wallet) or Web3 ID (CryptoX); the key stays in the wallet | `/api/wallet/payee-proof/verify` |
| Preview before you pay | Verdict plus node dry runs of `register_payable`, `acknowledge_payee`, `pay_ccd`; decision `pay`, `pay_after_acknowledgment`, `person_decides`, `do_not_pay` or `retry`; nothing signed | `GET /api/vop/preview` · MCP `preview_payment` |
| Close match → wallet-signed approval | The payer's wallet signs payee, name, amount, verdict evidence hash, invoice hash and expiry | `POST /api/approvals/request`, `/api/approvals/:id/verify` |
| Close-match consent anchor | VRA whose challenge is the SHA-256 of the consent text, answered by the owner's presentation, then VAA | VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d) · VAA [`2cd445a4…`](https://ccdexplorer.io/testnet/transaction/2cd445a4f912b076a3cee5d00ac22367fcc718d8519da820e0fe472a5628d006) |
| Consent bound to exact terms | An approval covers only the payer, amount, asset, payee and payable it was anchored for; a replay on changed terms is refused with `consent_terms_mismatch` | `api/src/consent.mjs` |
| Invoice parser | Deterministic extraction of payee name, account, amount and reference, then `check_payee` | `POST /api/invoices/parse` |
| Payee page and embeddable badge | Public page and JSON card for any account: name proof, book status, bind tx, live check; SVG / Markdown / HTML badge | [/p/devmo](https://payonce-tau.vercel.app/p/3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue) · `GET /api/badge/:account.svg` |
| Verdict ledger | Every verdict and approval hash-chained; head anchored (PVOH1 [`20eb614a…`](https://ccdexplorer.io/testnet/transaction/20eb614a6732100e41d428baa730c97d9b2bceed048616d4009d66606ce014e6)); dual-signed repair entries (PVOR1); compare-and-set appends | `GET /api/vop/ledger`, `/head`, `/verify` · `npx payonce-pq-verify ledger` |
| Delivery reference | The payer's wallet signs a delivery-note hash tied to one finalized payment | `POST /api/delivery-ref`, `GET /api/delivery-ref/:tx` |
| Mainnet identity check | `network=mainnet` reads the account's identity provider from a mainnet node | `/api/vop/check?…&network=mainnet` |
| Same-name search | Whole-registry search for agents with the same or a similar name, shown as facts | [`/api/registry/lookalikes`](https://payonce-api-n98a.onrender.com/api/registry/lookalikes?name=PayOnce%20Seller&network=testnet) |
</details>

<details>
<summary><b>2 · Payments, contracts and rails</b></summary>

| Feature | What it does | Where |
| --- | --- | --- |
| Pay-once registries v2 / v2.1 | First pay-once books (CCD and PLT reserve/confirm, `record_payment_tx`) | [`<13150,0>`](https://ccdexplorer.io/testnet/instance/13150/0), `<13152,0>` · v2 payment [`7c204f0b…`](https://ccdexplorer.io/testnet/transaction/7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197) |
| Strict vendor list | A payer sets `set_strict`; paying an unapproved seller is refused (−19) | v2.x and v3 entry points |
| EUDemo PLT rail | The same payee check on the testnet euro token, buyer pays no fees | [EUDEMO.md](docs/EUDEMO.md) |
| Sponsored relayer | PayOnce's sponsor co-signs first, the wallet adds the sender signature (`sendSponsoredTransaction`) | `POST /api/relay/prepare`, `/build`, `/submit` |
| Dedicated fee sponsor | A separate sponsor account pays energy for the relayer, x402 facilitator and fee payer; sellers stay `payTo`; balance and safeguards public | [`/api/sponsor`](https://payonce-api-n98a.onrender.com/api/sponsor) |
| Own-wallet desk | Balance, a one-time 2 CCD starter drop, an invoice addressed to the visitor, the exact `pay_ccd` | used by Run it and the guided path |
| Amount choice and sponsored fee | The payer sets 0.1 CCD up to the invoice; PayOnce sponsors the network fee | [/app/pay](https://payonce-tau.vercel.app/app/pay) · [FEES.md](docs/FEES.md) |
| Verifiable build pipeline | Pinned Concordium image, embedded source link, local verify, CI jobs `verify-v3-module`, `verify-v3-build` | `scripts/verifiable-build.sh` |
| CPQR-1.1 release condition | See [CPQR-1.1](#cpqr-11-concordium-pq-release) | [`<13231,0>`](https://ccdexplorer.io/testnet/instance/13231/0) ([CCDScan](https://testnet.ccdscan.io/?dcount=1&dentity=contract&daddress=13231)) |
</details>

<details>
<summary><b>3 · Agents, identity and the registry</b></summary>

| Feature | What it does | Where |
| --- | --- | --- |
| Badged PayOnce agents | #1476, #1488, #1506, #1554, #1714, #1553 on `<12802,0>`; cards v5 pinned for #1476, #1506, #1488 | [docs/REGISTRY.md](docs/REGISTRY.md) · [/audit](https://payonce-tau.vercel.app/audit) |
| Business-owned agent #1714 | Registered from an account holding a Test IDP (Business) identity; separate payment wallet; CIS-8 key | see [Built on Concordium](#13-built-on-concordium) |
| Mainnet agent #5729 | Active on mainnet `<10082,0>`, badge valid; its payee book `<10115,0>` takes wallet payments on [/mainnet](https://payonce-tau.vercel.app/mainnet) and `/app/mainnet` | [`/api/mainnet`](https://payonce-api-n98a.onrender.com/api/mainnet) |
| Testnet / Mainnet switch | One switch in the site header and the app sidebar (remembered, shareable with `?network=mainnet`). Mainnet shows only mainnet data: live mainnet payee check, registry `<10082,0>`, agent #5729 and the history anchor, with mainnet explorer and CCDScan links. Payments refuse a wallet on the other network before anything is signed | [/app/mainnet](https://payonce-tau.vercel.app/app/mainnet?network=mainnet) |
| Mainnet API | `?network=mainnet` on `/api/network`, `/api/vop/check`, `/api/check-payee`, `/api/history`, `/api/history/roots`, `/api/config`; a testnet route asked for mainnet answers with the mainnet route list, never with testnet data | [`/api/network`](https://payonce-api-n98a.onrender.com/api/network?network=mainnet) · [`/api/history?network=mainnet`](https://payonce-api-n98a.onrender.com/api/history?network=mainnet) |
| Mainnet payee book and co-signer check | `<10115,0>` on mainnet: live binding, payable and contract-balance reads; `GET /api/mainnet/pay/check?payer=` runs the co-signer checks for a mainnet payer (registry agent #5729 on `<10082,0>`, payee binding, payable open, `pay_ccd` dry-run at the last finalized block) and refuses before anything is signed | [`/api/mainnet/book`](https://payonce-api-n98a.onrender.com/api/mainnet/book) · [/app/mainnet](https://payonce-tau.vercel.app/app/mainnet?network=mainnet) |
| Mainnet history anchor | The post-quantum signed history root, written on Concordium mainnet in PayOnce's own registry entry; re-checked from the chain by `npx payonce-pq-verify history --network mainnet` (mainnet transaction, registry value now, signed root, ML-DSA-65 + SLH-DSA signatures) | [`0da803c3…`](https://ccdexplorer.io/mainnet/transaction/0da803c3ad5fc3e891fcd991e1849e9e438da62a8986a4bca5e46abfd901bf6f) |
| Autonomous payer agent with a guard | NEAR AI planner with tool calling; policy outside the model: chain-bound payee, MATCH, cooled off, same version; bank-details-change messages refused | [/app/proof/agent](https://payonce-tau.vercel.app/app/proof/agent) · [`/api/agent/latest`](https://payonce-api-n98a.onrender.com/api/agent/latest) |
| Spend mandate | Buyer-signed: 0.1 CCD per purchase, 1 CCD total, until 12 Dec 2026, enforced before the agent signs | anchor [`20532cf4…`](https://ccdexplorer.io/testnet/transaction/20532cf4ef2ce8416f5c307510ac8893f9eadc1f9039a80d81653e98fa828a68) |
| Agent-to-agent badge check | `check_agent_badge` / `verify_agent_card`: registry read at the last finalized block, badge, card hash, `pay_to` vs agentWallet | `GET /api/a2a/agent-check` |
| Two-way verification | The store's agent verifies the buyer agent's badge before fulfilling | `/api/buyer-agent`, `/api/fulfilment/check` |
| Outside agent, both directions | The newest badged agent PayOnce does not run is checked by our buyer, and our buyer is checked back | [`/api/a2a/outside`](https://payonce-api-n98a.onrender.com/api/a2a/outside) |
| Outside agent-to-agent payment | An independent agent (public SDK + `payonce-check-payee`, own wallet) checked badge #1476 and devmo, acknowledged and paid on the demo book | ack [`f5387404…`](https://ccdexplorer.io/testnet/transaction/f53874045d281e467c104a8140b138005874334fd389c757550145bbbd841e9f) |
| Open seller onboarding | Wallet-signed listing, hosted agent cards, capped vendor rows, `/api/verify/payable` for any seller | `api/src/open-sellers*` |
| Three separate controls | Identity owner, signing-key controller, payment wallet, per agent, testnet and mainnet | [/controls](https://payonce-tau.vercel.app/controls) |
| Business claim | Challenge-bound business proof from the wallet (legalName and country only) | [/claim](https://payonce-tau.vercel.app/claim) |
| 18+ check | Age proof from the visitor's wallet or the hosted scoped prover, anchored (VRA [`e6aef7b7…`](https://ccdexplorer.io/testnet/transaction/e6aef7b7ff3c7f0f44e746b0d0a291a0a33e71e27fa94a343e125bc72b34224e), VAA [`d09eba87…`](https://ccdexplorer.io/testnet/transaction/d09eba87bcd7ff8a1f1ad8ac7e1d40eb53fa4ab0c008b2c4b000d161e13145a2)) | [/app/proof/age](https://payonce-tau.vercel.app/app/proof/age) |
| Registry census | How many registered agents meet the preconditions of a payee check, testnet and mainnet, refreshed by a GitHub Action | [/app/proof/census](https://payonce-tau.vercel.app/app/proof/census) · [`/api/census`](https://payonce-api-n98a.onrender.com/api/census) |
</details>

<details>
<summary><b>4 · x402, MCP, SDK and A2A</b></summary>

| Feature | What it does | Where |
| --- | --- | --- |
| `check_payee` over x402 | 402 for 0.01 CCD (fee sponsored), then the verdict | `GET /api/x402/check-payee` · [sales](https://payonce-api-n98a.onrender.com/api/x402/sales) |
| Two-way buyer gate | Registered agent, `agentWallet == payer`, valid badge and signed mandate before settling; a refused buyer gets 403 and is not charged | `GET /api/x402/agent-check-payee` |
| x402 delivery read-back | Delivery for a confirmed payment is read back from the chain, one delivery per payment | [`e0af30e1…`](https://ccdexplorer.io/testnet/transaction/e0af30e15bc128ca2ffee14c4c35eb2e6e2206669c42db7d20a1ad32c54cb51f) · [X402_PAID_CHECK.md](docs/proof/X402_PAID_CHECK.md) |
| x402 buyer for other sellers | Reads any seller's 402 and runs `check_payee` on every `payTo` before buying | MCP `check_x402_seller` · `buy_x402` (when payment is enabled) |
| x402 v2 conformance | Both paid routes checked live; 9 facilitator checks and 4 sponsor safeguards, one test each | [`/api/x402/compliance`](https://payonce-api-n98a.onrender.com/api/x402/compliance) |
| x402 receipt page | One invoice paid through x402, verified | [/app/agents/x402](https://payonce-tau.vercel.app/app/agents/x402) |
| Hosted MCP (15 tools) and A2A | See [Built on Concordium](#13-built-on-concordium); `pay_payable` and `buy_x402` when payment is enabled | `/mcp` · `/a2a` · [/app/agents/tools](https://payonce-tau.vercel.app/app/agents/tools) |
| `payonce-check-payee` | CLI and library with exit codes per verdict; `protect(x402Client, { network })` runs five checks fail-closed before any payment | [npm](https://www.npmjs.com/package/payonce-check-payee) |
| `payonce-mcp` | stdio bridge to the hosted MCP, including `check_pq_readiness` and the CPQR-1.1 mandate tools | [npm](https://www.npmjs.com/package/payonce-mcp) |
| `payonce-pq-verify` | Verifier CLI, library and stdio MCP: receipts, bindings, head, ledger, history, attacks, demo, reconcile, CPQR | [npm](https://www.npmjs.com/package/payonce-pq-verify) |
| GitHub Action | Fails the step unless the payee matches; `require-agent` input; protect gate workflow | [payonce-check-payee-action](https://github.com/mohamedwael201193/payonce-check-payee-action) |
| Official MCP Registry listing | `io.github.mohamedwael201193/payonce-check-payee` | [registry](https://registry.modelcontextprotocol.io/?q=io.github.mohamedwael201193%2Fpayonce-check-payee) |
| Machine-readable entry | `llms.txt` on the site and the API host | [/llms.txt](https://payonce-tau.vercel.app/llms.txt) |
</details>

<details>
<summary><b>5 · Post-quantum (PayOnce PQ Bridge)</b></summary>

| Feature | Where |
| --- | --- |
| PVOPQ2 payment records, auto-issued and backfilled; superseded records stay reachable (`?record=`, `?seq=`) | [`/api/pq/receipts`](https://payonce-api-n98a.onrender.com/api/pq/receipts) |
| PVOPQ1 ledger head, PVOK1 key anchor, PVOK2 owner-bound agent keys | [stack table](#the-pq-stack-at-a-glance) |
| PVOPB1 payee PQ key binding, PVOPC1 challenge, PVOXB1 cross-chain binding | `/api/pq/bind/*`, `/api/pq/payee/:account`, `/api/xchain/*`, `node api/scripts/verify-xchain.mjs` |
| PVOHR1 PQ History Witness with inclusion and consistency proofs | [/app/proof/history](https://payonce-tau.vercel.app/app/proof/history) |
| `check_pq_readiness`, `require_pq`, `require_pq_record`, `/.well-known/agent-keys.json` | [Agents can require it](#agents-can-require-it) |
| Quantum page with Q-day switch and tamper test | [/app/proof/quantum](https://payonce-tau.vercel.app/app/proof/quantum) |
| CPQR-1.1 release condition, PQ Agent Mandate, Break the Vault | [CPQR-1.1](#cpqr-11-concordium-pq-release) |
| Hybrid TLS X25519MLKEM768 at both edges | [stack table](#the-pq-stack-at-a-glance) |
</details>

<details>
<summary><b>6 · Accountability, proof and monitoring</b></summary>

| Feature | What it does | Where |
| --- | --- | --- |
| Who did what, per payment | Payer, fee sponsor, mandate, payee check, contract call, paid agent, post-quantum signed record, and Concordium's lawful route from agent to identity provider | [/accountability](https://payonce-tau.vercel.app/accountability) · [`/api/accountability/:tx`](https://payonce-api-n98a.onrender.com/api/accountability/c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab) |
| EU AI Act Art. 12 fields and export | Record-keeping fields per receipt (event time = payment time) and JSON / CSV export of the verdict ledger | `GET /api/vop/ledger/export` · [COMPLIANCE.md](docs/COMPLIANCE.md) |
| Chain receipts (PCR1) | Each payment re-derives from the chain to the receipt hash its anchor carries; anchors chained newest to first | [/verify/:tx](https://payonce-tau.vercel.app/verify/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4) · `npx payonce-pq-verify demo`, `reconcile` |
| Receipts verifier | Receipt checks per receipt; lookup follows the book the payment used (v2 and both v3 books) | [/app/receipt](https://payonce-tau.vercel.app/app/receipt) |
| Live attack catalogue (41) and anchored scoreboard | Node dry runs and finalized refusals, last-verified per attack; badge-only baseline per row | [Attack scoreboard](#12-attack-scoreboard) |
| Try to fool it | Tamper an invoice, pay twice, wrong amount, fraudster invoice, policy gate, injected instruction, Run it live | [/app/proof/break](https://payonce-tau.vercel.app/app/proof/break) |
| Executed baselines | Six policies, 12 scenarios × 3 runs, every decision scored | [baselines-latest.json](docs/proof/baselines-latest.json) · head-to-head on [/proof](https://payonce-tau.vercel.app/proof) |
| False-green benchmark | Impostor checks through the production checker | [`/api/proof/false-green`](https://payonce-api-n98a.onrender.com/api/proof/false-green) |
| Live claims check | Public claims re-checked over HTTP by GitHub every 6 hours, no keys | [status/check-live.json](status/check-live.json) · `node tools/census/check-live.mjs` |
| Status monitor and health | Keep-alive, badge continuity, node reads with retry and a labelled last-known cache | [`/api/status`](https://payonce-api-n98a.onrender.com/api/status) · `/api/health` |
| Public verification workflow | Unit tests, contract property and fuzz tests, clippy, cargo-audit, cargo-deny, npm audit, semgrep and live reads on GitHub runners | [workflow](https://github.com/mohamedwael201193/payonce/actions/workflows/public-verification.yml) · `bash qa/verify/verify.sh` |
| Security reviews log | Findings → fixes → tests → commits | [SECURITY_REVIEWS.md](SECURITY_REVIEWS.md) · [THREAT_MODEL.md](THREAT_MODEL.md) |
</details>

<details>
<summary><b>7 · The product: what a person does</b></summary>

| Feature | What it does | Where |
| --- | --- | --- |
| Landing with a live check | Light hero, two doors (no wallet / connect wallet), a real payee check in the first screen, live strip | [payonce-tau.vercel.app](https://payonce-tau.vercel.app) |
| No-wallet tour | One-click "Watch it live" run (payee check, impostor refused, pay once, second payment refused -5, post-quantum signatures verified in the browser, anchored root), printed receipts in every chapter, and a final proof screen with every mainnet and testnet explorer link | [/try](https://payonce-tau.vercel.app/try) |
| For judges | Live tiles with read times, "Run everything", a three-step path and the verifier commands | [/for-judges](https://payonce-tau.vercel.app/for-judges) |
| App home | Two doors first, a five-step stepper, live tiles, the receipt printer, Hire PayOnce | [/app](https://payonce-tau.vercel.app/app) |
| Guided wallet path | Connect → prove your name → become a payee → get paid → your turn to pay → your record, with sponsored transactions, x402 and the 18+ gate | [/app/guide?flow=1](https://payonce-tau.vercel.app/app/guide?flow=1) |
| Run it | Choose the payer (your wallet: Browser Wallet or CryptoX over QR; or the buyer agent) → real invoice → verdict → approve → paid once → receipt; second payment refused | [/app/agents](https://payonce-tau.vercel.app/app/agents) |
| Become a verified payee | Your wallet registers an agent on CIS-8004 (mint + pin card), signs the listing and registers an invoice; the buyer agent pays it once | [/app/get-paid/sell](https://payonce-tau.vercel.app/app/get-paid/sell) |
| Check a payee | Recorded payees with search, a live form for your own payee, preview chips | [/app/pay/check](https://payonce-tau.vercel.app/app/pay/check) |
| Agent payments, receipts, payee books | Recorded agent run, preview, mandate; receipt list and detail; demo and live books with approved suppliers | [/app/pay/agents](https://payonce-tau.vercel.app/app/pay/agents) · [/app/proof](https://payonce-tau.vercel.app/app/proof) · [/app/get-paid/books](https://payonce-tau.vercel.app/app/get-paid/books) |
| 60-second run | Six screens: Match payment, impostor stopped, forced pay refused, second pay refused (live run when fresh, otherwise a labelled recorded run) | [/demo](https://payonce-tau.vercel.app/demo) |
| App shell | Five sections (Home, Pay, Get paid, Agents, Proof), one-row proof sub-nav, mobile drawer and bottom bar; journey and history kept per connected account | `frontend/src/shell/` |
| How it works and FAQ | Problem, product preview and FAQ | [/how](https://payonce-tau.vercel.app/how) |
| Docs site | 19 pages (Start, App, Protocol, Reference), left nav, on-this-page, search, code tabs | [/docs](https://payonce-tau.vercel.app/docs) |
| Old addresses keep working | `/app/check`, `/app/wallet`, `/app/sell`, `/app/run`, `/app/x402`, `/app/vault`, `/dashboard` and others open their new home | `frontend/vercel.json` |
</details>

## 16. Architecture

```mermaid
flowchart TB
    subgraph Users["Who uses it"]
      H["People: site + app<br/>(Vercel)"]
      AG["AI agents: MCP · A2A · x402 · npm"]
      J["Anyone: npx payonce-pq-verify"]
    end
    subgraph API["PayOnce API (Render, Frankfurt)"]
      VOP["check_payee · preview<br/>verdict ledger"]
      X4["x402 seller + facilitator<br/>sponsor (fee payer)"]
      MCP["Hosted MCP (15 tools) · A2A"]
      PQB["PQ Bridge: PVOPQ2 records<br/>PVOHR1 history roots"]
      AUD["audit · controls · accountability<br/>census · status"]
    end
    subgraph Chain["Concordium"]
      BOOK["Payee books v3 13173,0 and 13172,0<br/>v2 13150,0"]
      CPQR["CPQR-1.1 vault 13231,0"]
      REG["CIS-8004 registry 12802,0<br/>mainnet 10082,0"]
      IDP["Concordium ID · Verify and Access"]
      RD["registerData anchors<br/>PVOH1 · PVOK1/2 · PVOPB1 · PVOHR1 · PCR1"]
      PLT["EUDemo PLT"]
    end
    H --> API
    AG --> API
    J --> Chain
    J --> API
    VOP --> BOOK
    VOP --> REG
    VOP --> IDP
    X4 --> BOOK
    X4 --> PLT
    PQB --> RD
    AUD --> REG
    H -. wallet signs .-> BOOK
    H -. wallet signs .-> CPQR
```

The agent (`agent/`) plans with NEAR AI but cannot override the guard: the payment rule lives outside the model and inside the contract.

## 17. Production, business and compliance

| Document | In one line |
| --- | --- |
| [PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) | Readiness table with owner, cost and exit test per row, plus the roadmap alignment with Concordium's dated plans |
| [PATH_TO_PRODUCTION.md](docs/PATH_TO_PRODUCTION.md) | The steps from the live mainnet book to payments at scale on mainnet, with costs in EUR |
| [BUSINESS_MODEL.md](docs/BUSINESS_MODEL.md) | Who pays for what: a live x402 price of 0.01 CCD per check, unit economics measured from `/api/fees`, pricing rules |
| [COMPLIANCE.md](docs/COMPLIANCE.md) | EU VoP (Reg 2024/886) mapping, AI Act Art. 12/19 field map, GDPR data map, DPIA-style table, STRIDE, non-custodial statement |
| [SPONSOR_SEPARATION.md](docs/SPONSOR_SEPARATION.md) | Sponsor, sellers and payer as separate accounts, live readings and a one-line exit test |
| [MAINNET.md](docs/MAINNET.md) | Live on mainnet and testnet: agent #5729, the mainnet book `<10115,0>`, the anchored history root and a copy-run re-check |
| [QUANTUM_THREAT_MAP.md](docs/QUANTUM_THREAT_MAP.md) | Concordium's three threats and three questions, answered for PayOnce |
| [FEES.md](docs/FEES.md) | Sponsored fees and the energy price on chain |

## 18. Re-run it yourself

No account, no keys. Node 20+.

```sh
# 1. The whole story: each payment re-derives to the receipt hash its anchor carries
npx payonce-pq-verify all          # everything below in one run; every row prints its source; one block hash cross-checked
npx payonce-pq-verify demo
npx payonce-pq-verify attacks      # every scoreboard row on a Concordium node, badge-only baseline per row
npx payonce-pq-verify reconcile    # walks the receipt anchors from the newest back to the first

# 2. Post-quantum, both networks
npx payonce-pq-verify history
npx payonce-pq-verify history --network mainnet   # the root written on Concordium mainnet
npx payonce-pq-verify receipt --tx c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab

# 3. A live payee check (devmo, a Test IDP (Business) payee): MATCH, payable
curl -s "https://payonce-api-n98a.onrender.com/api/vop/check?seller=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo"

# 4. The mainnet book, read live from Concordium mainnet
curl -s https://payonce-api-n98a.onrender.com/api/mainnet/book | jq '.live | {payee_binding: .payee_binding.value.status, payable_1: .payable_1.value.status.tag, agent: .seller_agent.value.status}'

# 5. Concordium's own badge check for the four service agents (expect "badge_valid":true four times)
for t in JyP9XawpXHMjTN5ocrA5a JyP9Y9nGU4KaM7DBDXRgm JyP9Xp5bhbLsQrw7yTyph JyP9UE8M6sTcxSaorAr8W; do
  curl -s "https://agent-registry-mcp.concordium.com/v1/check-badge/$t?network=testnet" | grep -o '"badge_valid":[a-z]*'
done

# 6. From source: a v2 payment, re-verified (ALL CHECKS PASS 10/10)
git clone https://github.com/mohamedwael201193/payonce && cd payonce
(cd backend && npm ci) && (cd api && npm ci)
cd api && node src/verify-payable-v2.mjs 10 7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197 --doc ../backend/test/invoices/invoice-010-v2-ccd.txt
```

From 0.5.1, when the native gRPC port 20000 does not answer within 5 s, the verifier reads the chain through the PayOnce gRPC-web relay (https://payonce-api-n98a.onrender.com) automatically; from 0.5.2, `demo` and `reconcile` continue through Concordium's public HTTPS endpoints (wallet-proxy and the CCDScan indexer) if the relay does not complete either. `--grpc-web <url>` still selects a relay explicitly.

**Use `check_payee` in your agent:**

```sh
npx payonce-check-payee <account> "<name>"                 # exit 0 match, 2 close match, 3 no match, 4 not possible
npx payonce-check-payee x402 <seller url> --name "Seller"  # read a seller's 402 for free, check its payTo
claude mcp add --transport http payonce https://payonce-api-n98a.onrender.com/mcp   # hosted MCP
claude mcp add payonce -- npx -y payonce-mcp                                        # local stdio bridge
```

```json
{ "mcpServers": { "payonce": { "command": "npx", "args": ["-y", "payonce-mcp"] } } }
```

```yaml
- uses: mohamedwael201193/payonce-check-payee-action@v1   # fails the step unless the payee matches
  with: { url: https://seller.example/api/paid, name: "Seller Name" }
```

More: [VERIFY.md](VERIFY.md) · [JUDGES.md](JUDGES.md) · [docs/DETAILS.md](docs/DETAILS.md).

## 19. Contracts and addresses

| Contract | Network | Address | Notes |
| --- | --- | --- | --- |
| Payee book v3, demo | testnet | [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0) | `payable_registry_v3`, module [`8641046e…`](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946) (verified) |
| Payee book v3, live | testnet | [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0) | same module; cooling-off 600 s, reservation 3,600 s |
| Payable registry v2 / v2.1 | testnet | [`<13150,0>`](https://ccdexplorer.io/testnet/instance/13150/0) · `<13152,0>` | earlier books, read-only evidence |
| CPQR-1.1 release condition | testnet | [`<13231,0>`](https://ccdexplorer.io/testnet/instance/13231/0) ([CCDScan](https://testnet.ccdscan.io/?dcount=1&dentity=contract&daddress=13231)) | `cpqr_v1_1`, module `564af2bd…148e640d`; v1 [`<13228,0>`](https://ccdexplorer.io/testnet/instance/13228/0) |
| CIS-8004 Agent Registry (official) | testnet | [`<12802,0>`](https://ccdexplorer.io/testnet/instance/12802/0) | CIS-8 key registry `<12801,0>` |
| PayOnce payee book v3 | mainnet | [`<10115,0>`](https://ccdexplorer.io/mainnet/instance/10115/0) | module `8641046e…` (same as testnet), registry `<10082,0>` |
| CIS-8004 Agent Registry (official) | mainnet | [`<10082,0>`](https://ccdexplorer.io/mainnet/instance/10082/0) | CIS-8 `<10081,0>`; PayOnce agent #5729 |

| Account role | Address |
| --- | --- |
| Seller (PayOnce Labs) | `42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB` |
| Business payee (devmo, Test IDP (Business)) | `3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue` |
| Buyer agent | `4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs` |
| Fee sponsor | `3Fue7Dp3yT1wqc5MT8aXvRJqqoi8Rmw2ufknhNz5oyr7ZVHzvc` |

---

## 20. Everything else, one click away

| Page | What is in it |
| --- | --- |
| [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md) | The problem, the four answers, the full sequence, the three controls per agent |
| [docs/NETWORKS.md](docs/NETWORKS.md) | Mainnet and testnet side by side: books, registries, transactions, identity providers |
| [docs/POST_QUANTUM.md](docs/POST_QUANTUM.md) | PQ stack, History Witness (PVOHR1), co-signer approval (PVOCS1), CPQR-1.1 release, pinned key fingerprints, how to verify |
| [docs/PROOF.md](docs/PROOF.md) | Live proof numbers and the attack scoreboard, generated from the live API |
| [docs/CONCORDIUM_INTEGRATION.md](docs/CONCORDIUM_INTEGRATION.md) | Every Concordium component used, with its proof |
| [docs/FEATURES.md](docs/FEATURES.md) | The complete feature list with proof for each |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/SCREENS.md](docs/SCREENS.md) | System diagram and screenshots |
| [docs/RERUN.md](docs/RERUN.md) · [docs/CONTRACTS.md](docs/CONTRACTS.md) | Every verification command; contract and account addresses |
| [docs/MAINNET.md](docs/MAINNET.md) · [docs/PATH_TO_PRODUCTION.md](docs/PATH_TO_PRODUCTION.md) | Measured costs, identity providers, fee payers, steps to go live |
| [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) · [docs/BUSINESS_MODEL.md](docs/BUSINESS_MODEL.md) · [docs/COMPLIANCE.md](docs/COMPLIANCE.md) | Readiness table, unit economics, EU VoP / AI Act / GDPR mapping |
| [docs/QUANTUM_THREAT_MAP.md](docs/QUANTUM_THREAT_MAP.md) · [docs/CPQR-1.md](docs/CPQR-1.md) · [PQ_SPEC.md](PQ_SPEC.md) | Concordium's three threats answered; the release-condition spec; the record format |
| [docs/REGISTRY.md](docs/REGISTRY.md) · [docs/FRIENDS_BECOME_A_PAYEE.md](docs/FRIENDS_BECOME_A_PAYEE.md) ([العربية](docs/FRIENDS_BECOME_A_PAYEE.ar.md)) · [docs/VERIFY_LEGACY_V2.md](docs/VERIFY_LEGACY_V2.md) | Registry badge evidence; become a payee in 5 minutes; the v2 verification guide |
| [docs/DETAILS.md](docs/DETAILS.md) · [docs/SPEC.md](docs/SPEC.md) · [THREAT_MODEL.md](THREAT_MODEL.md) · [SECURITY_REVIEWS.md](SECURITY_REVIEWS.md) · [VERIFY.md](VERIFY.md) | Long-form details, API spec, threat model, reviews, verification guide |

## 21. Repository map and credits

```
contracts/   Rust contracts: payable registry v2, v2.1, v3 and the CPQR vault
api/         HTTP API, payee check, verifier, PQ Bridge, history witness, MCP, A2A, x402
agent/       the payer agent and its guard
prover/      scoped age prover
frontend/    site, app and docs
packages/    payonce-check-payee · payonce-mcp · payonce-pq-verify · check-payee-action
verify/      anchored attack run and chain receipts
status/      CI artefacts: tests, live claims, history roots, agent keys
tools/       census, proof generators (the live blocks in this README and in docs/PROOF.md)
qa/          end-to-end runs and the public verification script
docs/        specs, proofs, production, business and compliance
```

Specs and reviews: [PQ_SPEC.md](PQ_SPEC.md) · [docs/CPQR-1.md](docs/CPQR-1.md) · [docs/SPEC.md](docs/SPEC.md) · [THREAT_MODEL.md](THREAT_MODEL.md) · [SECURITY_REVIEWS.md](SECURITY_REVIEWS.md) · [VERIFY.md](VERIFY.md).

Built for the Encode Club × Concordium Trusted Agents Hackathon. Licensed under Apache-2.0.

<p align="center"><b>Built by devmo</b></p>
