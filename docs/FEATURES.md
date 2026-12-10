# Every feature

The complete feature list, each with its proof. Back to the [README](../README.md).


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
| EUDemo PLT rail | The same payee check on the testnet euro token, buyer pays no fees | [EUDEMO.md](EUDEMO.md) |
| Sponsored relayer | PayOnce's sponsor co-signs first, the wallet adds the sender signature (`sendSponsoredTransaction`) | `POST /api/relay/prepare`, `/build`, `/submit` |
| Dedicated fee sponsor | A separate sponsor account pays energy for the relayer, x402 facilitator and fee payer; sellers stay `payTo`; balance and safeguards public | [`/api/sponsor`](https://payonce-api-n98a.onrender.com/api/sponsor) |
| Own-wallet desk | Balance, a one-time 2 CCD starter drop, an invoice addressed to the visitor, the exact `pay_ccd` | used by Run it and the guided path |
| Amount choice and sponsored fee | The payer sets 0.1 CCD up to the invoice; PayOnce sponsors the network fee | [/app/pay](https://payonce-tau.vercel.app/app/pay) · [FEES.md](FEES.md) |
| Verifiable build pipeline | Pinned Concordium image, embedded source link, local verify, CI jobs `verify-v3-module`, `verify-v3-build` | `scripts/verifiable-build.sh` |
| CPQR-1.1 release condition | See [CPQR-1.1](POST_QUANTUM.md#cpqr-11-concordium-pq-release) | [`<13231,0>`](https://ccdexplorer.io/testnet/instance/13231/0) ([CCDScan](https://testnet.ccdscan.io/?dcount=1&dentity=contract&daddress=13231)) |
</details>

<details>
<summary><b>3 · Agents, identity and the registry</b></summary>

| Feature | What it does | Where |
| --- | --- | --- |
| Badged PayOnce agents | #1476, #1488, #1506, #1554, #1714, #1553 on `<12802,0>`; cards v5 pinned for #1476, #1506, #1488 | [docs/REGISTRY.md](REGISTRY.md) · [/audit](https://payonce-tau.vercel.app/audit) |
| Business-owned agent #1714 | Registered from an account holding a Test IDP (Business) identity; separate payment wallet; CIS-8 key | see [Built on Concordium](CONCORDIUM_INTEGRATION.md) |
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
| x402 delivery read-back | Delivery for a confirmed payment is read back from the chain, one delivery per payment | [`e0af30e1…`](https://ccdexplorer.io/testnet/transaction/e0af30e15bc128ca2ffee14c4c35eb2e6e2206669c42db7d20a1ad32c54cb51f) · [X402_PAID_CHECK.md](proof/X402_PAID_CHECK.md) |
| x402 buyer for other sellers | Reads any seller's 402 and runs `check_payee` on every `payTo` before buying | MCP `check_x402_seller` · `buy_x402` (when payment is enabled) |
| x402 v2 conformance | Both paid routes checked live; 9 facilitator checks and 4 sponsor safeguards, one test each | [`/api/x402/compliance`](https://payonce-api-n98a.onrender.com/api/x402/compliance) |
| x402 receipt page | One invoice paid through x402, verified | [/app/agents/x402](https://payonce-tau.vercel.app/app/agents/x402) |
| Hosted MCP (15 tools) and A2A | See [Built on Concordium](CONCORDIUM_INTEGRATION.md); `pay_payable` and `buy_x402` when payment is enabled | `/mcp` · `/a2a` · [/app/agents/tools](https://payonce-tau.vercel.app/app/agents/tools) |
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
| PVOPQ1 ledger head, PVOK1 key anchor, PVOK2 owner-bound agent keys | [stack table](POST_QUANTUM.md#the-pq-stack-at-a-glance) |
| PVOPB1 payee PQ key binding, PVOPC1 challenge, PVOXB1 cross-chain binding | `/api/pq/bind/*`, `/api/pq/payee/:account`, `/api/xchain/*`, `node api/scripts/verify-xchain.mjs` |
| PVOHR1 PQ History Witness with inclusion and consistency proofs | [/app/proof/history](https://payonce-tau.vercel.app/app/proof/history) |
| `check_pq_readiness`, `require_pq`, `require_pq_record`, `/.well-known/agent-keys.json` | [Agents can require it](POST_QUANTUM.md#agents-can-require-it) |
| Quantum page with Q-day switch and tamper test | [/app/proof/quantum](https://payonce-tau.vercel.app/app/proof/quantum) |
| CPQR-1.1 release condition, PQ Agent Mandate, Break the Vault | [CPQR-1.1](POST_QUANTUM.md#cpqr-11-concordium-pq-release) |
| Hybrid TLS X25519MLKEM768 at both edges | [stack table](POST_QUANTUM.md#the-pq-stack-at-a-glance) |
</details>

<details>
<summary><b>6 · Accountability, proof and monitoring</b></summary>

| Feature | What it does | Where |
| --- | --- | --- |
| Who did what, per payment | Payer, fee sponsor, mandate, payee check, contract call, paid agent, post-quantum signed record, and Concordium's lawful route from agent to identity provider | [/accountability](https://payonce-tau.vercel.app/accountability) · [`/api/accountability/:tx`](https://payonce-api-n98a.onrender.com/api/accountability/c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab) |
| EU AI Act Art. 12 fields and export | Record-keeping fields per receipt (event time = payment time) and JSON / CSV export of the verdict ledger | `GET /api/vop/ledger/export` · [COMPLIANCE.md](COMPLIANCE.md) |
| Chain receipts (PCR1) | Each payment re-derives from the chain to the receipt hash its anchor carries; anchors chained newest to first | [/verify/:tx](https://payonce-tau.vercel.app/verify/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4) · `npx payonce-pq-verify demo`, `reconcile` |
| Receipts verifier | Receipt checks per receipt; lookup follows the book the payment used (v2 and both v3 books) | [/app/receipt](https://payonce-tau.vercel.app/app/receipt) |
| Live attack catalogue (41) and anchored scoreboard | Node dry runs and finalized refusals, last-verified per attack; badge-only baseline per row | [Attack scoreboard](PROOF.md#attack-scoreboard) |
| Try to fool it | Tamper an invoice, pay twice, wrong amount, fraudster invoice, policy gate, injected instruction, Run it live | [/app/proof/break](https://payonce-tau.vercel.app/app/proof/break) |
| Executed baselines | Six policies, 12 scenarios × 3 runs, every decision scored | [baselines-latest.json](proof/baselines-latest.json) · head-to-head on [/proof](https://payonce-tau.vercel.app/proof) |
| False-green benchmark | Impostor checks through the production checker | [`/api/proof/false-green`](https://payonce-api-n98a.onrender.com/api/proof/false-green) |
| Live claims check | Public claims re-checked over HTTP by GitHub every 6 hours, no keys | [status/check-live.json](../status/check-live.json) · `node tools/census/check-live.mjs` |
| Status monitor and health | Keep-alive, badge continuity, node reads with retry and a labelled last-known cache | [`/api/status`](https://payonce-api-n98a.onrender.com/api/status) · `/api/health` |
| Public verification workflow | Unit tests, contract property and fuzz tests, clippy, cargo-audit, cargo-deny, npm audit, semgrep and live reads on GitHub runners | [workflow](https://github.com/mohamedwael201193/payonce/actions/workflows/public-verification.yml) · `bash qa/verify/verify.sh` |
| Security reviews log | Findings → fixes → tests → commits | [SECURITY_REVIEWS.md](../SECURITY_REVIEWS.md) · [THREAT_MODEL.md](../THREAT_MODEL.md) |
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
