# PayOnce for judges

Concordium testnet and mainnet. Every claim below is something you can open or run. A fuller threat list is in [THREAT_MODEL.md](THREAT_MODEL.md). The README is the live-state table.

**The idea.** Before an agent pays anyone, it checks that the *receiving account* belongs to the *name on the invoice*. The four outcomes are Match, Close match, No match, and Not possible (EU VoP, Reg 2024/886). The agent itself pays only on Match, and only once.

A wallet-binding check proves that a payout address is the agent’s registered wallet (`payTo == agentWallet`). We check a different object: the name the buyer was told to pay, against the account that would receive the money.

## 60-second path

1. Open https://payonce-tau.vercel.app/demo (no wallet).
2. Click through six screens. You should see a Match payment, an impostor stopped, a chain refusal if the agent is forced (`PayeeNotMature`, -29), and a second payment refused on chain (`WrongStatus`, -5).
3. The footer says whether this is a fresh run (`GET /api/demo/run`, `live:true`, less than an hour old) or a labelled replay. The business payee devmo (Test IDP (Business)) is on the live book `<13172,0>` and `check_payee` answers MATCH for it.

Optional, still under a minute: https://payonce-tau.vercel.app/app/proof/census (upper bound: at most 5 of 5,501 mainnet agents meet the *preconditions* of a payee check, snapshot 28 Nov 2026 07:26 UTC) and https://payonce-tau.vercel.app/p/3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue (the payee page of devmo, Test IDP (Business), MATCH).

## Five-minute tour

| Open | You will see |
| --- | --- |
| [/demo](https://payonce-tau.vercel.app/demo) | The whole idea, ~60 s, real transactions when the run is live. |
| [/app](https://payonce-tau.vercel.app/app) | Run-it: load an invoice, Match / No match, pay once from your wallet on the v3 demo book `<13173,0>` (sponsored), or let the agent pay. |
| [/claim](https://payonce-tau.vercel.app/claim) | A company proves its legal name + country from its own Concordium **business** identity, binds it with its own signature (0 CCD), then gets paid by the agent on a Match. |
| [/app?dash=1](https://payonce-tau.vercel.app/app?dash=1) | The dashboard on the v3 demo book `<13173,0>` (90 s cooling-off). Needs a testnet wallet (Browser Wallet 2.10+ or CryptoX Android). Sponsored fees. |
| [/app/sell](https://payonce-tau.vercel.app/app/sell) | Become a payee: register, prove the name, issue an invoice, watch the agent pay it. |
| [/app/proof](https://payonce-tau.vercel.app/app/proof) | Evidence: the agent’s last run, “Try to fool it”, 18+, keyless verifier, census, x402. |
| [`9017c75b…`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e) | A live `/demo` Match payment. |
| [`6bfe195c…`](https://ccdexplorer.io/testnet/transaction/6bfe195c14a8d82295b4a127fb3ab634a27761ce92f7f12aee063b9ff0654ced) | Impostor forced; the chain refused -29. |
| [GET /api/vop/preview](https://payonce-api-n98a.onrender.com/api/vop/preview?payee=4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin&name=Nour%20Design%20Studio) | Preview before you pay: the verdict plus what the contract would do (node dry runs), nothing signed or sent. MCP: `preview_payment`. |
| [SECURITY_REVIEWS.md](SECURITY_REVIEWS.md) | Findings → fix → test → commit, from git history, plus automated tool-based reviews anyone can re-run (`bash qa/verify/verify.sh`, public GitHub workflow `public-verification`). |
| [GET /api/vop/config](https://payonce-api-n98a.onrender.com/api/vop/config) | Contract, verdicts, reject codes -28..-36. |
| [GET /api/census](https://payonce-api-n98a.onrender.com/api/census) | The census JSON the page renders (upper bound, definitions, wording block). |

The v3 module on `<13172,0>` / `<13173,0>` is a verifiable build (`8641046e…`, CCDExplorer “Verified”).

## Thirteen hard questions

1. **“What exactly is new here?”** Checking that `payTo` equals the on-chain `agentWallet` proves the wallet belongs to *an* agent. Our claim is narrower and precise: we check that the receiving account belongs to the *name on the invoice*, with the four EU outcomes.

2. **Where is the zero-knowledge name proof verified?** By a keyless verifier anyone can re-run. The chain enforces the payee’s signature, the cooling-off, the version and pay-once, and the payee's binding commits to the proof's hash.

3. **Which identities give a company Match?** A company Match needs a **business** identity (testnet: Test IDP (Business) #2; mainnet: Global FinReg #3), a V&A V1 proof of `legalName` + `legalCountry` from the payee's own account, and the payee's own `accept_payee` signature over that proof's hash. The flow is live at `/claim`; a company proof from a personal identity provider is refused (tested). It has been run end to end by a real testnet business, devmo (Test IDP (Business), EG), from its own wallet: proof [VRA](https://ccdexplorer.io/testnet/transaction/8034227e36ea2ef54f5a8a6edfd8d9486623c966f7776b9621375b76563e1b68) / [VAA](https://ccdexplorer.io/testnet/transaction/b3cea039dc2f9f1295ca683220611f009bbaa94efe69c614bbd6c071e9e14e6e), binding [`abaa870c…`](https://ccdexplorer.io/testnet/transaction/abaa870c3eb213cdb5ed44469526e7a1f8ab6b1c4f5bf983656f3cf8928fc1f0), and the agent's 1 CCD payment on a Match [`15e1c963…`](https://ccdexplorer.io/testnet/transaction/15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc) (the contract calls the Agent Registry's `agentOf` in the same transaction). Live claim L32.

4. **Has anyone outside the team used it?** Yes. **Outside user #1, external tester** (the name shown on chain is the testnet identity-provider default), invited to try the live site and counted in `/api/stats` `headline.outside_users`; the account is not one of ours (created 24 Nov 2026, funded by an account we do not hold). From their own wallet they acknowledged a payee on the v3 book ([accept_payee `8d863161…`](https://ccdexplorer.io/testnet/transaction/8d863161daa763f3e14840729a9e9502119c2d4bab9d1bec98f871ee2d4976b5)), was paid 1 CCD ([`2c70c7e9…`](https://ccdexplorer.io/testnet/transaction/2c70c7e96b563cad528bd1d8e565e84f901ad4260b4454754d5c393fe47cfdcc)) and paid 1 CCD as the agent ([`99336fc9…`](https://ccdexplorer.io/testnet/transaction/99336fc96b934983abf98de70795652802447ccdc384b4e83395846a22e29b21)). Account: [`4YxsSQ…QZk`](https://ccdexplorer.io/testnet/account/4YxsSQCc2z27UJaaBDSM8Vc4JyeU7NEk3XnYdXWRvQaCrw8QZk). Their feedback changed the product: the new-payee hold is now explained next to the ring, with a “why?”, and shows amber while it runs instead of a red X. **Outside agent #1, external project**: a separate project's own wallet ([`46FcpK…CXZ`](https://ccdexplorer.io/testnet/account/46FcpKjf1LFJb3NSiGVZLiPGbic1U9Pztp1bBs2UfcdfJiMCXZ)) paid the PayOnce seller 0.01 CCD ([`837c6e49…`](https://ccdexplorer.io/testnet/transaction/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4), 5 Dec 2026), also counted.

5. **Why is there no escrow or refund window?** We do not hold funds. A payment goes straight to the bound payee in the same transaction; a refund window would mean taking the money first. After a payment has landed, the contract has no exit (`void_payable` refuses a Paid row). Recourse is prevention: the name check, the cooling-off, and `void_payable` cancelling a reserved invoice *before* it is paid. Shown on [/app/proof/break](https://payonce-tau.vercel.app/app/proof/break).

6. **What does a payment cost?** In the fresh `/demo` run of 28 Nov 2026, the sponsored Match payment cost about 20.36 testnet CCD in network fees, paid by PayOnce’s sponsor, not the new account. Fees vary. They are testnet fees, not an estimate for any other network. The demo book’s cooling-off is 90 s so a judge can watch it; a production book would be 24 h+, set at init.

7. **Which network does PayOnce run on?** Both. Concordium testnet: the full payment flow on the payee books `<13172,0>` (live) and `<13173,0>` (demo). Concordium mainnet: the same verifiable module as the payee book `<10115,0>` (payee bound, invoice #1 registered), agent #5729 on the registry `<10082,0>`, a live payee check (`GET /api/vop/check?network=mainnet`), the registry-checked co-signer (`GET /api/mainnet/pay/check?payer=`) and the post-quantum history root anchored on mainnet (`npx payonce-pq-verify history --network mainnet`). One switch in the header changes the network; the census is a read-only count of registry preconditions.

8. **Can a person override a Close match?** The contract’s `acknowledge_payee` accepts Close match. The agent itself pays only on Match. On the dashboard, a Close match can be paid from the visitor’s wallet only after they sign an approval message with that wallet (`POST /api/approvals/request`, then `/verify`, then `approval=<id>` on `/api/p/:account/pay-tx`). A click alone is refused (`409 needs_signed_approval`). Not possible cannot be acknowledged; the chain would refuse -36, so nothing is offered to sign. No match has no override.

9. **Protocol-Level Tokens / Locks?** EUDemo (a testnet demo token, not a euro stablecoin) is guarded in our API; the API gate checks every token transfer before it is signed.

10. **Do you pay other teams’ x402 services?** The reference buyer lists live sellers, probes for free, and pays only on Match, under a 2.5 CCD cap, labelled as PayOnce’s buyer. A Close match asks a person first. We do not call those sellers “verified” or “safe”.

11. **Why not just check that payTo is the agent's registered wallet?** Because that proves the wallet belongs to *an* agent, not to the *company you meant to pay*. Executed baselines on the same 12 live scenarios (3 repeats): naive 2/12, wallet binding 4/12, PayOnce 12/12 — wallet binding pays a validly badged agent that bills another company's name to its own wallet (`node api/scripts/baselines.mjs`, [latest](docs/proof/baselines-latest.json); live claim L31 in `check-live.mjs`). Wallet binding is still useful; it answers a different question.
12. **Why not just require that a verified business owns the wallet?** Because a business identity proves *a* business stands behind the account, not *which* business the invoice names. In the baselines that owner gate scores 9/12: a validly badged agent owned by a Test IDP (Business) identity (#1714, devmo) bills "PayOnce Labs" to its own wallet and the gate pays it, 3 times out of 3 (live claim L33). PayOnce compares the proven `legalName` with the name on the invoice, in the payee's own signed binding, and refuses. It also refuses the real business under a lookalike ("devm0"). **And an escrow with onboarded payout accounts and a payout-change hold (escrow + payout hold)?** We modelled it at its best (pays only the supplier payout accounts it onboarded, no invoice-name check) on the same 12 scenarios: **8/12**, with 12 auto-payments that should have stopped (wrong company S6, close match S7, a Test IDP (Business) agent billing another name S9, lookalike name B3, all to onboarded accounts). S9 uses agent #1714, whose owner is already an onboarded payout, so the vetted escrow pays it. A hold stops a *changed* account; it does not ask whether the account belongs to the name on the invoice (`docs/proof/baselines-latest.json`, mode `escrow_payout_hold`). Their suppliers also register themselves (`register_supplier`, no legal-name check); with open onboarding, where any badged agent's own wallet is a supplier, the same design scores **4/12** with 24 wrong-payee payments (mode `escrow_self_registered`). The wallet-binding policy (badge + payTo is the agent's wallet) is mode `wallet_binding`, 4/12.
13. **Is the quantum part a gimmick?** It is evidence durability, not payment safety, and we say so. Concordium's own roadmap adds a PQC Attestation Layer (Jan 2027) so quantum computers cannot rewrite chain history ([roadmap](https://www.concordium.com/roadmap), [CTO AMA 26 Nov 2026, 22:28](https://youtu.be/NGkM5ZhC3Uk?t=1348)). A VoP decision must stay provable for years (AML: 5–10). Each PayOnce payment record pins the payment and the payee's binding to their block hashes and is signed with ML-DSA-65 *and* SLH-DSA (two independent PQ families; hash-based is the backup Concordium's Bluepaper names). Verify one in your browser at [/app/proof/quantum](https://payonce-tau.vercel.app/app/proof/quantum) or `node api/scripts/verify-pq-receipt.mjs --q-day`; live claim L35. Payments and identity proofs stay Ed25519/discrete-log until Concordium migrates.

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

# Keyless v2 payment verifier (Node 22+; public node may 429)
cd api && node src/verify-payable-v2.mjs 10 7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197 --doc ../backend/test/invoices/invoice-010-v2-ccd.txt
```


## Business-owned registry agent #1714 (3 Dec 2026)
- Agent **#1714** is owned by devmo `3vfVqd…`, a business identity from **Test IDP (Business)** (provider 2). Register tx `ffe7d1771206f288de9b3fa920b1875c26ae8a1befb154d3f92dbb777cede339`, card pin `616bb1415545929c3206741c6ebb031e9e79a228c9a59ec5c5ce394d4b53be68`. Badge valid (Concordium's check, 15/15). PayOnce's `check_payee` reports this account as a business identity.
- Concordium's team (Andy | Concordium, Discord, 3 Dec 2026, 17:38 Cairo) told us: "We also now have Test IDP (Business) available on testnet, where you can enter any details you want and issue a fake company ID." That is the testnet business-identity path PayOnce uses. In the Concordium wallet: Identities → + → **Test IDP (Business)**, enter company details, create an account, then prove the name at `/claim`.
- Testnet business identities come from **Test IDP (Business)** (provider 2); Global FinReg (provider 3) is the mainnet business identity provider. PayOnce reads the identity provider of the owner account from the chain, so a Test IDP (Business) owner is recognised as a business.
- Separate payment wallet: #1714's `agentWallet` is `3MYc9rQ1…`, a different account from its owner `3vfVqd…`, set with `setAgentWallet` ([`4daf02e9…`](https://ccdexplorer.io/testnet/transaction/4daf02e9013f01fa73c99f6244d03b06daac97186ef59f42a2d88c7cb67ddd64)). A CIS-8 external key (secp256k1) is bound to #1714 with `setExternalReference` ([`1caf96cf…`](https://ccdexplorer.io/testnet/transaction/1caf96cfff94626cc59d41a24ef22cfc4b997b134ddaa8e6c0e295739f9beae5)).

## Agent-to-agent, consent and Art. 12

- **Agent-to-agent badge check, both directions:** PayOnce's buyer agent #1488 checks outside registered agents #1253 and #990 with `check_agent_badge` (official CIS-8004 registry at the last finalized block, Concordium badge, agent card hash). In the other direction, the outside registered agent #1253 checked PayOnce's buyer #1488 through its own public MCP `check_badge` and returned `badge_valid: true`. Record: [docs/proof/a2a-outside-agent-20261204.json](docs/proof/a2a-outside-agent-20261204.json).
- **Close-match consent anchor (Verify and Access):** approval `d2a0b4abbed833d6c45cd5af` was signed by the payer's wallet and anchored with a VRA whose challenge is sha256 of the consent text, then a VAA of the owner's Concordium ID presentation (verified by the node). VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d), VAA [`2cd445a4…`](https://ccdexplorer.io/testnet/transaction/2cd445a4f912b076a3cee5d00ac22367fcc718d8519da820e0fe472a5628d006).
- **EU AI Act Art. 12:** `GET /api/vop/ledger/export?format=json` or `csv` exports the verdict ledger with the Art. 12 fields.
- **Path to production:** [docs/PATH_TO_PRODUCTION.md](docs/PATH_TO_PRODUCTION.md).
