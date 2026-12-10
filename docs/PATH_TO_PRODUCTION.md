# PayOnce: path to production

PayOnce runs end to end on Concordium testnet, with its agent, payee book and anchored history root live on mainnet: payee check, wallet-signed Close-match approval with a Verify and Access consent anchor, pay-once payment, sponsored fees, x402 sales, official CIS-8004 agents with valid badges, post-quantum signed payment records and the CPQR-1.1 release module. This page is the concrete route from that product to payments at scale on mainnet and to Protocol-Level Locks. Every "today" row links its live proof.

Companion pages: [production readiness table](PRODUCTION_READINESS.md) (owner, cost and exit test per row, roadmap alignment) · [business model](BUSINESS_MODEL.md) · [compliance pack](COMPLIANCE.md) · [sponsor and seller separation](SPONSOR_SEPARATION.md) · [mainnet checklist](MAINNET.md) · [quantum threat map](QUANTUM_THREAT_MAP.md)

## 1. What production means for PayOnce

- **Invoices can name anyone. PayOnce checks who’s behind the account. Post-quantum signed receipt.** Paid exactly once, only to a verified match. PayOnce is Verification of Payee for AI agents on Concordium: every payment leaves a receipt signed with ML-DSA-65 and SLH-DSA (NIST FIPS 204/205) that anyone can verify. The check returns Match, Close match, No match or Not possible, the four EU Verification of Payee outcomes (Regulation (EU) 2024/886).
- **The record of who was paid, and why, stays verifiable after Q-day:** post-quantum signed (ML-DSA-65, FIPS 204, and SLH-DSA, FIPS 205) and anchored on Concordium.
- **Payments are non-custodial.** The PayOnce registry never holds user funds: `pay_ccd` forwards the payment to the payee in the same transaction, and the registry only records who was paid and whether the invoice was already paid. The CPQR-1.1 vault `<13231,0>` is a separate, opt-in release-condition contract; it is not on the payment path, and with Protocol-Level Locks its release check becomes a lock condition while the value sits in the lock.

## 2. Proven on testnet today

| Capability | Code | Live proof |
| --- | --- | --- |
| Payee check, four verdicts | `api/src/vop-service.mjs`, `api/src/vop.mjs` | [live book `<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0), [demo book `<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0) |
| Pay-once payment, contract forwards in the same transaction | `contracts/` v3 | [Match payment `9017c75b…`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e), [second payment refused -5 `d91e7611…`](https://ccdexplorer.io/testnet/transaction/d91e7611d894d88092d600e97c83e3c9c08cc9d94a8ca0e423348b92f9ccb021) |
| Business identity payee (Test IDP (Business)) | `api/src/payee-proof.mjs` | [devmo bound `1946b8c3…`](https://ccdexplorer.io/testnet/transaction/1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3) |
| Official CIS-8004 agents with valid badges | `api/src/mcp-client.mjs`, `api/src/agent-badge-a2a.mjs` | [registry `<12802,0>`](https://ccdexplorer.io/testnet/instance/12802/0); buyer #1488, seller #1476, seller 2 #1506, service #1554, business-owned #1714 |
| Agent-to-agent badge check, both directions with an outside registered agent | `api/src/agent-badge-a2a.mjs`, hosted MCP `check_agent_badge` | [run record](proof/a2a-outside-agent-20261204.json) |
| Close match → wallet-signed approval → Verify and Access consent anchor | `api/src/approvals.mjs`, `api/src/approval-consent.mjs` | VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d), VAA [`2cd445a4…`](https://ccdexplorer.io/testnet/transaction/2cd445a4f912b076a3cee5d00ac22367fcc718d8519da820e0fe472a5628d006) |
| x402 sale of `check_payee` with sponsored fee | `api/src/x402-seller.mjs` | [`d7899b4f…`](https://ccdexplorer.io/testnet/transaction/d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61) |
| PLT rail (EUDemo) with sponsored fees | `docs/EUDEMO.md` | [transfer `7ddeb828…`](https://ccdexplorer.io/testnet/transaction/7ddeb8280c8e85dd42c2c691d1b308117d09cf0534cee7c02b18abb65a60eb8b) |
| Post-quantum signed payment record (PVOPQ2) | `api/src/pq-attest.mjs` | [PQ key anchor `498da77f…`](https://ccdexplorer.io/testnet/transaction/498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984) |
| CPQR-1.1 post-quantum release condition + PQ agent mandate | `contracts/` cpqr_v1_1, `docs/CPQR-1.md` | [`<13231,0>`](https://ccdexplorer.io/testnet/instance/13231/0) |
| Mainnet read path, live | `api/src/vop-mainnet.mjs`, `api/src/mainnet-overview.mjs` | [`/mainnet`](https://payonce-tau.vercel.app/mainnet) · [`GET /api/mainnet`](https://payonce-api-n98a.onrender.com/api/mainnet) · mainnet registry [`<10082,0>`](https://ccdexplorer.io/mainnet/instance/10082/0) · `GET /api/vop/check?network=mainnet&payee=…&name=…` |
| Agent-to-agent payment from a separate wallet: an agent pays from a separate wallet after it checks the PayOnce seller badge and payee, then pays a PayOnce invoice | `api/scripts/outside-agent.mjs` (public SDK + npm `payonce-check-payee` only) | [run record](proof/a2a-outside-agent-payment-20261204.json): acknowledge [`f5387404…`](https://ccdexplorer.io/testnet/transaction/f53874045d281e467c104a8140b138005874334fd389c757550145bbbd841e9f), payment [`34c23831…`](https://ccdexplorer.io/testnet/transaction/34c2383172a211a26b764ffb5053d483f9eae1af2bf0cf41c9dd3d17e25fb860) |
| Agents-only x402 route: the buyer gate is required | `api/src/buyer-gate.mjs`, `api/src/vop-routes.mjs` | [`/api/x402/agent-check-payee`](https://payonce-api-n98a.onrender.com/api/x402/agent-check-payee?payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo) answers 402 with `buyerGate.mode: "required"`; a buyer that is not a verified registry agent with a signed, anchored spend mandate is refused before settlement |

## 3. Timeline

Concordium's stated schedule for Protocol-Level Locks: **public testnet mid-December 2026**, **mainnet 27 January 2027** (Simple locks), **Enhanced locks March 2027**. Locks hold **PLTs, not CCD**.

| When | PayOnce step | Exit criterion |
| --- | --- | --- |
| December 2026 | Freeze the testnet product for judging; publish this page, the components table and the Art. 12 export | Every README row has a live proof link |
| Mid-December 2026 | PLL public testnet: model the payee check as an Enhanced-lock decision contract on a PLT (EUDemo). The contract answers true or false for one exact recipient, token, amount and reference; the lock holds the PLT | One PLL release on PLL testnet gated by a Match verdict, one refusal on No match |
| Live (9 Dec 2026) | Mainnet payee book `<10115,0>` deployed from the same verified module, payee bound, invoice registered, agent #5729 on `<10082,0>`, registry-checked co-signer, history root anchored on mainnet | Module hash matches the testnet verified build; `npx payonce-pq-verify history --network mainnet` 8/8 |
| January 2027 (mainnet, 27 Jan) | Payments on the mainnet book through Protocol-Level Locks, sponsored fees, mainnet business identity providers | Verifiable build hash matches source; first sponsored mainnet payment |
| January 2027 | Concordium's native PQC Attestation Layer: add validator attestations as a second witness on PVOPQ2 records | Record verifies with both ML-DSA-65/SLH-DSA and the Concordium attestation |
| March 2027 | Enhanced locks: CPQR-1.1 release condition and the PQ agent mandate become the lock's decision contract. The lock holds the PLT; the contract keeps no balance | Mandate caps and VoP verdict enforced by the lock itself |

## 4. Mainnet steps

1. **Contracts.** Rebuild the v3 payee book with the pinned verifiable-build pipeline ([docs/VERIFIABLE_BUILD.md](VERIFIABLE_BUILD.md)); compare the module hash with the testnet verified module [`8641046e…`](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946); deployed on mainnet as [`<10115,0>`](https://ccdexplorer.io/mainnet/instance/10115/0) with the same module, initialized with reservation 3,600 s and cooling-off 60 s (the values read on chain).
2. **Identity.** Business payees prove `legalName` and `legalCountry` with a business identity provider (mainnet provider 3). The keyless verifier re-checks the presentation; the payee's binding commits to the proof hash.
3. **Agents.** Register the buyer and seller agents on the mainnet CIS-8004 registry `<10082,0>`, pin their cards, and confirm the Concordium badge check returns `badge_valid: true`.
4. **Tokens.** Move the PLT rail from EUDemo to a euro PLT on mainnet. Protocol-Level Locks hold PLTs, so the PLL step uses the same token.
5. **Fees.** Sponsored transactions: PayOnce's sponsor co-signs the buyer's payment, so the buyer pays only the invoice amount. This runs on testnet today, and on mainnet the registry operator already sponsors PayOnce's `registerData` anchors (sender cost 0 CCD); who pays each fee is in [MAINNET.md §5](MAINNET.md).
6. **Records.** Verdict ledger heads (registerData `PVOH1`), PQ records (PVOPQ2) and consent anchors (V&A VRA/VAA) use registerData, which works the same on mainnet.
7. **Operations.** Persistent Postgres store, status monitor every 6 h ([workflow](https://github.com/mohamedwael201193/payonce/actions/workflows/monitor.yml)), public verification ([workflow](https://github.com/mohamedwael201193/payonce/actions/workflows/public-verification.yml)), key separation per role.

What each of these steps costs, measured from finalized transactions, and which account pays it today: [MAINNET.md §4 to §7](MAINNET.md). One pay-once cycle on the mainnet book is 86.546638 CCD, about €0.172, over four transactions.

## 4a. Mainnet today (read path live) and the mainnet agent

- **Read path, live:** [`/mainnet`](https://payonce-tau.vercel.app/mainnet) and [`GET /api/mainnet`](https://payonce-api-n98a.onrender.com/api/mainnet) read the official mainnet CIS-8004 registry `<10082,0>` (and CIS-8 `<10081,0>`), the latest mainnet block, the 6-hourly mainnet registry census, and two live mainnet `check_payee` reads: one account backed by a business identity (Global FinReg, mainnet provider 3) and one by a personal identity (Notabene, mainnet provider 1). Anyone can run the same read on any mainnet account with `GET /api/vop/check?network=mainnet&payee=<account>&name=<invoice name>`.
- **PayOnce mainnet agent: #5729 on the mainnet CIS-8004 registry `<10082,0>`**, status Active, badge `Mf22qL3p1w4rvzDsegvv7`, owner [`3zs9ScKa…`](https://ccdexplorer.io/mainnet/account/3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo) (a verified mainnet account, Digital Trust Solutions identity). Registered 4 Dec 2026 12:46 Cairo by sponsored `CIS-8004.register`: [CCDScan `40dab066…`](https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9) · [CCDExplorer](https://ccdexplorer.io/mainnet/transaction/40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9). The registry sponsored the fee, so the owner paid 0 CCD. Agent card pinned 4 Dec 2026 12:56 Cairo by sponsored `CIS-8004.setAgentURI`: [CCDScan `ff00d057…`](https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5) · [CCDExplorer](https://ccdexplorer.io/mainnet/transaction/ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5). Concordium badge check: valid. [`/mainnet`](https://payonce-tau.vercel.app/mainnet) shows the agent live from the registry.
- **Pilot type: a B2B accounts-payable agent paying verified suppliers.** The company's accounts-payable agent receives supplier invoices, runs `check_payee` on the supplier account and the invoice name before every payment, pays only on Match, routes Close match to a person for a wallet-signed approval anchored on chain, and refuses No match. Each decision is a post-quantum signed record anchored on Concordium, ready for an EU AI Act Art. 12 export.

## 5. Protocol-Level Locks migration (non-custodial payments)

| Today (testnet) | With PLL |
| --- | --- |
| Pre-sign policy in the API and agent: pay only on Match, bound, cooled off, same book version | The same decision table becomes the Enhanced-lock decision contract |
| `pay_ccd` forwards CCD in the same transaction; no balance in the contract | The PLL holds the PLT; the decision contract answers true or false and holds nothing |
| Spend mandate enforced by the agent before signing | Mandate caps checked by the lock's decision contract |
| CPQR-1.1 reference vault `<13231,0>`: a separate public break-it challenge | CPQR check (registered PQ key, one-time leaf, VoP Match, exact amount and reference) becomes the lock's release condition |

## 6. Costs (EUR, measured on testnet, same EUR peg as mainnet)

From [docs/FEES.md](FEES.md): 1 NRG = €0.00002.

| Item | EUR |
| --- | --- |
| Per paid invoice (register + sponsored `pay_ccd`) | about €0.095 |
| Per new payee (propose + sponsored accept) | about €0.078 |
| Per buyer per payee version (acknowledge) | about €0.032 |
| Receipt-head anchor | €0.010, at most €0.041/day |
| Checks, dry runs, attack catalogue | €0 |
| CPQR-1.1 release | about €0.15 |

Checks are free, and a payment that would be refused is stopped by a dry run before it is sent, so no fee is spent on a predictable refusal.

## 7. Operations and monitoring

- **Status monitor** and **public verification** run on GitHub every 6 h: unit and contract tests, property/fuzz, clippy, cargo-audit, cargo-deny, npm audit, semgrep, live reads.
- **Ledger integrity:** `/api/vop/ledger/verify` recomputes the hash chain and reads every anchor back.
- **Resilient reads:** reads retry with backoff, and a read that cannot complete answers `retryable` instead of guessing. Writes are sent once and read back by transaction hash.
- **EU AI Act Art. 12 records:** `GET /api/vop/ledger/export?format=json|csv` exports the verdict ledger with the Art. 12 fields (agent, model, task, task giver, authoriser, decisions, payment, errors, human overrides, timestamp, retention of at least 6 months).
