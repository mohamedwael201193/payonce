# PayOnce: production readiness

One page for the question "what does it take to run this for real, who does it, what does it cost, and how do we know it is done?"
Every row has an owner, a cost and an exit test. State today: **live on mainnet and testnet**: the mainnet payee book, registry agent and anchored history root, and the full testnet payment flow ([mainnet page](MAINNET.md)). Network costs come from the live fee table (`GET /api/fees`, peg read 9 Dec 2026, 09:05 Cairo); nothing here is a revenue, customer, pilot, audit or endorsement claim.

Related pages: [business model](BUSINESS_MODEL.md) · [compliance pack](COMPLIANCE.md) · [sponsor and seller separation](SPONSOR_SEPARATION.md) · [mainnet checklist](MAINNET.md) · [quantum threat map](QUANTUM_THREAT_MAP.md) · [path to production](PATH_TO_PRODUCTION.md) · [fees](FEES.md)

## 1. Readiness table

Owner key: **Operator** = the team that runs a PayOnce deployment. **Concordium** = a dependency on a Concordium release. **Auditor** = an independent third party.
CCD figures use the mainnet column of `/api/fees` (about 468.5 CCD per EUR on 9 Dec 2026).

| # | Area | Live today (testnet unless stated) | Production step | Owner | Cost | Exit test |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Payee check (four outcomes) | `GET /api/vop/check`, hosted MCP `check_payee`, npm `payonce-check-payee`; payee book `<13172,0>` | Same module deployed at go-live, cooling-off set at init (24 h or more) | Operator | Module deploy and init, estimated 1,100 to 1,300 CCD (about EUR 2.4 to 2.8); the dry-run gives the exact figure before sending | Mainnet `check_payee` returns Match for a bound payee and the module hash equals the verified-build hash (see [VERIFIABLE_BUILD.md](VERIFIABLE_BUILD.md)) |
| 2 | Pay once, non-custodial | `pay_ccd` forwards in the same transaction; second payment refused with -5 (tx `d91e7611…`) | Same sponsored payment flow at go-live, labelled by network | Operator | 23.59 CCD sponsor energy (EUR 0.0504) plus 20.71 CCD seller registration (EUR 0.0442) | Payment tx finalized; a PQ record and receipt exist for it |
| 3 | Sponsor account | **Live.** A dedicated testnet sponsor account `3Fue7Dp3…ZVHzvc` co-signs buyers' whitelisted transactions and is the x402 fee payer; it is not a seller, payer or payee account ([roles](SPONSOR_SEPARATION.md), `GET /api/sponsor`); allow-list, energy cap 30,000, 6 per minute per sender, balance floor 1,000 CCD | Same separation with a funded mainnet sponsor at go-live | Operator | Faucet on testnet; on mainnet, runway = payments x 23.6 CCD (for example 1,000 sponsored payments need about 23,600 CCD, EUR 50) | The exit test in [SPONSOR_SEPARATION.md](SPONSOR_SEPARATION.md) prints `true` |
| 4 | Facilitator hosting for x402 | Self-hosted facilitator; route `GET /api/x402/check-payee` answers 402 (0.01 CCD) | Redundant instance and a status page | Operator | Render list prices (render.com/pricing, read 9 Dec 2026): Starter USD 7 per month, Standard USD 25 per month; Postgres plan on top | `/api/status` green for 30 days; second instance answers the same 402 |
| 5 | Identity for business payees | Test IDP (Business) is the route Concordium's team recommended; it issues a self-entered test company ID, so the demo business is a testnet identity, not verified company data | Mainnet business identity provider (Global FinReg, mainnet index 3) | Operator and the payee | Provider fee set by the provider; PayOnce adds no cost | A mainnet business payee passes the keyless proof re-check |
| 6 | Agent identity on the registry | Testnet agents #1476, #1488, #1506, #1554 and #1714 are registered, and the first four show valid in `/api/status`; mainnet agent #5729 Active on `<10082,0>`, badge valid | Keep cards pinned and re-checked | Operator | No fee paid by PayOnce for #5729 (the registry's sponsor paid the registration) | `GET https://agent-registry-mcp.concordium.com/v1/badge-check/Mf22qL3p1w4rvzDsegvv7` returns `badge_valid: true` |
| 7 | Records and audit trail | Hash-chained verdict ledger, head anchored every 6 h (PVOH1), Art. 12 export (`/api/vop/ledger/export`), PQ-signed records | Retention job and offsite copy of the export | Operator | Anchor: at most EUR 0.041 per day (`/api/fees`); storage: Postgres plan | `GET /api/vop/ledger/verify` returns `ok: true` and a restored copy verifies to the same head |
| 8 | Data protection | Data map in the [compliance pack](COMPLIANCE.md) | Record of processing, processor terms, hosting region fixed | Operator | Counsel time (quote on request) | Signed record of processing; erasure drill removes an off-chain row and the ledger still verifies |
| 9 | Contract audit | Source and verified build published; 41 live attacks in the break-it suite | Independent review of the payee book v3 and the relayer allow-list | Auditor | Quote on request; not estimated here | Published report; every finding closed or accepted in writing |
| 10 | Monitoring | `GET /api/status` (api, census age, badge continuity, nodes), `status/check-live.json` every 6 h | Pager on `/api/status` and sponsor floor | Operator | Included in the hosting plan | Alert fires in a drill and clears after recovery |
| 11 | Protocol-Level Locks | Decision-contract design and the CPQR-1.1 release condition on testnet `<13231,0>` | Re-model as lock decision contracts when Concordium publishes the PLL testnet | Concordium, then Operator | Contract deploy on testnet is free from the faucet | One lock release gated by a Match, one refusal on No match |
| 12 | Post-quantum layer | ML-DSA-65 + SLH-DSA-SHA2-128f signed records, key anchor PVOK1 `498da77f…` | Add Concordium's validator attestation as a second witness when published ([map](QUANTUM_THREAT_MAP.md)) | Concordium, then Operator | None on the PayOnce side beyond verifier changes | Record verifies under both PayOnce keys and the Concordium attestation |

## 2. Roadmap alignment (nothing claimed)

Source: <https://www.concordium.com/roadmap>, read 9 Dec 2026. The dates are the ones the page shows. PayOnce claims none of these items until they are live and used.

| Concordium roadmap item | Date on roadmap | What PayOnce has today | Relationship |
| --- | --- | --- | --- |
| AI Agent IDP | Nov 2026 | Agents carry a registry identity and a badge; owner identity comes from the owner account | Adopt when shipped; PayOnce claims nothing |
| Human Consent Request | Nov 2026 | Wallet-signed Close-match approval with a Verify and Access consent anchor (VRA `45d8a0c3…`, VAA `2cd445a4…`) | Same pattern; switch to the native request when it is live |
| Domain Verification | Dec 2026 | Payee check binds an invoice **name** to an account | Adjacent: domain proves who sends a payment request, PayOnce proves who receives the money |
| Concordium Agent ID Service | Dec 2026 | Registry agents with pinned cards | Adopt when shipped |
| Protocol Level Locks: Simple | Jan 2027 (27 Jan in workshop 3) | Payments forward in the same transaction; no balance held | Complements: the lock holds the PLT, PayOnce supplies the payee verdict |
| AI Agent Assisted Verify & Pay | Jan 2027 | Verify and Pay for the payee, plus agent mandates | Complements |
| PQC Attestation Layer | Jan 2027 | Post-quantum signed PayOnce records, anchored | Complements: validators attest the chain, PayOnce signs its own evidence ([map](QUANTUM_THREAT_MAP.md)) |
| Protocol Level Locks: Enhanced | Mar 2027 | CPQR-1.1 release condition on testnet | Complements: a lock decision contract can call the same check |
| KYCaaS | Feb 2027 | Not used | No overlap |
| Enterprise LEI ID Onboarding | undated | Business payees prove legal name and country | Would enable matching on LEI as Art. 5c(1)(b) of Reg. 2024/886 describes |

## 3. What is not in this table on purpose

- Mainnet runs the payee book `<10115,0>` and the history anchors; the CPQR-1.1 vault is the testnet reference contract.
- No request to Concordium for euro tokens. The EUDemo rail on testnet is the evidence for token payments ([EUDEMO.md](EUDEMO.md)).
- Full payments run on testnet. The mainnet footprint is the registry identity #5729, the payee book `<10115,0>`, the live identity check, the registry-checked co-signer and the anchored history root ([mainnet page](MAINNET.md)).
