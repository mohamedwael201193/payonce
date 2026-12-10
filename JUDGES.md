# PayOnce for judges

**PayOnce checks that the account you're paying belongs to the name on the invoice, and pays it exactly once.** Concordium's badge tells you someone stands behind an agent; PayOnce tells you whether that someone is the name on the invoice. Every claim below is something you can open or run, on Concordium mainnet and testnet. Every decision leaves a post-quantum signed record (ML-DSA-65 + SLH-DSA, FIPS 204/205), in step with Concordium's PQC roadmap.

## First screen: the six things to open

| # | Open | You will see |
| --- | --- | --- |
| 1 | [/demo](https://payonce-tau.vercel.app/demo) (no wallet) | The problem and the fix in about a minute: a live run with real transactions. |
| 2 | Match payment [`9017c75b…`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e) | The name on the invoice matched the account; the agent paid once. |
| 3 | Impostor refused [`6bfe195c…`](https://ccdexplorer.io/testnet/transaction/6bfe195c14a8d82295b4a127fb3ab634a27761ce92f7f12aee063b9ff0654ced) | A lookalike account was stopped by the chain with `PayeeNotMature`, -29. |
| 4 | Second payment refused [`d91e7611…`](https://ccdexplorer.io/testnet/transaction/d91e7611d894d88092d600e97c83e3c9c08cc9d94a8ca0e423348b92f9ccb021) | The contract answered `WrongStatus`, -5: an invoice is paid once. |
| 5 | Mainnet payment from a separate account [`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3) | Invoice #2 on the mainnet book `<10115,0>`, paid; agent #5729 Active on the official registry `<10082,0>`. |
| 6 | 🪪 **Concordium ID zero-knowledge proofs** (Verify and Access): 18+ VRA [`e6aef7b7…`](https://ccdexplorer.io/testnet/transaction/e6aef7b7ff3c7f0f44e746b0d0a291a0a33e71e27fa94a343e125bc72b34224e), EU-27 nationality VRA [`066618a0…`](https://ccdexplorer.io/testnet/transaction/066618a0f8be6a8d869a921305caa67430a4e3d2c16ace2ccae46d5fe5918a73), Close-match consent VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d) | Four identity steps proven with zero-knowledge presentations and anchored on chain (VRA + VAA): payee `legalName` + `legalCountry`, 18+ age (`AttributeInRange` on `dob`), EU nationality (`AttributeInSet`), Close-match consent. Details: [README section 3](README.md#3-concordium-id-zero-knowledge-proofs-on-every-identity-step). |

The four official criteria, with the evidence for each, are mapped in the [README](README.md#how-it-scores-on-the-four-official-criteria). A fuller threat list is in [THREAT_MODEL.md](THREAT_MODEL.md).

**The idea.** Before an agent pays anyone, it checks that the *receiving account* belongs to the *name on the invoice*. The four outcomes are Match, Close match, No match, and Not possible (EU VoP, Reg 2024/886). The agent itself pays only on Match, and only once.

A wallet-binding check proves that a payout address is the agent’s registered wallet (`payTo == agentWallet`). We check a different object: the name the buyer was told to pay, against the account that would receive the money.

## Built on by the ecosystem: Agent OS Protocol integration

- **Agent OS Protocol** ([repo](https://github.com/ronnikc/agent-os-protocol), Apache-2.0, by Ronni K. Gothard Christiansen, @VikingTechGuy, AesirX.io / R Digital), a project @Concordium featured on X ([3 Dec 2026](https://x.com/Concordium/status/2128463143701758185), [6 Dec 2026](https://x.com/Concordium/status/2129584752118337828)), released **v3.2.0** on 10 Dec 2026 with a native integration with PayOnce.
- **Live VoP preflight:** `probePayOnceVop` and `createPayOnceVopProvider` call `payonce-api-n98a.onrender.com/api/vop/check` (plus `/api/vop/config`, `/api/mainnet/book`, `/api/relay/config`) and enforce the PayOnce verdict and `payable === true` before an agent can spend; wired into `agent-os doctor --x402 --payonce-book` and `agent-os doctor --payonce-vop`.
- **Non-custodial builders:** byte-exact Concordium Serial encoders for `acknowledge_payee`, `pay_ccd`, `accept_payee`, `record_payment_tx`, `void_payable`, PayOnce's reject-code mapping (-5, -28..-36), governance-gated `buildPayOnceAcknowledgePayeeUpdate` / `buildPayOncePayCcdUpdate` (Close match requires a signed human DecisionReceipt; No match and Unverified are hard-blocked) and testnet sponsored relay helpers `preparePayOnceSponsoredUpdate` / `buildPayOnceSenderFirstUpdate`, for the Payee Books `<10115,0>` (mainnet) and `<13172,0>` (testnet).
- **Verified live by them:** testnet devmo payee MATCH, 11/11 checks; their 101-byte `acknowledge_payee` parameter passes PayOnce's live `POST /api/relay/prepare` WASM dry-run.
- **Proof:** [release v3.2.0](https://github.com/ronnikc/agent-os-protocol/releases/tag/v3.2.0) · [release notes](https://agent-os-protocol.com/news/v3.2.0.html) · [npm `@agent-os-protocol/concordium-commerce` 3.2.0](https://www.npmjs.com/package/@agent-os-protocol/concordium-commerce) · [client code `payonce-client.ts`](https://github.com/ronnikc/agent-os-protocol/blob/main/packages/concordium-commerce/src/payonce-client.ts) · [README section 4](README.md#4-built-on-payonce-agent-os-protocol-integration).

## 60-second path

1. Open https://payonce-tau.vercel.app/demo (no wallet), or the guided tour at https://payonce-tau.vercel.app/try.
2. Click through six screens. You will see a Match payment, an impostor stopped, a chain refusal if the agent is forced (`PayeeNotMature`, -29), and a second payment refused on chain (`WrongStatus`, -5).
3. The footer shows the freshness of the run (`GET /api/demo/run`, `live:true`). The business payee devmo (Test IDP (Business)) is on the live book `<13172,0>` and `check_payee` answers MATCH for it.

Opportunity view: https://payonce-tau.vercel.app/app/proof/census shows the mainnet registry: 5,919 registered agents, each of which becomes payable the moment its payee binds a name with a business identity (Global FinReg or Digital Trust Solutions on mainnet) at `/claim`, a single binding transaction plus the on-chain cooling-off. PayOnce's own agent #5729 and payee have already done it. The payee page of devmo (Test IDP (Business), MATCH): https://payonce-tau.vercel.app/p/3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue.

## Five-minute tour

| Open | You will see |
| --- | --- |
| [/demo](https://payonce-tau.vercel.app/demo) | The whole idea, ~60 s, real transactions when the run is live. |
| [/app](https://payonce-tau.vercel.app/app) | Run-it: load an invoice, Match / No match, pay once from your wallet on the v3 demo book `<13173,0>` (sponsored), or let the agent pay. |
| [/claim](https://payonce-tau.vercel.app/claim) | A company proves its legal name + country from its own Concordium **business** identity, binds it with its own signature (0 CCD), then gets paid by the agent on a Match. |
| [/app?dash=1](https://payonce-tau.vercel.app/app?dash=1) | The dashboard on the v3 demo book `<13173,0>` (90 s cooling-off). Use it with a testnet wallet (Browser Wallet 2.10+ or CryptoX Android). Sponsored fees. |
| [/app/sell](https://payonce-tau.vercel.app/app/sell) | Become a payee: register, prove the name, issue an invoice, watch the agent pay it. |
| [/app/proof](https://payonce-tau.vercel.app/app/proof) | Evidence: the agent’s last run, “Try to fool it”, 18+, keyless verifier, census, x402. |
| [`9017c75b…`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e) | A live `/demo` Match payment. |
| [`6bfe195c…`](https://ccdexplorer.io/testnet/transaction/6bfe195c14a8d82295b4a127fb3ab634a27761ce92f7f12aee063b9ff0654ced) | Impostor forced; the chain refused -29. |
| [GET /api/vop/preview](https://payonce-api-n98a.onrender.com/api/vop/preview?payee=4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin&name=Nour%20Design%20Studio) | Preview before you pay: the verdict plus what the contract would do (node dry runs), nothing signed or sent. MCP: `preview_payment`. |
| [SECURITY_REVIEWS.md](SECURITY_REVIEWS.md) | Findings → fix → test → commit, from git history, plus automated tool-based reviews anyone can re-run (`bash qa/verify/verify.sh`, public GitHub workflow `public-verification`). |
| [GET /api/vop/config](https://payonce-api-n98a.onrender.com/api/vop/config) | Contract, verdicts, reject codes -28..-36. |
| [GET /api/census](https://payonce-api-n98a.onrender.com/api/census) | The census JSON the page renders (registry size, definitions, wording block). |

The v3 module on `<13172,0>` / `<13173,0>` is a verifiable build (`8641046e…`, CCDExplorer “Verified”).

## Thirteen hard questions

1. **“What exactly is new here?”** Checking that `payTo` equals the on-chain `agentWallet` proves the wallet belongs to *an* agent. Our claim is precise: we check that the receiving account belongs to the *name on the invoice*, with the four EU outcomes.

2. **Where is the zero-knowledge name proof verified?** By a keyless verifier anyone can re-run. The chain enforces the payee’s signature, the cooling-off, the version and pay-once, and the payee's binding commits to the proof's hash.

3. **Which identities give a company Match?** A company Match needs a **business** identity (testnet: Test IDP (Business) #2; mainnet: Global FinReg #3), a V&A V1 proof of `legalName` + `legalCountry` from the payee's own account, and the payee's own `accept_payee` signature over that proof's hash. The flow is live at `/claim`; a company proof from a personal identity provider is refused (tested). It has been run end to end by a real testnet business, devmo (Test IDP (Business), EG), from its own wallet: proof [VRA](https://ccdexplorer.io/testnet/transaction/8034227e36ea2ef54f5a8a6edfd8d9486623c966f7776b9621375b76563e1b68) / [VAA](https://ccdexplorer.io/testnet/transaction/b3cea039dc2f9f1295ca683220611f009bbaa94efe69c614bbd6c071e9e14e6e), binding [`abaa870c…`](https://ccdexplorer.io/testnet/transaction/abaa870c3eb213cdb5ed44469526e7a1f8ab6b1c4f5bf983656f3cf8928fc1f0), and the agent's 1 CCD payment on a Match [`15e1c963…`](https://ccdexplorer.io/testnet/transaction/15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc) (the contract calls the Agent Registry's `agentOf` in the same transaction). Live claim L32.

4. **Do payees and agents from separate wallets use it?** Yes, on testnet, from their own wallets. A payee claimed a name at `/claim`, signed `accept_payee` ([`8d863161…`](https://ccdexplorer.io/testnet/transaction/8d863161daa763f3e14840729a9e9502119c2d4bab9d1bec98f871ee2d4976b5)), was paid 1 CCD ([`2c70c7e9…`](https://ccdexplorer.io/testnet/transaction/2c70c7e96b563cad528bd1d8e565e84f901ad4260b4454754d5c393fe47cfdcc)) and paid 1 CCD as the agent ([`99336fc9…`](https://ccdexplorer.io/testnet/transaction/99336fc96b934983abf98de70795652802447ccdc384b4e83395846a22e29b21)). A separate agent paid a PayOnce invoice from its own wallet ([`837c6e49…`](https://ccdexplorer.io/testnet/transaction/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4)), and a registered outside agent checked PayOnce's buyer through its own MCP and got `badge_valid: true`.

5. **How does PayOnce protect a payment without holding funds?** A payment goes straight to the bound payee in the same transaction, so the contract holds nothing and there is nothing to take back. Protection is prevention: the name check, the cooling-off, and `void_payable` cancelling a reserved invoice *before* it is paid. After a payment has landed, a Paid row can no longer be changed (`void_payable` refuses it). Shown on [/app/proof/break](https://payonce-tau.vercel.app/app/proof/break).

6. **What does a payment cost?** Measured per step from finalized transactions: one complete pay-once cycle on the mainnet book is 86.546638 CCD, about €0.172, over four transactions, and receipt anchors are registry-sponsored (sender cost 0 CCD). Method and transaction hashes: [docs/MAINNET.md §6](docs/MAINNET.md). On testnet the buyer pays only the invoice amount because a sponsor co-signs. The demo book's cooling-off is 90 s so a judge can watch it; a production book sets 24 h+ at init.

7. **Which network does PayOnce run on?** Both. Concordium testnet: the full payment flow on the payee books `<13172,0>` (live) and `<13173,0>` (demo). Concordium mainnet: the same verifiable module as the payee book `<10115,0>` (payee bound, invoice #2 paid by a payment from a separate account, [`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3)), agent #5729 on the registry `<10082,0>`, a live payee check (`GET /api/vop/check?network=mainnet`), the registry-checked co-signer (`GET /api/mainnet/pay/check?payer=`) and the post-quantum history root anchored on mainnet (`npx payonce-pq-verify history --network mainnet`). One switch in the header changes the network; the census shows how many registered agents can become payable.

8. **Can a person override a Close match?** The contract’s `acknowledge_payee` accepts Close match. The agent itself pays only on Match. On the dashboard, a Close match can be paid from the visitor’s wallet only after they sign an approval message with that wallet (`POST /api/approvals/request`, then `/verify`, then `approval=<id>` on `/api/p/:account/pay-tx`). A click alone is refused (`409 needs_signed_approval`). Not possible cannot be acknowledged; the chain would refuse -36, so nothing is offered to sign. No match has no override.

9. **Protocol-Level Tokens / Locks?** The same payee check runs on the EUDemo PLT (reserve → transfer → confirm, pay-once), and the API gate checks every token transfer before it is signed ([docs/EUDEMO.md](docs/EUDEMO.md)). The PLL migration path is in [docs/PATH_TO_PRODUCTION.md §5](docs/PATH_TO_PRODUCTION.md).

10. **Do you pay other teams’ x402 services?** The reference buyer lists live sellers, probes for free, and pays only on Match, under a 2.5 CCD spend cap, labelled as PayOnce’s buyer. A Close match asks a person first.

11. **Why not just check that payTo is the agent's registered wallet?** Because that proves the wallet belongs to *an* agent, not to the *company you meant to pay*. Executed baselines on the same 12 live scenarios (3 repeats): naive 2/12, wallet binding 4/12, PayOnce 12/12 — wallet binding pays a validly badged agent that bills another company's name to its own wallet (`node api/scripts/baselines.mjs`, [latest](docs/proof/baselines-latest.json); live claim L31 in `check-live.mjs`). Wallet binding is still useful; it answers a different question.
12. **Why not just require that a verified business owns the wallet?** Because a business identity proves *a* business stands behind the account, not *which* business the invoice names. In the baselines that owner gate scores 9/12: a validly badged agent owned by a Test IDP (Business) identity (#1714, devmo) bills "PayOnce Labs" to its own wallet and the gate pays it, 3 times out of 3 (live claim L33). PayOnce compares the proven `legalName` with the name on the invoice, in the payee's own signed binding, and refuses. It also refuses the real business under a lookalike ("devm0"). **And an escrow with onboarded payout accounts and a payout-change hold (escrow + payout hold)?** We modelled it at its best (pays only the supplier payout accounts it onboarded, no invoice-name check) on the same 12 scenarios: **8/12**, with 12 auto-payments that should have stopped (wrong company S6, close match S7, a Test IDP (Business) agent billing another name S9, lookalike name B3, all to onboarded accounts). S9 uses agent #1714, whose owner is already an onboarded payout, so the vetted escrow pays it. A hold stops a *changed* account; it does not ask whether the account belongs to the name on the invoice (`docs/proof/baselines-latest.json`, mode `escrow_payout_hold`). Their suppliers also register themselves (`register_supplier`, no legal-name check); with open onboarding, where any badged agent's own wallet is a supplier, the same design scores **4/12** with 24 wrong-payee payments (mode `escrow_self_registered`). The wallet-binding policy (badge + payTo is the agent's wallet) is mode `wallet_binding`, 4/12.
13. **Why post-quantum signed records?** Because a payment decision has to stay provable for years (AML retention: 5–10), and Concordium's own roadmap adds a PQC Attestation Layer (Jan 2027) so history cannot be rewritten ([roadmap](https://www.concordium.com/roadmap), [CTO AMA 26 Nov 2026, 22:28](https://youtu.be/NGkM5ZhC3Uk?t=1348)). Each PayOnce payment record pins the payment and the payee's binding to their block hashes and is signed with ML-DSA-65 *and* SLH-DSA (two independent PQ families; hash-based is the backup Concordium's Bluepaper names). The signatures protect the long-term proof of the payment decision; accounts and transactions stay on Concordium's account layer. Verify one in your browser at [/app/proof/quantum](https://payonce-tau.vercel.app/app/proof/quantum) or `node api/scripts/verify-pq-receipt.mjs --q-day`; live claim L35.

## How names are compared (one rule, everywhere)

`check_payee`, the dashboard and the baselines use one EU-VoP-style rule (`api/src/payee-proof.mjs`, `nameMatch`):

- **Match** only when the words are equal after case, accents and punctuation are normalised. A legal form on one side only (“PayOnce Labs” vs “PayOnce Labs Ltd”) is ignored; two *different* legal forms (“Ltd” vs “GmbH”) are a Close match, never a Match.
- **Close match** for lookalikes (0/o, 1/l/i, rn/m, vv/w, 5/s, 8/b), a one-letter typo, high similarity, or one missing or extra word. A Close match is never paid by the agent; a person must sign an approval.
- **No match** otherwise. Nothing is paid and there is no override.

Personal names are never echoed to an anonymous checker on a non-match: the answer says the name was withheld (`name_withheld: "person"`). See [THREAT_MODEL.md](THREAT_MODEL.md#personal-names).

## Commands

```sh
# Fresh demo run (live:true when < 1 h old)
curl -s https://payonce-api-n98a.onrender.com/api/demo/run | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['live'], d.get('paid',{}), d.get('impostor',{}).get('refusal'))"

# A payee check
curl -s "https://payonce-api-n98a.onrender.com/api/check-payee?payee=4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin&legal_name=Nour%20Design%20Studio"

# Keyless v2 payment verifier (Node 22+)
cd api && node src/verify-payable-v2.mjs 10 7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197 --doc ../backend/test/invoices/invoice-010-v2-ccd.txt
```


## Business-owned registry agent #1714 (3 Dec 2026)
- Agent **#1714** is owned by devmo `3vfVqd…`, a business identity from **Test IDP (Business)** (provider 2). Register tx `ffe7d1771206f288de9b3fa920b1875c26ae8a1befb154d3f92dbb777cede339`, card pin `616bb1415545929c3206741c6ebb031e9e79a228c9a59ec5c5ce394d4b53be68`. Badge valid (Concordium's check, 15/15). PayOnce's `check_payee` reports this account as a business identity.
- Testnet business identities are available in the Concordium wallet: Identities → + → **Test IDP (Business)**, enter the company details, create an account, then prove the name at `/claim`.
- Testnet business identities come from **Test IDP (Business)** (provider 2); Global FinReg (provider 3) is the mainnet business identity provider. PayOnce reads the identity provider of the owner account from the chain, so a Test IDP (Business) owner is recognised as a business.
- Separate payment wallet: #1714's `agentWallet` is `3MYc9rQ1…`, a different account from its owner `3vfVqd…`, set with `setAgentWallet` ([`4daf02e9…`](https://ccdexplorer.io/testnet/transaction/4daf02e9013f01fa73c99f6244d03b06daac97186ef59f42a2d88c7cb67ddd64)). A CIS-8 external key (secp256k1) is bound to #1714 with `setExternalReference` ([`1caf96cf…`](https://ccdexplorer.io/testnet/transaction/1caf96cfff94626cc59d41a24ef22cfc4b997b134ddaa8e6c0e295739f9beae5)).

## Agent-to-agent, consent and Art. 12

- **Agent-to-agent badge check, both directions:** PayOnce's buyer agent #1488 checks outside registered agents #1253 and #990 with `check_agent_badge` (official CIS-8004 registry at the last finalized block, Concordium badge, agent card hash). In the other direction, the outside registered agent #1253 checked PayOnce's buyer #1488 through its own public MCP `check_badge` and returned `badge_valid: true`. Record: [docs/proof/a2a-outside-agent-20261204.json](docs/proof/a2a-outside-agent-20261204.json).
- **Close-match consent anchor (Verify and Access):** approval `d2a0b4abbed833d6c45cd5af` was signed by the payer's wallet and anchored with a VRA whose challenge is sha256 of the consent text, then a VAA of the owner's Concordium ID presentation (verified by the node). VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d), VAA [`2cd445a4…`](https://ccdexplorer.io/testnet/transaction/2cd445a4f912b076a3cee5d00ac22367fcc718d8519da820e0fe472a5628d006).
- **EU AI Act Art. 12:** `GET /api/vop/ledger/export?format=json` or `csv` exports the verdict ledger with the Art. 12 fields.
- **Path to production:** [docs/PATH_TO_PRODUCTION.md](docs/PATH_TO_PRODUCTION.md).
