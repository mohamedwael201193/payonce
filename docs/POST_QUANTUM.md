# Post-quantum signed records

Every decision leaves a post-quantum signed record, in step with Concordium's PQC roadmap. Back to the [README](../README.md).


> On 7 December 2026 Concordium published *"Can a Quantum Computer Break a Blockchain?"* ([article](https://www.concordium.com/article/can-quantum-computers-break-blockchain)). It names three threats (forged signatures, a rewritten history, harvest now and decrypt later), calls quantum readiness a collective responsibility, and places its native **PQC Attestation Layer in January 2027**: validators will sign post-quantum attestations of the chain, "dropping anchors".
>
> **PayOnce already drops anchors for the evidence agents act on.** Every payment record and every history root is **post-quantum signed** with two NIST families, anchored on Concordium, pinned to the blocks it relied on, and checkable by anyone with one command. It is an application-level layer that complements Concordium's planned attestation layer and is built to take Concordium's validator attestations as a second witness when they ship.

## The PQ stack at a glance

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

## PQ History Witness (PVOHR1)

Every hour, and after each payment, PayOnce puts its whole hash-chained ledger (check answers, approvals, every post-quantum signed payment record) into an **RFC 6962 Merkle tree** (leaf prefix `0x00`, node prefix `0x01`). The root statement embeds the **last finalized Concordium block, read from a node and confirmed by a second public source (CCDScan)**, plus the SHA-256 of the previous root, so roots form a chain. Both post-quantum keys sign it, and an 82-byte `registerData` anchors it on Concordium (`PVOHR1 ‖ n ‖ tree_size ‖ merkle_root ‖ sha256(statement)`, hashes only). Signed roots are also exported into this repo ([`status/history/`](../status/history)), so the evidence survives outside any single system.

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

## Agents can require it

| Mechanism | What it does |
| --- | --- |
| [`/.well-known/agent-keys.json`](https://payonce-tau.vercel.app/.well-known/agent-keys.json) | `agent-keys/v1`: PayOnce's PQ public keys, what each signs, and the PVOK2 anchors; also embedded as `pq_keys` in the A2A agent cards |
| MCP **`check_pq_readiness`** | One call before paying: has the payee bound a PQ key (PVOPB1), does its latest record verify, is that record inside a signed root ([`/api/pq/readiness?agent_id=1714`](https://payonce-api-n98a.onrender.com/api/pq/readiness?agent_id=1714&network=testnet) answers `ready: true`) |
| `require_pq=1` on any check | No PQ binding means not payable (`check_payee {require_pq: true}` over MCP) · [example](https://payonce-api-n98a.onrender.com/api/check-payee?payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&legal_name=devmo&require_pq=1) |
| Mandate rule **`require_pq_record`** | Optional rule in the buyer's signed spend mandate: the agent refuses a purchase without a valid PQ record, signs nothing, and logs `refused_by_mandate_rule` ([`/api/x402/purchases`](https://payonce-api-n98a.onrender.com/api/x402/purchases)) |
| MCP `verify_pq_receipt`, `verify_pq_binding` | Verify a record or a payee binding from inside any agent |

## Pinned key fingerprints

A verifier should not take keys from the same place as the records. These fingerprints are pinned in the verifier package, in this README and on chain (PVOK1), so a check never depends only on the system it checks.

| Key | SHA-256 of the public key | Signs |
| --- | --- | --- |
| ML-DSA-65 (FIPS 204) | `f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985` | PVOPQ2, PVOPQ1, PVOHR1 |
| SLH-DSA-SHA2-128f (FIPS 205) | `3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759` | PVOPQ2, PVOPQ1 |
| SLH-DSA-SHA2-192s (FIPS 205, category 3) | `89065c0fcb6464e3e5a29a95f0401aed7410b6a62b969a8dcde9adc8c4dfb128` | PVOHR1 history roots |

## Verify it without trusting us

[`payonce-pq-verify`](../packages/payonce-pq-verify) is an open CLI, library and stdio MCP server ([npm](https://www.npmjs.com/package/payonce-pq-verify)). Output below is a real run on 9 Dec 2026, 19:50 UTC (21:50 Cairo):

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

## Concordium's three threats, mapped

| Threat | Concordium's plan | PayOnce today |
| --- | --- | --- |
| **Forged signatures** | Accounts move to FIPS 204 / FIPS 205 signatures | Payment evidence is post-quantum signed (PVOPQ2); payees bind their own ML-DSA-65 key (PVOPB1) and answer challenges (PVOPC1); CPQR-1.1 releases contract-held CCD only for a hash-based signature verified on chain |
| **A rewritten history** | PQC Attestation Layer, January 2027: validator attestations as anchors | PQ History Witness: dual-signed RFC 6962 roots embedding finalized blocks confirmed by two sources, chained, anchored, exported to the repo; inclusion and consistency proofs for any record |
| **Harvest now, decrypt later** | Open items for on-chain encryption | PayOnce writes **no ciphertext** on chain: every `registerData` is a SHA-256 digest or a public statement; transport negotiates X25519MLKEM768 |

Full map, Concordium's three questions answered and the message glossary: [docs/QUANTUM_THREAT_MAP.md](QUANTUM_THREAT_MAP.md) · specification: [PQ_SPEC.md](../PQ_SPEC.md) · threat model: [THREAT_MODEL.md](../THREAT_MODEL.md).

## Co-signer approval (PVOCS1)

A dedicated Ed25519 co-sign key, separate from the payer key and the fee-sponsor key, signs an approval over every `pay_ccd` payment intent (payer, payee, payable, amount, book, parameter hash) before the sponsored transaction is prepared. The approval is stored and public.

Before it signs, the co-signer reads the payer agent on the CIS-8004 registry `<12802,0>` at the last finalized block (Active, badge valid, card hash equal to the on-chain hash, agentWallet is the paying account), the seller agent on the payable and the payee verdict (Match); any failed read and the co-signer refuses, nothing is signed. The reads (registry, token id, block hash, card hash, each check) are inside the signed approval, and the approval hash is a PQ ledger entry covered by the RFC 6962 history roots: `npx payonce-pq-verify cosign <payable_id|tx>`.

Live on testnet: buyer agent 1488 paid invoice 10765 (0.03 CCD) with registry-checked approval `981eaef3…` ([pay_ccd `a1900d71…`](https://ccdexplorer.io/testnet/transaction/a1900d7197936860bfb79736393193925256f665d2ced22578e550f4e6a3525e), ledger seq 29339, history root 15; `cosign` 27/27); on the same invoice the revoked agent 44 was refused (`agent_revoked`), nothing signed or paid. Record: [docs/proof/cosign-registry-testnet-run.json](proof/cosign-registry-testnet-run.json).

| Endpoint | What it returns |
|---|---|
| [`/api/cosign/key`](https://payonce-api-n98a.onrender.com/api/cosign/key) | The co-signer public key and its id |
| `/api/cosign/approval/:id` | One approval with its verification |
| `/api/cosign/payable/:seller/:id` | The approval issued for that payable |
| `/api/cosign/for/:payable_id\|:tx` | The approval for a payable or a pay_ccd transaction, with its ledger row |
| `/api/cosign/refusals` | Refused intents and what the co-signer read; nothing signed |
| `POST /api/cosign/verify` | Verify any approval document against the published key |

Offline check: the message is `"PVOCS1\n" + canonicalJson(intent)` and the signature is Ed25519 over its UTF-8 bytes, verified with `public_key_hex` from `/api/cosign/key`. Receipts carry a `co_signature` pointer when an approval exists for the payable.

## CPQR-1.1: Concordium PQ Release

A release condition, authored by PayOnce: a CPQR release executes only for a **WOTS+ (w=16, SHA-256) one-time signature** from the owner's registered post-quantum key (Merkle tree of one-time keys), **verified on chain by the contract**, to a payee with a recorded VoP Match. In v1.1 a valid signature always consumes its one-time key, the last key is reserved for rotation, every digest includes the network id, a committed next key allows time-locked recovery, roots are never reused, and every refused attempt is recorded on chain. The same module carries the non-custodial **PQ Agent Mandate**. No payment path routes through a contract balance: `pay_ccd` forwards the exact amount to the payee in the same call and the contract asserts its own balance is zero afterwards; CPQR-1.1 is the reference for a post-quantum release condition, with its production path on Protocol-Level Locks.

| | |
| --- | --- |
| Reference contract (testnet) | CPQR-1.1 [`<13231,0>`](https://ccdexplorer.io/testnet/instance/13231/0) ([CCDScan](https://testnet.ccdscan.io/?dcount=1&dentity=contract&daddress=13231)) (`cpqr_v1_1`), verifiable module `564af2bd…148e640d`; v1 history [`<13228,0>`](https://ccdexplorer.io/testnet/instance/13228/0) |
| A post-quantum release | [`0b59b6f0…`](https://ccdexplorer.io/testnet/transaction/0b59b6f08ad5df7af621e76ae02b7a24c0a2f58bb62b4246fd9f841fedc045cb): 1 CCD to devmo, one-time key 1, 7,660 NRG |
| Attacks refused on chain | v1.1: exact replay, re-aimed signature, forged signature, reserved last key · v1: [7 refused transactions](proof/PQ_GATED_RELEASE.md#attack-suite-all-refused-on-chain) |
| Key lifecycle on chain | rotation, emergency recovery started, cancelled, restarted and finished after its time lock: [run journal](proof/cpqr-v1-1-testnet-run.json) |
| Public challenge | [Break the Vault](challenge/BREAK_THE_VAULT.md), live at [/app/proof/vault](https://payonce-tau.vercel.app/app/proof/vault): change a signature byte, swap the payee or re-aim a lock and ask `POST /api/cpqr/verify` |
| Tooling | `npx payonce-pq-verify cpqr keygen\|register\|sign\|verify\|status` · `import { verifyReleaseV11 } from 'payonce-pq-verify/cpqr-mandate'` · MCP `concordium_pq_get_mandate`, `concordium_pq_check_payment`, `concordium_pq_verify_release` |
| Spec and path | [docs/CPQR-1.md](CPQR-1.md), including the production path on Concordium Protocol-Level Locks ([§10](CPQR-1.md#10-production-path-protocol-level-locks)) · [/protocol](https://payonce-tau.vercel.app/protocol) |
