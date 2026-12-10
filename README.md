<p align="center">
  <img src="docs/assets/banner.png" alt="PayOnce: pay the name on the invoice, exactly once. Mainnet live. Pays once, repeats refused on-chain. Post-quantum signed." width="100%">
</p>

### PayOnce checks that the account you're paying belongs to the name on the invoice — and pays it exactly once.

**Concordium's badge tells you someone stands behind an agent. PayOnce tells you whether that someone is the name on the invoice.**

**Every decision leaves a post-quantum signed record** (ML-DSA-65 + SLH-DSA, NIST FIPS 204/205), in step with Concordium's PQC roadmap. The signatures keep the proof of each payment decision verifiable for years: PayOnce signs the evidence (records, roots, keys) while Concordium's account layer stays Concordium's, and Concordium's PQC Attestation Layer (January 2027) is the second witness PayOnce is built to take.

| Proof | Open it |
| --- | --- |
| ▶ **Try it: no wallet, seconds** | [payonce-tau.vercel.app/try](https://payonce-tau.vercel.app/try) |
| ▶ **Live run: real transactions** | [payonce-tau.vercel.app/demo](https://payonce-tau.vercel.app/demo) |
| ✅ **A Match payment** (testnet) | [`9017c75b…`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e) |
| ⛔ **Impostor refused** (testnet, `PayeeNotMature`, -29) | [`6bfe195c…`](https://ccdexplorer.io/testnet/transaction/6bfe195c14a8d82295b4a127fb3ab634a27761ce92f7f12aee063b9ff0654ced) |
| 🔁 **Second payment refused on-chain** (testnet, `WrongStatus`, -5) | [`d91e7611…`](https://ccdexplorer.io/testnet/transaction/d91e7611d894d88092d600e97c83e3c9c08cc9d94a8ca0e423348b92f9ccb021) |
| 🟧 **Mainnet: a payment from a separate account** | [`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3) on book [`<10115,0>`](https://ccdexplorer.io/mainnet/instance/10115/0), agent #5729 Active |
| 📦 **npm** | [`payonce-mcp` 0.3.0](https://www.npmjs.com/package/payonce-mcp) · [`payonce-check-payee` 0.4.0](https://www.npmjs.com/package/payonce-check-payee) · [`payonce-pq-verify` 0.6.5](https://www.npmjs.com/package/payonce-pq-verify) |
| 🧪 **Tests** | **1,422 passing, 0 failing** ([CI](status/tests.json)) · 41/41 attacks refused ([live](https://payonce-api-n98a.onrender.com/api/proof/attacks)) · live claims 42/42 ([status](status/check-live.json)) |
| 🎬 **Videos** | [Short demo, 1:43](https://www.youtube.com/watch?v=7JB2w22SLhY) · [Full walkthrough, 3:32](https://youtu.be/gTZ400Lj4t8) |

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

## How it scores on the four official criteria

The programme judges four things: **integration depth, path to production, that it works, and usefulness**, not transaction counts. Each one is mapped here to evidence you can open.

### 1. Integration depth

| Concordium component | How PayOnce uses it | Evidence |
| --- | --- | --- |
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

## Add it in one line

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

## Everything else, one click away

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

---

## Repository map and credits

```
contracts/   Rust contracts: payable registry v2, v2.1, v3 and the CPQR vault
api/         HTTP API, payee check, verifier, PQ Bridge, history witness, MCP, A2A, x402
agent/       the payer agent and its guard
prover/      scoped age prover
frontend/    site, app and docs
packages/    payonce-check-payee · payonce-mcp · payonce-pq-verify · check-payee-action
verify/      anchored attack run and chain receipts
status/      CI artefacts: tests, live claims, history roots, agent keys
tools/       census, proof generators (the live blocks in docs/PROOF.md)
qa/          end-to-end runs and the public verification script
docs/        specs, proofs, production, business and compliance
```

Specs and reviews: [PQ_SPEC.md](PQ_SPEC.md) · [docs/CPQR-1.md](docs/CPQR-1.md) · [docs/SPEC.md](docs/SPEC.md) · [THREAT_MODEL.md](THREAT_MODEL.md) · [SECURITY_REVIEWS.md](SECURITY_REVIEWS.md) · [VERIFY.md](VERIFY.md).

Built for the Encode Club × Concordium Trusted Agents Hackathon. Licensed under Apache-2.0.

<p align="center"><b>Built by devmo</b></p>
