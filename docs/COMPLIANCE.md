# PayOnce compliance pack

Three things in one place: how the four payee outcomes line up with EU Verification of Payee (Regulation (EU) 2024/886), where every EU AI Act Article 12 log field is served, and the GDPR data map with a DPIA-style risk table and a STRIDE threat model. As of 9 Dec 2026, 09:05 Cairo. This pack is engineering documentation, not legal advice, and it is not a guarantee of legal compliance; a deployer's counsel decides how it applies.

## 0. What PayOnce is, for regulatory purposes

- An **agent-side check** run before an AI agent pays. It is not a payment service provider, holds no customer funds and does not execute payments for others.
- **Non-custodial.** The payee book's `pay_ccd` forwards the payment to the payee in the same transaction; the contract only records who was paid and that the invoice is paid once. The sponsor pays transaction energy only ([sponsor roles](SPONSOR_SEPARATION.md)). No PayOnce contract holds a balance on any payment path. The CPQR-1.1 vault `<13231,0>` is a separate testnet reference contract, funded by its owner, outside the payment path and not deployed to mainnet.
- Network: Concordium mainnet and testnet, one switch; testnet is the default. The mainnet footprint is registry agent #5729, the payee book `<10115,0>` (the contract holds no funds), a live identity check, the registry-checked co-signer and the anchored history root ([mainnet checklist](MAINNET.md)).
- The demo business identity (devmo) comes from Test IDP (Business), the route Concordium's team recommended for testing. It issues a self-entered test company ID, so it demonstrates the flow and is not verified company data. A mainnet business payee uses a mainnet business identity provider (Global FinReg, mainnet index 3; testnet index 4).

## 1. EU Verification of Payee (Regulation (EU) 2024/886)

Source: Regulation (EU) 2024/886 amending Regulation (EU) No 260/2012, new Article 5c (<https://eur-lex.europa.eu/eli/reg/2024/886/oj>). Payment service providers in euro-area Member States offer the service from 9 October 2025; those in other Member States from 9 July 2027 (ECB implementation table).

| Outcome in the Regulation and the ECB guidance | PayOnce verdict | What the agent does | Proof you can open |
| --- | --- | --- | --- |
| Match | `MATCH` | Pays (payer policy still applies) | Live check on `<13172,0>`; Match payment `9017c75b…` |
| Close match | `CLOSE_MATCH` | Stops; a person approves with a wallet-signed message and a Verify and Access consent anchor | VRA `45d8a0c3…`, VAA `2cd445a4…` |
| No match | `NO_MATCH` | Refuses; no override | `/app/proof/break` attacks; `GET /api/proof/attacks` |
| Other, verification not possible | `UNVERIFIED` (shown as "Not possible") | Refuses to pay; the contract would reject with -36 | `GET /api/vop/check` on an unbound account |

How it lines up with Article 5c:

- **Timing.** Article 5c(1) asks for the check "immediately after the payer provides relevant information about the payee and before the payer is offered the possibility of authorising". PayOnce checks before any signing step; `pay-tx` builds nothing to sign for a non-payable verdict.
- **Close match shows the associated name.** For a business payee PayOnce returns the proven legal name and country (public-register data). For a person it withholds the proven name from anonymous askers and returns the verdict only, which keeps personal data out of an open endpoint; the wallet owner can approve with a signed consent.
- **Other identifiers for legal persons (Art. 5c(1)(b)).** Matching on an LEI or fiscal number is the production path for business payees; Concordium lists Enterprise LEI ID Onboarding on its roadmap.
- **Scope.** The Regulation obliges payment service providers. PayOnce gives an AI agent the same four outcomes on Concordium accounts, so an agent's payment gets the check a bank customer gets.

## 2. EU AI Act Article 12 (record-keeping)

Source: Regulation (EU) 2024/1689, Article 12 (automatic recording of events) and Article 19 (providers keep the logs for at least six months). The Concordium workshop 4 field list is the template; the workshop gives December 2027 as the enforcement date for high-risk systems. PayOnce does not assert that it is a high-risk system. It ships the fields so a deployer that is one can use them.

Live export: `GET /api/vop/ledger/export` (schema `payonce-art12-export/1`, JSON or `?format=csv`, paged with `from` and `limit`). Per payable: `GET /api/payables/:id/receipt` carries the same fields in its `art12_log` block (`payonce-art12/2`) next to the signed `art12` block.

| Art. 12 / workshop field | Export column | Served by |
| --- | --- | --- |
| Which agent | `agent`, `agent_registry_token` | export; the registry token resolves on `<12802,0>` |
| Which model | `model` | export (planner model named; the payment decision is deterministic policy outside the model) |
| The task | `task` | export |
| Who gave the task | `task_giver` | export |
| Who authorised the action | `authoriser` | export; Close-match approvals add the signed consent |
| Decisions made | `decision_verdict` | export; the four outcomes in section 1 |
| Payment: lock, amount, recipients, tx hash | `payment_lock`, `amount_micro`, `payer`, `recipients`, `tx_hashes` | export; explorer links in the receipt |
| Errors and failures | `errors` | export |
| Human overrides | `human_overrides` | export |
| Timestamp | `event_timestamp` | export; in a receipt's `art12_log` it is the time of the payment (the block time of the payment transaction) and does not change between reads; `reverified_at` is a separate field carrying the time the receipt was last re-checked |
| Retention of at least six months | `retention_minimum`, `retain_until` | export; sample row 26900: event 2026-12-09, `retain_until` 2027-06-09 |
| Integrity of the log | `record_hash`, `prev_hash`, `entry_hash` | export; head `GET /api/vop/ledger/head`, chain check `GET /api/vop/ledger/verify`, head anchored on Concordium every 6 hours (PVOH1) and signed with ML-DSA-65 and SLH-DSA |
| Route back to the accountable party | `owner_route` block of the export | registry owner account, then the identity provider that issued its Concordium ID, then disclosure only on a court order through the Privacy Guardians. PayOnce records accounts and hashes and cannot identify anyone itself |

Retention: the provider keeps the record; only its hash goes on chain. A deployer sets a longer period when its sector requires one.

## 3. GDPR data map

Controller and processor roles are fixed by contract for each deployment; the table gives the engineering facts a record of processing (Art. 30) needs. Hosting region of the reference deployment: Render, Frankfurt (EU); it is also recorded in the operator's record of processing.

| Data | Where it lives | Personal data? | Purpose | Retention | Erasure route |
| --- | --- | --- | --- | --- | --- |
| Concordium account address | chain; API database | Pseudonymous identifier | Payee check, ledger | Chain: permanent. Database: ledger retention | Chain: not erasable by design, and it contains no name. Database: delete the row |
| Business legal name and country | proof cache in the API database | Public-register company data | Match a business payee | Cached with the proof, re-verified on read | Delete the cache row; the chain holds only the proof hash |
| Person's proven name | proof cache; never returned to anonymous askers | Yes | Match a person payee | Cached with the proof | Delete the cache row; on-chain hash stays |
| Invoice document text | `payonce_documents` (content and sha256) | May contain names | Tamper check | Until the invoice is closed plus the ledger retention | Delete the content; the sha256 on chain proves nothing about the text |
| Verdict ledger rows | `payonce_ledger` | Account addresses, verdicts; no personal names in the exported columns | Art. 12 log | `retain_until` = event + 6 months at minimum | Replace the field with a tombstone and append a dual-signed `chain_repair` (PVOR1) entry; exercised in the erasure drill (readiness row 8) |
| Consent records | `payonce_consents` | Wallet address and signature | Close-match approval | With the invoice | Delete the row; the on-chain consent anchor holds only a hash of the question |
| Client IP address | rate-limit counters `payonce_rate_hits`, request logs of the hosting providers | Yes | Rate limiting, abuse control | Counter rows are deleted when their window (1 minute to 1 day) has passed | Automatic |
| On-chain anchors | Concordium `registerData` | Hashes and public statements only (PVOH1, PVOK1, PVOPB1, VRA/VAA) | Evidence | Permanent | Not applicable: no readable personal data |

Principles applied: data minimisation (person names withheld, hashes on chain, no ciphertext on chain), retention control (window-bound counters, retention field per record), integrity (hash chain, anchors, signed records) and privacy by design (reading a receipt never issues a record).

Processors and sub-processors for the reference deployment: Render (API and Postgres), Vercel (static frontend), Cloudflare (edge).

### DPIA-style risk table

| Risk | Likelihood | Impact | Mitigation | Residual |
| --- | --- | --- | --- | --- |
| Open endpoint reveals a person's name | Low | High | Name withheld on non-Match for persons; Match only confirms the name the asker typed | Low |
| Personal data written to an immutable ledger | Low | High | Only hashes and a random nonce on chain; names and documents stay off chain | Low |
| Ledger entry cannot be corrected | Medium | Medium | Dual-signed `chain_repair` entries (PVOR1) are the correction route, proven in the erasure drill | Low |
| Log kept longer than needed | Medium | Low | `retain_until` on every record; retention job is exit test 7 and 8 in [readiness](PRODUCTION_READINESS.md) | Low |
| Re-identification through account address | Medium | Medium | Address is pseudonymous; identity disclosure only through Concordium's court-order route | Medium, accepted by design |

## 4. STRIDE threat model

Full attacker table: [THREAT_MODEL.md](../THREAT_MODEL.md). Test evidence: 41 live attacks at `GET /api/proof/attacks`.

| STRIDE | Threat | Defence | Evidence |
| --- | --- | --- | --- |
| Spoofing | Lookalike payee or copycat agent | Name rule (lookalikes are Close match), keyless proof re-check, five registry checks per agent | T1, T10, T13 |
| Tampering | Edited invoice, replaced payee, rewritten record | Document hash on chain, payee version in the contract (-31, -34), hash-chained ledger, post-quantum signed records | T6, T11; `GET /api/vop/ledger/verify` |
| Repudiation | "The agent never paid that" | Signed record pinned to the payment and binding block hashes; anchor on chain | `GET /api/pq/receipt/:tx` |
| Information disclosure | Names leaked by an open check | Person names withheld; hashes on chain | Section 3 |
| Denial of service | Sponsor drained, check flood | Allow-list, energy cap, per-sender limits, balance floor, per-IP limits | T9; `GET /api/relay/config` |
| Elevation of privilege | Agent spends beyond its mandate | Mandate caps are signer and sponsor policy; the payee book refuses an unbound or changed payee | T3, T4 |
