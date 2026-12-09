# PayOnce

[![Verified on CCDExplorer](https://img.shields.io/badge/CCDExplorer-source%20verified-1E8E5E)](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946) [![npm payonce-pq-verify](https://img.shields.io/npm/v/payonce-pq-verify?label=payonce-pq-verify)](https://www.npmjs.com/package/payonce-pq-verify) [![live claims](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fmohamedwael201193%2Fpayonce%2Fmain%2Fstatus%2Fcheck-live-badge.json)](status/check-live.json) [![status monitor](https://github.com/mohamedwael201193/payonce/actions/workflows/monitor.yml/badge.svg?branch=main)](https://github.com/mohamedwael201193/payonce/actions/workflows/monitor.yml) [![census](https://github.com/mohamedwael201193/payonce/actions/workflows/census.yml/badge.svg?branch=main)](https://github.com/mohamedwael201193/payonce/actions/workflows/census.yml) [![tests](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fmohamedwael201193%2Fpayonce%2Fmain%2Fstatus%2Ftests-badge.json&cacheSeconds=300)](https://github.com/mohamedwael201193/payonce/blob/main/status/tests.json)

**One AI agent, three separate controls: who owns its identity, who controls its signing key, who receives its payments.** That is Concordium's own framing ([@Concordium, 2 Dec 2026](https://x.com/i/status/2128120025957740802): "On Concordium, these don't have to be the same party"). The Agent Registry and the account answer the first two. **PayOnce is the third control: Verification of Payee for AI agents, plus the PayOnce PQ Bridge.** We do not build the registry or the wallet. PayOnce's payment contract never holds funds: `pay_ccd` forwards in the same transaction. The CPQR-1 reference vault is a separate public break-it challenge that holds a testnet bounty; in production CPQR runs as a release condition and moves to Protocol-Level Locks ([CPQR-1 §10](docs/CPQR-1.md#10-production-path-protocol-level-locks)).

1. **Before money moves**, the agent checks that the receiving account belongs to the name on the invoice. The answer is one of Match, Close match, No match or Not possible, the same four outcomes EU banks show (Reg 2024/886). On a Match it pays exactly once, and the contract refuses a second payment.
2. **After it pays**, the PayOnce PQ Bridge keeps a post-quantum record of who was paid and why:
   - signed with ML-DSA-65 (FIPS 204) and SLH-DSA (FIPS 205);
   - pinned to the Concordium blocks it was read from;
   - anchored on chain.

   Concordium calls quantum readiness a "collective responsibility" and targets its native PQC Attestation Layer for January 2027. The PayOnce PQ Bridge is our share of that work today: an application-level PQC attestation layer that signs the record of who was paid and why with ML-DSA-65 and SLH-DSA, so the record stays hard to rewrite after Q-day, and lets agents refuse payees without a valid PQ attestation. Concordium transaction signatures and consensus stay Ed25519; the bridge protects the payment evidence and is built to add Concordium's validator attestations as a second witness when they ship ([THREAT_MODEL.md](THREAT_MODEL.md#quantum-readiness-what-changes-after-a-large-quantum-computer-and-what-does-not)).

Runs on Concordium testnet. Built for the Encode Club × Concordium Trusted Agents Hackathon.

**Docs:** [payonce-tau.vercel.app/docs](https://payonce-tau.vercel.app/docs) · **Protocol:** [payonce-tau.vercel.app/protocol](https://payonce-tau.vercel.app/protocol)

## Judge path (3 stops, about 3 minutes)

| Stop | Open | What you see |
| --- | --- | --- |
| 1. Try a check, no wallet | [payonce-tau.vercel.app/#try](https://payonce-tau.vercel.app/#try) | Pick a name: Match, Close match, No match or Not possible, read live from the chain |
| 2. Watch the 60-second run | [/demo](https://payonce-tau.vercel.app/demo) | A Match payment, an impostor stopped, a forced pay refused on chain (-29), a second payment refused on chain (-5) |
| 3. Re-run the proof | [/app/proof/judges](https://payonce-tau.vercel.app/app/proof/judges) | 40/40 live attacks refused, executed baselines 12/12, verified contract module, PQ record in your browser |

Then, with a Concordium testnet wallet (Browser Wallet 2.10+ or CryptoX): the **guided wallet path** [/app/guide?flow=1](https://payonce-tau.vercel.app/app/guide?flow=1) (connect → prove your name → become a payee → get paid → your turn to pay → your record), **Run it** [/app/agents](https://payonce-tau.vercel.app/app/agents) (pay a real invoice from your own wallet or let the buyer agent pay), and **become a verified payee** [/app/get-paid/sell](https://payonce-tau.vercel.app/app/get-paid/sell). A company starts at [/claim](https://payonce-tau.vercel.app/claim).

| In numbers (live testnet, executed) | |
| --- | --- |
| Scenarios decided right, of 12 | **PayOnce 12/12**, business-owner gate 9/12, escrow + payout hold, vetted suppliers 8/12 (best case for it), wallet-binding policy (badge + payTo is the agent's wallet) 4/12, escrow + payout hold, open onboarding 4/12, naive agent 2/12 |
| Wrong-payee payments in 36 runs | **PayOnce 0**, business-owner gate 3, wallet-binding policy 21, escrow + payout hold vetted 12 and open onboarding 24, naive agent 30 (the vetted escrow model pays 12 times when it should stop: the wrong company, a close or lookalike name, or a business-owned agent billing another name, all to an onboarded account) |
| PQ key fingerprints anchored on chain (PVOK1) | [`498da77f…3473d984`](https://ccdexplorer.io/testnet/transaction/498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984) |
| A payee's own PQ key bound (devmo, PVOPB1: ML-DSA-65 + wallet signature) | [`ead9f582…6d2b9f19`](https://ccdexplorer.io/testnet/transaction/ead9f5826cf0ab8b424f2ac2ae52e6b30db521a0d5fb0f608c40eb146d2b9f19) |
| Payments with a post-quantum signed record | Look up by payment tx at `/api/pq/receipt/:tx` (a latest list is at [`/api/pq/receipts`](https://payonce-api-n98a.onrender.com/api/pq/receipts)) |

A wallet-binding check proves that a payout address is the agent’s registered wallet (`payTo == agentWallet`). PayOnce checks a different thing: that the account belongs to the *name on the invoice*.

**Live:**
- [Docs](https://payonce-tau.vercel.app/docs): interactive guide, API reference, MCP tools, SDK and a 5-minute quickstart
- [CPQR-1 protocol page](https://payonce-tau.vercel.app/protocol): live vault, attack playground, WOTS+ and Merkle figures
- [60-second demo](https://payonce-tau.vercel.app/demo)
- [app](https://payonce-tau.vercel.app/app)
- [Q-day switch](https://payonce-tau.vercel.app/app/proof/quantum)
- [census](https://payonce-tau.vercel.app/app/proof/census)
- [API](https://payonce-api-n98a.onrender.com/api/vop/config)
- [PQ_SPEC.md](PQ_SPEC.md)
- [Public verification runs](https://github.com/mohamedwael201193/payonce/actions/workflows/public-verification.yml)

## The PayOnce PQ Bridge

| What | Format | Live |
| --- | --- | --- |
| Payment records | PVOPQ2: the record pins the `pay_ccd` block and the payee's own binding block; ML-DSA-65 + SLH-DSA | [`/api/pq/receipt/816f9d0c…`](https://payonce-api-n98a.onrender.com/api/pq/receipt/816f9d0cfdd4428cbfd201a8daf09f96233513b7f833137f505e71d80a69074f) |
| Ledger head | PVOPQ1, co-signed with both families | [`/api/vop/ledger/head`](https://payonce-api-n98a.onrender.com/api/vop/ledger/head) |
| PayOnce's PQ keys | PVOK1 registerData = `PVOK1 ‖ sha256(ML-DSA pk) ‖ sha256(SLH-DSA pk)` | [`498da77f…`](https://ccdexplorer.io/testnet/transaction/498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984) |
| Payee PQ key binding | PVOPB1: the payee's ML-DSA-65 key **and** its Concordium wallet sign one statement; its hash is anchored on chain | devmo [`ead9f582…`](https://ccdexplorer.io/testnet/transaction/ead9f5826cf0ab8b424f2ac2ae52e6b30db521a0d5fb0f608c40eb146d2b9f19) · [`/api/pq/payee/3vfVq…`](https://payonce-api-n98a.onrender.com/api/pq/payee/3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue) |
| Cross-chain payee address (optional) | PVOXB1: an EVM (EIP-191) or Solana (ed25519) address bound to the Concordium payee, signed by **both** the foreign key and the Concordium wallet; the statement hash is anchored on chain. Binds two identities, moves no funds | devmo EVM [`c92fb952…`](https://ccdexplorer.io/testnet/transaction/c92fb9522e67a5bae8f96f87db4234a1482ae02d4a9e505d5e457a045a65810d) · Solana [`52a95f05…`](https://ccdexplorer.io/testnet/transaction/52a95f05c795b966bb67f216f697ca1d2d2fe0d537d70b04c1321b770bab81e7) · `node api/scripts/verify-xchain.mjs 3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue evm` |
| Proof the payee holds the key now | PVOPC1 challenge-response with the bound key | `POST /api/pq/challenge` |
| Agent-side enforcement | `require_pq=1` on any check: no PQ binding means not payable. MCP: `check_payee {require_pq: true}`, `verify_pq_binding`, `verify_pq_receipt` | [`/api/check-payee?…&require_pq=1`](https://payonce-api-n98a.onrender.com/api/check-payee?payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&legal_name=devmo&require_pq=1) |
| Transport | Hybrid TLS X25519MLKEM768 is already negotiated at both edges (Cloudflare and Vercel) | `openssl s_client -connect payonce-api-n98a.onrender.com:443 -groups X25519MLKEM768` |
| Post-quantum release of contract-held CCD | **CPQR-1.1** (Concordium PQ Release): reference vault `<13231,0>` releases CCD only for a WOTS+/SHA-256 one-time signature from the owner's registered PQ key, verified on chain, to a payee with a VoP Match; a valid signature always consumes its leaf and every digest binds the network. 7,660 NRG per release | [spec](docs/CPQR-1.md) · [v1.1 live run](docs/proof/cpqr-v1-1-testnet-run.json) · [v1 run + 7 refused attacks](docs/proof/PQ_GATED_RELEASE.md) · [Break the Vault](docs/challenge/BREAK_THE_VAULT.md) · [`/api/cpqr/vault`](https://payonce-api-n98a.onrender.com/api/cpqr/vault) |

Verify it without trusting us. The open verifier [`payonce-pq-verify`](packages/payonce-pq-verify) gives you a CLI, a library and a stdio MCP server. It is published on npm as [`payonce-pq-verify@0.4.0`](https://www.npmjs.com/package/payonce-pq-verify).

```sh
npx payonce-pq-verify receipt --tx 816f9d0cfdd4428cbfd201a8daf09f96233513b7f833137f505e71d80a69074f   # 11/11
npx payonce-pq-verify receipt --tx 816f9d0c… --q-day     # only SHA-256 + PQ rows remain; all pass
npx payonce-pq-verify receipt --tx 816f9d0c… --tamper    # edited record: FAILS
npx payonce-pq-verify binding 3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue   # 6/6
npx payonce-pq-verify head                                # 5/5: both head signatures + the key anchor
# from the repo: node packages/payonce-pq-verify/bin/payonce-pq-verify.mjs …  ·  node api/scripts/verify-pq.mjs
```

### CPQR-1: Concordium PQ Release

Release of CCD held in a CPQR-1 vault requires a hash-based post-quantum signature (WOTS+ w=16, SHA-256, Merkle tree of one-time keys) verified on chain by the Concordium contract, to a payee with a recorded VoP Match. In CPQR-1.1 a valid signature always consumes its one-time key (checked before the lock and VoP gate), the last key is reserved for rotation, every digest includes the network id, a committed next key allows time-locked recovery, roots are never reused, and every refused attempt is recorded on chain. The same module carries the non-custodial PQ Agent Mandate. Spec: [CPQR-1: Concordium PQ Release, authored by PayOnce (devmo)](docs/CPQR-1.md).

| | |
| --- | --- |
| Vault (testnet) | CPQR-1.1 `<13231,0>` (`cpqr_v1_1`), verifiable module `564af2bd…148e640d`. v1 history: `<13228,0>` |
| PQ release | [`0b59b6f0…`](https://ccdexplorer.io/testnet/transaction/0b59b6f08ad5df7af621e76ae02b7a24c0a2f58bb62b4246fd9f841fedc045cb): 1 CCD to devmo, one-time key 1, 7,660 NRG (≈ €0.15) |
| Attacks refused on chain | v1.1: exact replay, re-aimed signature, forged signature, reserved last key; v1: [7 tx](docs/proof/PQ_GATED_RELEASE.md#attack-suite-all-refused-on-chain) |
| Key lifecycle on chain | rotation, emergency recovery started, cancelled, restarted and finished after its time lock (key epoch 1): [run journal](docs/proof/cpqr-v1-1-testnet-run.json) |
| Challenge | 100 testnet CCD in lock 0 of `<13231,0>`: [Break the Vault](docs/challenge/BREAK_THE_VAULT.md) |
| Sign / verify | `npx payonce-pq-verify@0.3.2 cpqr keygen\|register\|sign\|verify\|status`; `import { verifyReleaseV11 } from 'payonce-pq-verify/cpqr-mandate'`; MCP `concordium_pq_verify_release`, `concordium_pq_get_mandate`, `concordium_pq_check_payment`, `concordium_pq_vault_status` |
| API | `GET /api/cpqr`, `/api/cpqr/vault`, `/api/cpqr/attempts`, `/api/cpqr/digest`, `POST /api/cpqr/verify`, `GET /api/cpqr/mandate/:id`, `GET|POST /api/cpqr/check`; v1 history `/api/cpqr/v1/vault`, `/api/cpqr/v1/attempts` |

Migration: once Concordium's validators attest blocks with PQ signatures, the verifier adds that attestation as a second, independent witness for every pinned block. Records and formats stay the same. See [PQ_SPEC.md](PQ_SPEC.md).

### History Witness (PVOHR1)

Every hour, and after each payment, PayOnce puts its whole hash-chained ledger (check answers, approvals and every post-quantum signed payment record) into an RFC 6962 Merkle tree. The root is post-quantum signed with **ML-DSA-65 and SLH-DSA-SHA2-192s** (both NIST category 3). It embeds the last finalized Concordium block (read from a node, confirmed by a second source) and the previous root's hash, so the roots form a chain. Each root is anchored with an 82-byte `registerData` (`PVOHR1 ‖ n ‖ tree_size ‖ merkle_root ‖ sha256(statement)`, hashes only). This is a second, application-level witness to the blocks our agents relied on, complementary to Concordium's planned PQC Attestation Layer (January 2027). Accounts still sign with Ed25519.

| What | Live |
| --- | --- |
| Signed roots, newest first | [`/api/history/roots`](https://payonce-api-n98a.onrender.com/api/history/roots) · root 1 anchored in [`8ec2e323…`](https://ccdexplorer.io/testnet/transaction/8ec2e32326d07d1d9ae2ccd2803612cd116176f2f4124a5b45f0bbf9ffaf7eb8) · copies in [`status/history/`](status/history) |
| One root with both signatures | [`/api/history/root/latest`](https://payonce-api-n98a.onrender.com/api/history/root/latest) |
| Inclusion of any record (seq, entry hash, PQ record hash or payment tx) | [`/api/history/inclusion/:recordId`](https://payonce-api-n98a.onrender.com/api/history/inclusion/26730) |
| Append-only between two roots | [`/api/history/consistency?from=1&to=<n>`](https://payonce-api-n98a.onrender.com/api/history/consistency?from=1) |
| Owner-bound keys (PVOK2): each registry owner anchors `sha256(statement)`; both PQ keys sign the statement | #1488 [`08c43dc3…`](https://ccdexplorer.io/testnet/transaction/08c43dc37827478333b37039ab506224aadee912d586bb6b7cffa3048ea2b2ca) · #1714 [`04817706…`](https://ccdexplorer.io/testnet/transaction/048177060a4c9f71dc36b25e4513b6290de5fd71b921225b4f84e734a4fd1658) · [`/.well-known/agent-keys.json`](https://payonce-tau.vercel.app/.well-known/agent-keys.json) |
| Agent check before paying | MCP `check_pq_readiness` · [`/api/pq/readiness?agent_id=1714&network=testnet`](https://payonce-api-n98a.onrender.com/api/pq/readiness?agent_id=1714&network=testnet) |
| Mandate rule `require_pq_record` (optional, off by default; buyer-agent signer policy) | refusal receipt in [`/api/x402/purchases`](https://payonce-api-n98a.onrender.com/api/x402/purchases) (`refused_by_mandate_rule`, nothing signed) |
| Try to rewrite history in your browser | [/app/proof/history](https://payonce-tau.vercel.app/app/proof/history) |

Pinned fingerprints (also in the verifier package): ML-DSA-65 `f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985` · SLH-DSA-SHA2-128f `3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759` · SLH-DSA-SHA2-192s `89065c0fcb6464e3e5a29a95f0401aed7410b6a62b969a8dcde9adc8c4dfb128`.

```sh
npx payonce-pq-verify@0.4.0 history             # signatures, chain, anchor, block on a public indexer, inclusion, consistency
npx payonce-pq-verify@0.4.0 history --tamper    # one byte of a past record edited: inclusion FAILS
```

## Proof in 60 seconds

| Claim | Open or run it |
| --- | --- |
| Four PayOnce agents hold a **valid official badge** on the Agent Registry `<12802,0>` | [#1476](https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9XawpXHMjTN5ocrA5a?network=testnet) · [#1488](https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9Xp5bhbLsQrw7yTyph?network=testnet) · [#1506](https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9Y9nGU4KaM7DBDXRgm?network=testnet) · [#1554](https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9UE8M6sTcxSaorAr8W?network=testnet) (`badge_valid: true`, no issues) |
| **Executed baselines**, 12 live scenarios, 3 repeats each, six policies: naive agent **2/12** (30 wrong-payee payments), wallet-binding policy (valid badge + payTo is the agent's own account) **4/12** (21), business-owner gate (wallet binding + a business identity owns the wallet) **9/12** (3), escrow + payout hold, vetted suppliers (best case: only supplier payout accounts the buyer onboarded, no name check) **8/12** (12 auto-payments that should have stopped: S6, S7, S9, B3), escrow + payout hold, open onboarding (a supplier registers its own account; no name check) **4/12** (24), PayOnce **12/12** (36/36 runs, 0) | `node api/scripts/baselines.mjs` → [docs/proof/baselines-latest.json](docs/proof/baselines-latest.json). Decision only, keyless; no baseline pays. |
| **A real business identity, end to end.** devmo (Test IDP (Business), EG) proved `legalName` + `legalCountry` from its own wallet (key not on our server), signed its own binding, waited out the hold, and was paid 1 CCD by the agent on a Match; the contract read the Agent Registry (`agentOf`) in the same transaction | proof [VRA](https://ccdexplorer.io/testnet/transaction/8034227e36ea2ef54f5a8a6edfd8d9486623c966f7776b9621375b76563e1b68) · [VAA](https://ccdexplorer.io/testnet/transaction/b3cea039dc2f9f1295ca683220611f009bbaa94efe69c614bbd6c071e9e14e6e) · binding [`abaa870c…`](https://ccdexplorer.io/testnet/transaction/abaa870c3eb213cdb5ed44469526e7a1f8ab6b1c4f5bf983656f3cf8928fc1f0) · payment [`15e1c963…`](https://ccdexplorer.io/testnet/transaction/15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc) · [payee page](https://payonce-tau.vercel.app/p/3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue) · try yours at [/claim](https://payonce-tau.vercel.app/claim) |
| **Outside user #1, external tester** (3 Dec 2026; the name shown on chain is the testnet identity-provider default). From their own Concordium wallet on the live site (funded from an account the team does not hold) they claimed a payee name at /claim and signed the binding on the v3 book, were paid 1 CCD, and paid 1 CCD. Counted in [`/api/stats`](https://payonce-api-n98a.onrender.com/api/stats) `headline.outside_users` | [account `4YxsSQ…QZk`](https://ccdexplorer.io/testnet/account/4YxsSQCc2z27UJaaBDSM8Vc4JyeU7NEk3XnYdXWRvQaCrw8QZk) · [accept_payee `8d863161…`](https://ccdexplorer.io/testnet/transaction/8d863161daa763f3e14840729a9e9502119c2d4bab9d1bec98f871ee2d4976b5) · [received `2c70c7e9…`](https://ccdexplorer.io/testnet/transaction/2c70c7e96b563cad528bd1d8e565e84f901ad4260b4454754d5c393fe47cfdcc) · [paid `99336fc9…`](https://ccdexplorer.io/testnet/transaction/99336fc96b934983abf98de70795652802447ccdc384b4e83395846a22e29b21) |
| **Outside agent #1, external project** (4–5 Dec 2026). A separate project's own wallet (funded from an account the team does not hold) paid the PayOnce seller account 0.01 CCD in a sponsored transfer, finalized 5 Dec 2026 01:33 Cairo time. Counted in [`/api/stats`](https://payonce-api-n98a.onrender.com/api/stats) `headline.outside_users` | [account `46FcpK…CXZ`](https://ccdexplorer.io/testnet/account/46FcpKjf1LFJb3NSiGVZLiPGbic1U9Pztp1bBs2UfcdfJiMCXZ) · [paid `837c6e49…`](https://ccdexplorer.io/testnet/transaction/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4) |
| v3 contract is a **verifiable build** (CCDExplorer “Verified”) | [module `8641046e…`](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946) |
| **Buyer agent on the v3 payee book** (4 Dec 2026): check_payee before every payment, only Match pays, the signed mandate (0.10 CCD per purchase) enforced before signing. Paid 0.05 + 0.04 CCD, refused 0.50 CCD over the cap, refused a lookalike as Not possible | [`/api/agent/latest`](https://payonce-api-n98a.onrender.com/api/agent/latest) · [`c057b8f0…`](https://ccdexplorer.io/testnet/transaction/c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab) · [`1aa4fbb7…`](https://ccdexplorer.io/testnet/transaction/1aa4fbb74e7694af353c78b404fe393ca50d939928bd098fbeb39a1eb19ca20c) · `npx -y payonce-pq-verify@0.3.2 receipt --tx c057b8f0…` (11/11) |
| Red team ("Try to break it", no wallet): 40/40 attacks refused with the expected answer; 0 false MATCH in 1,011 impostor checks (1,060 cases) | [`/api/proof/attacks`](https://payonce-api-n98a.onrender.com/api/proof/attacks) · [`/api/proof/false-green`](https://payonce-api-n98a.onrender.com/api/proof/false-green) |
| **Post-quantum signed records of who was paid, and why.** Every PayOnce payment gets a record (PVOPQ2) that pins the `pay_ccd` and the payee's own `accept_payee` to their Concordium block hashes, carries the verdict the agent acted on, is chained into the verdict ledger, and is signed with **ML-DSA-65** (FIPS 204, lattice) **and SLH-DSA-SHA2-128f** (FIPS 205, hash-based). The same idea as Concordium's roadmap PQC Attestation Layer (Jan 2027), applied today to payment evidence. Verify one in your browser, then flip the Q-day switch. Scope: the record is post-quantum signed; Concordium transaction signatures stay Ed25519 (see [THREAT_MODEL.md](THREAT_MODEL.md#quantum-readiness-what-changes-after-a-large-quantum-computer-and-what-does-not) | [/app/proof/quantum](https://payonce-tau.vercel.app/app/proof/quantum) · `node api/scripts/verify-pq-receipt.mjs --tx 15e1c963… --q-day` · [receipt](https://payonce-api-n98a.onrender.com/api/pq/receipt/15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc) · [`/api/pq/key`](https://payonce-api-n98a.onrender.com/api/pq/key) |
| Every public claim, re-checked live (39 claims, HTTP only, no keys), **by GitHub every 6 hours**, not by our server | `node tools/census/check-live.mjs` · [status/check-live.json](status/check-live.json) · [runs](https://github.com/mohamedwael201193/payonce/actions/workflows/check-live.yml) |

A judge path and the hard questions: [JUDGES.md](JUDGES.md). Threats and the defence for each: [THREAT_MODEL.md](THREAT_MODEL.md). Findings, fixes, tests and commits, plus automated tool-based reviews anyone can re-run: [SECURITY_REVIEWS.md](SECURITY_REVIEWS.md). Machine-readable: [llms.txt](llms.txt) (also at `/llms.txt` on the site).

## The 60-second run

Open [/demo](https://payonce-tau.vercel.app/demo). Six screens, one button each: a Match payment, an impostor stopped, the chain refusing a forced pay (`PayeeNotMature`, -29), and a second payment refused on chain (`WrongStatus`, -5). When `GET /api/demo/run` has a fresh run (`live:true`, less than an hour old) you are watching that run; otherwise you watch a recorded run, marked as recorded with its time.


## Hackathon components: where each one is built and proven

| Required component | How PayOnce uses it | Code | Live proof |
| --- | --- | --- | --- |
| Concordium ID / Verify and Access | Business name proof for payees (Test IDP (Business)), 18+ age proof, and the consent anchor on a Close match (VRA request + VAA audit record; the VRA challenge is sha256 of the consent text) | `api/src/payee-proof.mjs`, `api/src/wallet-age.mjs`, `api/src/consent.mjs`, `api/src/approval-consent.mjs` | devmo bound [`1946b8c3…`](https://ccdexplorer.io/testnet/transaction/1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3) · Close-match consent VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d), VAA [`2cd445a4…`](https://ccdexplorer.io/testnet/transaction/2cd445a4f912b076a3cee5d00ac22367fcc718d8519da820e0fe472a5628d006) |
| Agent Registry + Verified by Concordium badge | Buyer, sellers, service and a business-owned agent on the official CIS-8004 registry; badge checked through the official registry MCP; agent-to-agent badge check in both directions with an outside registered agent | `api/src/mcp-client.mjs`, `api/src/agent-badge-a2a.mjs`, `docs/REGISTRY.md` | [registry `<12802,0>`](https://ccdexplorer.io/testnet/instance/12802/0) · #1714 separate payment wallet [`4daf02e9…`](https://ccdexplorer.io/testnet/transaction/4daf02e9013f01fa73c99f6244d03b06daac97186ef59f42a2d88c7cb67ddd64) · #1714 CIS-8 external-key binding [`1caf96cf…`](https://ccdexplorer.io/testnet/transaction/1caf96cfff94626cc59d41a24ef22cfc4b997b134ddaa8e6c0e295739f9beae5) · [A2A run, both directions](docs/proof/a2a-outside-agent-20261204.json) |
| x402 | PayOnce sells `check_payee` over x402 (402, 0.01 CCD, fee sponsored); a two-way gate verifies the buyer agent before settling | `api/src/x402-seller.mjs`, `api/src/buyer-gate.mjs`, `api/src/x402-client.mjs` | [sales](https://payonce-api-n98a.onrender.com/api/x402/sales) · paid check [`d7899b4f…`](https://ccdexplorer.io/testnet/transaction/d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61) |
| Protocol-Level Tokens (PLTs) | Same payee check on the testnet euro PLT EUDemo (reserve → transfer → confirm, pay-once) | `docs/EUDEMO.md` | EUDemo transfer [`7ddeb828…`](https://ccdexplorer.io/testnet/transaction/7ddeb8280c8e85dd42c2c691d1b308117d09cf0534cee7c02b18abb65a60eb8b) |
| Sponsored transactions | PayOnce's sponsor co-signs the buyer's payment and x402 fee, so the buyer pays only the invoice amount | `api/src/relayer.mjs`, `docs/FEES.md` | sponsored EUDemo vendor approval [`a51b2c4f…`](https://ccdexplorer.io/testnet/transaction/a51b2c4f3bc4107e44a35949610032087db02884861338da7d6e44110b25e19f) |
| Agent Registry MCP | PayOnce calls the official registry MCP (`agent_of`, `agents_by_owner`, `check_badge`, `verify_agent_card`) and hosts its own MCP with `check_agent_badge` and `verify_agent_card` | `api/src/mcp-client.mjs`, `agent/src/tools.mjs` | `https://payonce-api-n98a.onrender.com/mcp` · [official MCP](https://agent-registry-mcp.concordium.com/mcp) |

## Every feature, with proof

### The payee check

| Feature | What it does | Where | Proof |
| --- | --- | --- | --- |
| `check_payee`: four verdicts | Checks that the receiving account belongs to the name on the invoice: Match, Close match, No match, Not possible (the EU VoP outcomes, Reg 2024/886) | `GET /api/vop/check`, `GET /api/check-payee`; [Try a check](https://payonce-tau.vercel.app/#try); [/app/pay/check](https://payonce-tau.vercel.app/app/pay/check) | [devmo → MATCH](https://payonce-api-n98a.onrender.com/api/vop/check?seller=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo) |
| Payee book v3, verifiable build | The payee signs its own binding over its identity anchor; chain-enforced cooling-off; buyer acknowledgment; pay-once; reject codes -28 … -36 | demo book [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0), live book [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0) | module [`8641046e…`](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946) Verified on CCDExplorer |
| Business identity payees | Company proofs ask business identity providers only (testnet: Test IDP (Business), provider 2) and reveal `legalName` + `legalCountry` | [/claim](https://payonce-tau.vercel.app/claim) | devmo bound on the live book [`1946b8c3…`](https://ccdexplorer.io/testnet/transaction/1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3) |
| Preview before you pay | Verdict plus node dry runs of what the contract would do, before anything is signed; decision `pay`, `pay_after_acknowledgment`, `person_decides`, `do_not_pay` or `retry` | `GET /api/vop/preview`; MCP `preview_payment`; [/app/pay/check](https://payonce-tau.vercel.app/app/pay/check), [/app/pay/agents](https://payonce-tau.vercel.app/app/pay/agents) | [preview API](https://payonce-api-n98a.onrender.com/api/vop/preview?payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo) |
| Close match → human approval | The payer's wallet signs the payee, name, amount, verdict evidence hash, invoice hash and expiry | `POST /api/approvals/request`, `/api/approvals/:id/verify` | hash-chained into the verdict ledger |
| Payee page and embeddable badge | Public page and JSON card for any account: name proof, book status, bind tx, live check, SVG/Markdown/HTML badge | [/p/devmo](https://payonce-tau.vercel.app/p/3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue); `GET /api/p/:account`; `GET /api/badge/:account.svg` | — |
| Verdict ledger | Every verdict and approval hash-chained; head anchored with registerData `PVOH1`. A later `PVOR1` chain_repair entry may attest one exact prev-link break; `/verify` and `payonce-pq-verify ledger` accept it only with ML-DSA-65 + SLH-DSA signatures from the pinned keys and a finalized registerData `PVOR1` anchor whose bytes match. A published repair at ledger seq 8120 attests the prev-link at seq 7714; registerData [`faad4acc…`](https://ccdexplorer.io/testnet/transaction/faad4acc0d15066e93baa9ffcc6b562b7d55f5cd3ad83c35bbf075d0eefd88f6) is finalized. Any other break fails. | `GET /api/vop/ledger`, `/head`, `/verify`; `npx payonce-pq-verify ledger` | [head](https://payonce-api-n98a.onrender.com/api/vop/ledger/head) |
| Delivery reference | The payer's wallet signs a delivery-note hash tied to one finalized payment; appended to the verdict ledger | `POST /api/delivery-ref/message`, `POST /api/delivery-ref`, `GET /api/delivery-ref/:tx` | `api/src/delivery-ref.mjs` |

| Invoice parser | Deterministic extraction of the payee name, account, amount and reference from invoice text, then `check_payee` on the parsed fields | `POST /api/invoices/parse` | `api/src/invoice-parse.mjs` |
| Close match consent anchor (Verify and Access) | After the payer's wallet signs a Close-match approval, PayOnce anchors the consent with V&A V1: the VRA challenge is sha256 of a consent text that names the approval id, payer, payee, invoice name, amount and check_payee evidence hash; the owner's Concordium ID presentation answers it and the VAA is anchored | `POST /api/approvals/:id/consent-anchor`, `GET /api/approvals/:id/consent-anchor` | VRA [`45d8a0c3…`](https://ccdexplorer.io/testnet/transaction/45d8a0c3ff3c0f35b32d697502751f6cb818439be4c576b2e2335ebeec82397d) · VAA [`2cd445a4…`](https://ccdexplorer.io/testnet/transaction/2cd445a4f912b076a3cee5d00ac22367fcc718d8519da820e0fe472a5628d006) |
| EU AI Act Art. 12 log fields and export | Receipts and PQ records carry an Art. 12 sibling block (event timestamp, provider, agent, model, task, task giver, authoriser, decisions, payment, errors, human overrides, retention of at least 6 months) outside the hashed and signed bytes, so every existing hash and signature still verifies; export of the verdict ledger as JSON or CSV; the lawful owner route (registry owner account → Concordium ID identity provider → court order via the Privacy Guardians) | `api/src/art12-fields.mjs`; `GET /api/vop/ledger/export?format=json` or `?format=csv` | [ledger head](https://payonce-api-n98a.onrender.com/api/vop/ledger/head) |
| Agent-to-agent badge check | `check_agent_badge` takes a token id, badge token address or owner account and reads the official CIS-8004 registry at the last finalized block, the badge check and the agent card hash; with `pay_to` it compares the agent's payment wallet with the account that would be paid | hosted MCP `check_agent_badge`, `verify_agent_card`; `GET /api/a2a/agent-check` | [both-direction run with an outside registered agent](docs/proof/a2a-outside-agent-20261204.json) |
| Business-owned agent #1714: separate payment wallet + CIS-8 | The agent's payment wallet `3MYc9rQ1…` is a separate account from its owner `3vfVqd…`, set with `setAgentWallet`; a CIS-8 external key (secp256k1) is bound with `setExternalReference` | official CIS-8004 `<12802,0>`, CIS-8 `<12801,0>` | [`4daf02e9…`](https://ccdexplorer.io/testnet/transaction/4daf02e9013f01fa73c99f6244d03b06daac97186ef59f42a2d88c7cb67ddd64) · [`1caf96cf…`](https://ccdexplorer.io/testnet/transaction/1caf96cfff94626cc59d41a24ef22cfc4b997b134ddaa8e6c0e295739f9beae5) |

### App navigation: 5 sections

The app sidebar has five items. Each opens in-page sub-tabs that have their own address, so every feature is two clicks or fewer from anywhere in the app. On phones the same five items are a bottom tab bar.

| Section | Sub-tabs (address) |
| --- | --- |
| Home | Journey stepper and status: [/app](https://payonce-tau.vercel.app/app) |
| Pay | [Pay an invoice](https://payonce-tau.vercel.app/app/pay) · [Check a payee](https://payonce-tau.vercel.app/app/pay/check) · [Agent payments](https://payonce-tau.vercel.app/app/pay/agents) (spend caps) |
| Get paid | [Get verified](https://payonce-tau.vercel.app/app/get-paid) · [Sell checks](https://payonce-tau.vercel.app/app/get-paid/sell) · [Payee books](https://payonce-tau.vercel.app/app/get-paid/books) |
| Agents | [Run an agent](https://payonce-tau.vercel.app/app/agents) · [MCP and SDK](https://payonce-tau.vercel.app/app/agents/tools) · [x402](https://payonce-tau.vercel.app/app/agents/x402) |
| Proof | [Receipts](https://payonce-tau.vercel.app/app/proof) · [Break the Vault (CPQR-1)](https://payonce-tau.vercel.app/app/proof/vault) · [Quantum (PQ Bridge)](https://payonce-tau.vercel.app/app/proof/quantum) · [Ledger and attacks](https://payonce-tau.vercel.app/app/proof/ledger) |

`/app/receipt` opens a receipt page: paste a link or seller/id, or pick a listed receipt. Lookup follows the book the payment used. On `/app/pay` the payer can set the amount from 0.1 CCD up to the invoice (a 0.1 CCD invoice is created when they choose 0.1). They send only that amount; PayOnce sponsors the network fee (20.1 CCD, €0.05 at the on-chain energy price). Journey steps and check history are kept per connected account, and past activity is labelled “Earlier on this account”. A receipt shows the spend-mandate caps only when that payment was made under the mandate; the record of who was paid, and why, is post-quantum signed (ML-DSA-65 + SLH-DSA), with a verify command on the receipt. Accounts still sign with Ed25519. A visible For agents link in the nav and footer points to [`/llms.txt`](https://payonce-tau.vercel.app/llms.txt) and [/app/agents/tools](https://payonce-tau.vercel.app/app/agents/tools). Earlier addresses keep working and open their new home: `/app/check` → `/app/pay/check`, `/app/payments` → `/app/pay/agents`, `/app/wallet` → `/app/pay`, `/app/get-verified` → `/app/get-paid`, `/app/sell` → `/app/get-paid/sell`, `/app/books` → `/app/get-paid/books`, `/app/run` → `/app/agents`, `/app/x402` and `/app/proof/x402` → `/app/agents/x402`, `/app/receipts` → `/app/proof`, `/app/vault` → `/app/proof/vault`.

**Break the Vault (CPQR-1).** [/app/proof/vault](https://payonce-tau.vercel.app/app/proof/vault) reads the CPQR-1.1 vault `<13231,0>` live: CCD in the vault, refused attempts, releases and one-time keys left, plus every refused attempt recorded on chain with its transaction. "Try to break it" starts from the published release of lock 1, lets you change a signature byte, swap the payee or point it at the 100 CCD lock, and asks `POST /api/cpqr/verify` what the vault's hash-based check says. The release authorization is post-quantum signed: the vault releases held CCD only for a hash-based post-quantum signature checked on chain.

### The product: what a person does

| Feature | What it does | Where |
| --- | --- | --- |
| Try a check, no wallet | Real `check_payee` on example names, verdict on screen | [/#try](https://payonce-tau.vercel.app/#try) |
| Guided wallet path (6 steps) | Connect → prove your name → become a payee → get paid → your turn to pay → your record; sponsored transactions, x402 services and the 18+ gate in the pay step | [/app/guide?flow=1](https://payonce-tau.vercel.app/app/guide?flow=1) |
| Run it | Choose the payer (your own wallet: Concordium Browser Wallet or CryptoX over QR; or PayOnce's buyer agent) → get a real invoice → Match/No match → approve → paid once → receipt; second payment refused | [/app/agents](https://payonce-tau.vercel.app/app/agents) |
| Become a verified payee | Your wallet registers an agent on the official CIS-8004 registry (mint + pin card), signs the listing and registers an invoice; the buyer agent pays it once | [/app/get-paid/sell](https://payonce-tau.vercel.app/app/get-paid/sell) |
| Company checklist | Steps for a company on Test IDP (Business) to prove its legal name and become a payee | [/claim](https://payonce-tau.vercel.app/claim) |
| App overview, payments, receipts, payee books | KPIs, agent-run activity, receipt printer, spend-mandate caps; receipts verified on the book the payment used (v2 and both v3 books); Check a payee includes a live form | [/app](https://payonce-tau.vercel.app/app) · [/app/pay/agents](https://payonce-tau.vercel.app/app/pay/agents) · [/app/proof](https://payonce-tau.vercel.app/app/proof) · [/app/get-paid/books](https://payonce-tau.vercel.app/app/get-paid/books) |
| 60-second run | Six screens: Match payment, impostor stopped, forced pay refused, second pay refused | [/demo](https://payonce-tau.vercel.app/demo) |
| 18+ check | Age proof from the visitor's Concordium wallet, or the hosted scoped prover | [/app/proof/age](https://payonce-tau.vercel.app/app/proof/age) |

### Agents, x402 and packages

| Feature | What it does | Proof |
| --- | --- | --- |
| Autonomous payer agent with VoP guard | NEAR AI planner; policy outside the model: pays only a chain-bound payee with MATCH, cooled off, same book version; bank-details-change messages refused | [/app/proof/agent](https://payonce-tau.vercel.app/app/proof/agent) |
| Spend mandate | Buyer-signed: 0.1 CCD per purchase, 1 CCD total, until 12 Dec 2026; enforced before the agent signs | anchor [`20532cf4…`](https://ccdexplorer.io/testnet/transaction/20532cf4ef2ce8416f5c307510ac8893f9eadc1f9039a80d81653e98fa828a68) |
| PayOnce sells `check_payee` over x402 | 402 for 0.01 CCD (fee sponsored), then the verdict; two-way gate verifies the buyer before settling | [sales](https://payonce-api-n98a.onrender.com/api/x402/sales) · [`d7899b4f…`](https://ccdexplorer.io/testnet/transaction/d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61) · [/app/proof/x402](https://payonce-tau.vercel.app/app/proof/x402) |
| x402 delivery read-back | A paid check is delivered for a confirmed payment by reading the submitted transfer back from the chain, one delivery per payment (a repeat read returns the same recorded delivery) | [`e0af30e1…`](https://ccdexplorer.io/testnet/transaction/e0af30e15bc128ca2ffee14c4c35eb2e6e2206669c42db7d20a1ad32c54cb51f) · `GET /api/x402/delivery?tx=e0af30e1…&payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo` → `delivered: true`, MATCH · [proof](docs/proof/X402_PAID_CHECK.md) |
| Hosted MCP and A2A | 15 read-only MCP tools (check_payee, preview_payment, invoice tools, verify_pq_receipt, verify_pq_binding, check_pq_readiness, check_agent_badge, verify_agent_card, plus CPQR-1.1 `concordium_pq_get_mandate`, `concordium_pq_check_payment`, `concordium_pq_verify_release`); `pay_payable` and `buy_x402` when payment is enabled; A2A `message/send` | `https://payonce-api-n98a.onrender.com/mcp` · `/a2a` |
| npm and GitHub Action | `payonce-check-payee` 0.2.0 (adds `protect(x402Client, { network })`: fail-closed, five checks before any payment), 0.1.2 before, `payonce-mcp` 0.2.2, `payonce-pq-verify` 0.3.2; Action fails the step unless the payee matches; listed in the official MCP Registry | [npm](https://www.npmjs.com/package/payonce-check-payee) · [Action](https://github.com/mohamedwael201193/payonce-check-payee-action) |
| Live agent-card audit | Every PayOnce agent card (testnet #1476, #1506, #1488, #1714, #1553; mainnet #5729, read-only) checked against Concordium's registry: five registry checks, card fields, endpoints, badge | [/audit](https://payonce-tau.vercel.app/audit) | [`/api/agents/audit`](https://payonce-api-n98a.onrender.com/api/agents/audit) |
| Three separate controls | Who owns the identity (CIS-8004 owner), who controls the signing key (CIS-8 `owner_of_key`), who receives payments (agentWallet), per agent | [/controls](https://payonce-tau.vercel.app/controls) | [`/api/controls?network=testnet`](https://payonce-api-n98a.onrender.com/api/controls?network=testnet) · [`/api/cis8/key?token=1714`](https://payonce-api-n98a.onrender.com/api/cis8/key?token=1714) |
| Business claim and same-name search | Challenge-bound business proof from the wallet (legalName and country only); whole-registry search for agents with the same or a similar name, shown as facts | [/claim](https://payonce-tau.vercel.app/claim) | [`/api/registry/lookalikes?name=PayOnce Seller`](https://payonce-api-n98a.onrender.com/api/registry/lookalikes?name=PayOnce%20Seller&network=testnet) |
| Third-party agent, both directions | The newest badged agent PayOnce does not run is checked by our buyer, and our buyer is checked the way it would check us; no contact with its owner | [/audit](https://payonce-tau.vercel.app/audit) | [`/api/a2a/outside`](https://payonce-api-n98a.onrender.com/api/a2a/outside) |
| x402 v2 conformance | Both paid routes checked live (15/15 each); 9 facilitator checks and 4 sponsor safeguards, one test each (`api/test/x402-nine-checks.test.mjs`) | [/audit](https://payonce-tau.vercel.app/audit) | [`/api/x402/compliance`](https://payonce-api-n98a.onrender.com/api/x402/compliance) |
| Who did what, per payment | Payer, fee sponsor, mandate, payee check, contract call, paid agent, post-quantum signed record, and Concordium's lawful route from agent to identity provider | [/accountability](https://payonce-tau.vercel.app/accountability) | [`/api/accountability/c057b8f0…`](https://payonce-api-n98a.onrender.com/api/accountability/c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab) |
| Consent bound to exact terms | An owner approval covers only the terms it was anchored for (payer, amount, asset, payee, payable); a replay onto changed terms is refused with `consent_terms_mismatch` | `api/src/consent.mjs` | `api/test/integration.test.mjs` |

### Proof

| Feature | Result | Where |
| --- | --- | --- |
| Live attack catalogue | 40/40 attacks refused with the expected answer | [`/api/proof/attacks`](https://payonce-api-n98a.onrender.com/api/proof/attacks) · [/app/proof/judges#break-it](https://payonce-tau.vercel.app/app/proof/judges#break-it) · [/app/proof/break](https://payonce-tau.vercel.app/app/proof/break) |
| Executed baselines | PayOnce 12/12 · business-owner gate 9/12 · vetted payout hold 8/12 · wallet binding 4/12 · self-registered 4/12 · naive 2/12 | [baselines-latest.json](docs/proof/baselines-latest.json) |
| False-green benchmark | 0 false MATCH in 1,011 impostor checks (1,060 cases) | [`/api/proof/false-green`](https://payonce-api-n98a.onrender.com/api/proof/false-green) |
| Registry census | 5 of 5,697 mainnet and 11 of 1,710 testnet agents meet the payee-check preconditions | [/app/proof/census](https://payonce-tau.vercel.app/app/proof/census) |
| Public verification on GitHub | Unit and contract tests, property/fuzz, clippy, cargo-audit, cargo-deny, npm audit, semgrep, live reads, every 6 h | [public-verification runs](https://github.com/mohamedwael201193/payonce/actions/workflows/public-verification.yml) |
| Security reviews log | Findings → fixes → tests → commits | [SECURITY_REVIEWS.md](SECURITY_REVIEWS.md) |

## On the official Agent Registry

Four PayOnce agents hold a **valid Concordium badge** on the official CIS-8004 registry `<12802,0>` (testnet). Concordium's own check returns `badge_valid: true`, 15/15, no issues. Each agentWallet is bound by that wallet's own signature:
Seller **#1476** `JyP9XawpXHMjTN5ocrA5a` · Buyer **#1488** `JyP9Xp5bhbLsQrw7yTyph` · Seller 2 **#1506** `JyP9Y9nGU4KaM7DBDXRgm` · check_payee service **#1554** `JyP9UE8M6sTcxSaorAr8W` · open seller **#1553** `JyP9UD2sAqxh8KLy15tFi`.
The cards are hosted on our domain under `/.well-known/registry/`. Transactions, raw check output and how to re-run it: [docs/REGISTRY.md](docs/REGISTRY.md).

Payments run in **CCD or EUDemo** (the testnet euro PLT), with the same payee check on both. EUDemo run, buyer paid no fees: [docs/EUDEMO.md](docs/EUDEMO.md).

## What is live and proven

| Part | Status (4 Dec 2026) |
| --- | --- |
| `/demo` on the v3 demo book [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0) (90 s cooling-off) | Live. Fresh runs up to 30/day. The invoice name in `/demo` is “PayOnce Labs”. |
| Payee book v3 [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0) (600 s cooling-off) and the demo book, both on module [`8641046e…`](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946) | **Live and verified.** CCDExplorer shows the module as Verified. CI checks on every push that source == deployed module: the archive matches `src/`, the module hash matches the ref, the node serves those bytes and both books run it (`verify-v3-module`), and a rebuild in Concordium's pinned image reproduces it (`verify-v3-build`). |
| Earlier registry versions: v2 [`<13150,0>`](https://ccdexplorer.io/testnet/instance/13150/0) and v2.1 `<13152,0>` | Pay-once registries that v3 extends with the payee book. v2 payment (payable 10, verifier 10/10): [`7c204f0b…`](https://ccdexplorer.io/testnet/transaction/7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197). Kept as on-chain evidence and used by the server-signed attacks on `/app/proof/break`. |
| `check_payee` (`GET /api/vop/check`, `/api/check-payee`) | Live, testnet full check; `network=mainnet` runs the read-only identity check on mainnet accounts. |
| Dashboard routes (`/api/payee/propose`, `/api/getpaid`, `/api/p/:account/pay-tx`, `/api/record/:account`) | Live on the demo book. Close match needs a wallet-signed approval (`approval=<id>`); `approved=1` alone is refused. Not possible cannot be acknowledged and is refused. |
| Census of the official registry (`GET /api/census`, [/app/proof/census](https://payonce-tau.vercel.app/app/proof/census)) | Refreshed every 6 h by GitHub. 3 Dec 2026: 5 of 5,697 mainnet agents and 11 of 1,710 testnet agents meet the preconditions of a payee check (valid badge, agentWallet set, business identity on the payee account). |
| x402 services run by other teams | Listed, probed (free), and payable by a capped reference buyer on Match only. |
| PayOnce sells `check_payee` over x402 | Live: `GET /api/x402/check-payee?payee=&name=` answers 402 (0.01 CCD, fee sponsored), then the verdict. A2A `message/send` at `/a2a`. CLI/MCP: `npx payonce-check-payee`, `npx payonce-mcp`. |
| Two-way gate on our x402 sale | Live: `GET /api/x402/agent-check-payee` verifies the **buyer** before it settles (registry agent, `agentWallet == payer`, valid badge, plus a signed spend mandate); a refused buyer gets 403 and is not charged. First gated sale: [`4ab2fc1f…`](https://ccdexplorer.io/testnet/transaction/4ab2fc1f393443ce7260654bbaba8431298f925fdc8f162603899f478492b36f). The open route runs the gate in `optional` mode. See [VERIFY.md](VERIFY.md) §5. |
| Mainnet page ([/mainnet](https://payonce-tau.vercel.app/mainnet), [/app/mainnet](https://payonce-tau.vercel.app/app/mainnet), `GET /api/mainnet`) | Live, read-only: official mainnet registry `<10082,0>`, latest mainnet block, mainnet census, two live mainnet payee checks (business identity and personal identity), a live mainnet check form, and the PayOnce mainnet agent **#5729**, Active (badge `Mf22qL3p1w4rvzDsegvv7`, Concordium badge check valid; sponsored registration [CCDScan `40dab066…`](https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9), card pin [CCDScan `ff00d057…`](https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5)). |
| Agent-to-agent payment from a separate wallet | Live on testnet: an agent-to-agent payment from a separate wallet (`4gedLU…`; public SDK and npm `payonce-check-payee` only) checked the PayOnce seller badge #1476 (`badge_valid: true`) and the payee devmo (MATCH, business), acknowledged the payee ([`f5387404…`](https://ccdexplorer.io/testnet/transaction/f53874045d281e467c104a8140b138005874334fd389c757550145bbbd841e9f)) and paid invoice 622975979822 with sponsored `pay_ccd` ([`34c23831…`](https://ccdexplorer.io/testnet/transaction/34c2383172a211a26b764ffb5053d483f9eae1af2bf0cf41c9dd3d17e25fb860)). Record: [docs/proof/a2a-outside-agent-payment-20261204.json](docs/proof/a2a-outside-agent-payment-20261204.json). |
| Receipts with every check listed | `GET /api/receipts/:id` returns `verifier.checks`, one row per check (id, label, status, detail). Demo payable 122 on the v3 demo book [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0) has its receipt: payment [`9017c75b…`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e), 10/10. `GET /api/config` lists every book (`books`: v2 `<13150,0>`, v3 `<13172,0>`, v3 demo `<13173,0>`). `GET /api/stats` `by_seller` covers seller 1, seller 2 and the listed open seller (agent 1553), and the rows sum to the headline. The judges fee table reads `GET /api/fees` live (CCD payment with anchor, EUDemo payment with anchor, EUDemo at or above the ask-me threshold). |
| Spend mandate for the buyer agent #1488 | Live: a text the buyer account signed (0.1 CCD per purchase, 1 CCD total, 14 days), anchored on chain by that account ([`20532cf4…`](https://ccdexplorer.io/testnet/transaction/20532cf4ef2ce8416f5c307510ac8893f9eadc1f9039a80d81653e98fa828a68)), enforced by the agent before it builds a payment (a 2 CCD buy is refused even with a person's approval) and re-checked by the seller. Verify: `node api/scripts/verify-mandate.mjs`. It is a signed, anchored mandate that the agent enforces before it signs. |
| Tests | One number, published by CI: the badge above reads [`status/tests-badge.json`](status/tests-badge.json), and [`status/tests.json`](status/tests.json) has the per-suite counts, the commit and the CI run. It is parsed from the runners' own summaries (`node --test`, vitest, `cargo concordium test`), skipped tests are shown as skipped. Every push to main updates it: a green run publishes its counts with a green badge, and a red run turns the badge red and names the failing jobs (the last green counts stay in `last_green`). |
| EUDemo rail | The payee guard runs in our API before the EUDemo transfer, over the on-chain reservation state (reserve/confirm). |
| 18+ check | Two routes. **Visitor wallet:** `POST /api/wallet/age-proof/request` (optional `idp`) then `/verify` take a presentation from the visitor's own Concordium credential, checked by the node, with the credential holder bound to the connected account, and anchored with V&A VRA + VAA. Recorded run for the payer account `4Mvd…`: VRA [`e6aef7b7…`](https://ccdexplorer.io/testnet/transaction/e6aef7b7ff3c7f0f44e746b0d0a291a0a33e71e27fa94a343e125bc72b34224e), VAA [`d09eba87…`](https://ccdexplorer.io/testnet/transaction/d09eba87bcd7ff8a1f1ad8ac7e1d40eb53fa4ab0c008b2c4b000d161e13145a2) ([record](docs/proof/visitor-18-plus-20261204.json)). **Hosted prover:** the scoped prover holding only the dob and nationality openings of that credential. |
| Human approval of a Close match | Server side live: the payer's wallet signs a message naming the payee, name, amount, verdict evidence hash, invoice hash and expiry (`POST /api/approvals/request`, `/api/approvals/:id/verify`). It is checked against the account keys on chain, hash-chained into the receipt ledger and anchored. |
| Red team: live attack catalogue (`GET /api/proof/attacks`, [scorecard file](docs/proof/)) | 40/40 attacks refused with the expected answer (also on [/app/proof/judges#break-it](https://payonce-tau.vercel.app/app/proof/judges#break-it)), 18 distinct on-chain refusal codes (-2 … -36): node dry runs of the exact attacker transactions plus re-read finalized refusals and API attacks. Re-run with `?fresh=1`. |
| False-green benchmark (`GET /api/proof/false-green`, [cases](docs/proof/false-green-seed-20261128.json)) | 0 false MATCH, 0 false payable in 1,011 impostor checks (1,060 cases) (lookalike names, homoglyphs, lookalike and alias addresses), seed 20261128, through the production checker with live chain facts. |
| Verdict receipts (`GET /api/vop/ledger`, `/head`, `/verify`) | Hash-chained; the head is anchored with registerData `PVOH1` at most every 6 h and after each signed approval. `/verify` recomputes the chain and reads every anchor back. A `PVOR1` chain_repair (ML-DSA-65 + SLH-DSA, registerData `PVOR1`) may attest one exact prev-link break; any unexplained break fails. Appends use compare-and-set on the store so two instances write one chain. |
| Fees (`GET /api/fees`, [docs/FEES.md](docs/FEES.md)) | About €0.095 per paid invoice (register + sponsored pay). The buyer pays only the amount; checks are free. Measured on testnet, same EUR peg as mainnet. |

The chain enforces the payee’s signature, the cooling-off, the version and pay-once. The name proof is checked by a keyless verifier that anyone can re-run. A business identity proven this way is live: devmo (Test IDP (Business), EG) is bound as its own payee on the live book [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0) by its own signature ([`1946b8c3…`](https://ccdexplorer.io/testnet/transaction/1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3)), and [`check_payee` for devmo](https://payonce-api-n98a.onrender.com/api/vop/check?seller=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo) answers MATCH, payable, `standin: false`.

## Use check_payee in your agent (one line each)

Read-only: these never sign and never pay. Concordium **testnet**; `--network mainnet` gives a read-only identity check (never a match).

```sh
npx payonce-check-payee <account> --name "Acme ApS"        # exit 0 match, 1 no match, 2 close match, 3 not possible
npx payonce-check-payee x402 <seller url> --name "Seller"  # read a seller's 402 for free, check its payTo
claude mcp add --transport http payonce https://payonce-api-n98a.onrender.com/mcp   # Claude Code, hosted MCP
claude mcp add payonce -- npx -y payonce-mcp                                        # Claude Code, local stdio bridge
```

Cursor (`.cursor/mcp.json`) or Claude Desktop (`claude_desktop_config.json`):

```json
{ "mcpServers": { "payonce": { "command": "npx", "args": ["-y", "payonce-mcp"] } } }
```

GitHub Action (fails the step unless the payee matches):

```yaml
- uses: mohamedwael201193/payonce-check-payee-action@v1   # standalone repo, tagged v1
  with: { url: https://seller.example/api/paid, name: "Seller Name" }
```

Agent-to-agent: `POST https://payonce-api-n98a.onrender.com/a2a` (JSON-RPC `message/send`, card at `/.well-known/agent.json`).
**Preview before you pay** (read-only, nothing signed or sent): `GET /api/vop/preview?payee=<account>&name=<invoice payee name>[&payer=<account>][&payable_id=<id>][&delivery_hash=<64 hex>]` returns the check_payee verdict plus what the v3 demo book `<13173,0>` would do, as node dry runs (InvokeInstance) of `register_payable`, `acknowledge_payee` and, with `payable_id`, `pay_ccd`. `decision` is `pay`, `pay_after_acknowledgment`, `person_decides`, `do_not_pay` or `retry` (the node did not answer). The same answer is the MCP tool `preview_payment`.

Pay-per-check over x402 on testnet: `GET /api/x402/check-payee?payee=<account>&name=<name>` answers 402 (0.01 CCD, fee sponsored), then the verdict after payment.
Packages: [payonce-check-payee](https://www.npmjs.com/package/payonce-check-payee) · [payonce-mcp](https://www.npmjs.com/package/payonce-mcp). Official MCP Registry: [io.github.mohamedwael201193/payonce-check-payee](https://registry.modelcontextprotocol.io/?q=io.github.mohamedwael201193%2Fpayonce-check-payee) (`payonce-mcp` 0.2.1).

## Verify it yourself

Needs Node 22+. Read-only, no keys. If the public testnet node answers HTTP 429 (rate limit), run it again.

A v2 payment, recorded 28 Nov, 10/10:

```sh
git clone https://github.com/mohamedwael201193/payonce && cd payonce
(cd backend && npm ci) && (cd api && npm ci)
cd api && node src/verify-payable-v2.mjs 10 7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197 --doc ../backend/test/invoices/invoice-010-v2-ccd.txt
# last line, recorded 28 Nov: ALL CHECKS PASS (10/10)
```

A live payee check on the business payee devmo (answers MATCH, payable, `standin: false`):

```sh
curl -s "https://payonce-api-n98a.onrender.com/api/vop/check?seller=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo"
```

**Business-owned agent #1714 (3 Dec 2026).** Registered on `<12802,0>` from the devmo account `3vfVqd…`, which holds a business identity from **Test IDP (Business)** (provider 2), headless with the SDK. Concordium's team confirmed on Discord (Andy | Concordium, 3 Dec 2026, 17:38 Cairo) that Test IDP (Business) is available on testnet; that is the testnet business-identity path PayOnce uses. To try it: in the Concordium wallet choose **Test IDP (Business)**, enter company details, create an account from that identity, then prove the name at `/claim`. Register tx [`ffe7d177…`](https://ccdexplorer.io/testnet/transaction/ffe7d1771206f288de9b3fa920b1875c26ae8a1befb154d3f92dbb777cede339); card pinned with setAgentURI [`616bb141…`](https://ccdexplorer.io/testnet/transaction/616bb1415545929c3206741c6ebb031e9e79a228c9a59ec5c5ce394d4b53be68). The card is served from GitHub, [docs/registry/payonce-devmo-business.v1.json](https://raw.githubusercontent.com/mohamedwael201193/payonce/main/docs/registry/payonce-devmo-business.v1.json), sha256 `5d7672e4…48c3af`; Concordium's badge check says `badge_valid: true`. PayOnce's `check_payee` reports this account as a business identity (`identity_kind: business`, a MATCH for "devmo").

Official badge check for the four PayOnce agents (expect `"badge_valid":true` four times):

```sh
for t in JyP9XawpXHMjTN5ocrA5a JyP9Y9nGU4KaM7DBDXRgm JyP9Xp5bhbLsQrw7yTyph JyP9UE8M6sTcxSaorAr8W; do
  curl -s "https://agent-registry-mcp.concordium.com/v1/check-badge/$t?network=testnet" | grep -o '"badge_valid":[a-z]*'
done
```

## On CCDExplorer

| What | Link |
| --- | --- |
| Fresh `/demo` Match payment (demo book, 28 Nov) | [`9017c75b…c2b08e`](https://ccdexplorer.io/testnet/transaction/9017c75b83b15c4bd19572af2ae86bf3f8ad8cf426f1de3c318d4b076cc2b08e) |
| Impostor forced, chain refused -29 PayeeNotMature | [`6bfe195c…654ced`](https://ccdexplorer.io/testnet/transaction/6bfe195c14a8d82295b4a127fb3ab634a27761ce92f7f12aee063b9ff0654ced) |
| Second payment refused -5 WrongStatus | [`d91e7611…ccb021`](https://ccdexplorer.io/testnet/transaction/d91e7611d894d88092d600e97c83e3c9c08cc9d94a8ca0e423348b92f9ccb021) |
| A v2 CCD payment (payable 10, verifier 10/10) | [`7c204f0b…d73197`](https://ccdexplorer.io/testnet/transaction/7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197) |
| Demo book v3 / payee book v3 / v2 | [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0) · [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0) · [`<13150,0>`](https://ccdexplorer.io/testnet/instance/13150/0) |
| Official CIS-8004 Agent Registry | [`<12802,0>`](https://ccdexplorer.io/testnet/instance/12802/0) |

## Where things are

`contracts/` Rust contracts (v2, v2.1, v3) · `api/` HTTP API, verifier, MCP · `agent/` the agent and its safety guard · `prover/` scoped age prover ·
`frontend/` site and app · `packages/` npm packages (check-payee, payonce-mcp, payonce-pq-verify) · `qa/` end-to-end runs · [`docs/`](docs): [DETAILS](docs/DETAILS.md), [VERIFIABLE_BUILD](docs/VERIFIABLE_BUILD.md).
License: Apache-2.0.
