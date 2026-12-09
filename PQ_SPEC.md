# PayOnce PQ Bridge: specification (v1, Concordium testnet)

The **PayOnce PQ Bridge** is an application-level post-quantum (PQC) attestation layer for Concordium. It runs until Concordium's native **PQC Attestation Layer** ships (roadmap: January 2027; scheme, API and testnet not public yet).

## What it is, and what it is not

| | |
|---|---|
| **It does** | Sign PayOnce evidence with NIST post-quantum signatures: ML-DSA-65 (FIPS 204, lattice) and SLH-DSA-SHA2-128f (FIPS 205, hash-based). It anchors the hashes of that evidence on Concordium (registerData), pins the block hashes of the payments it attests, and gives agents a rule they can enforce: *refuse to pay a payee without a valid PQ attestation*. |
| **It does not** | Replace Ed25519 account or transaction signatures, BLS finality or Concordium consensus. **Scope:** PayOnce post-quantum signs its own records (payment records, ledger heads, repairs). Payments and payee bindings are signed by Concordium accounts with Ed25519, and Concordium's native PQC Attestation Layer is planned for January 2027. The identity ZK proofs are discrete-log based. What the Bridge makes hard is rewriting or back-dating the records PayOnce already attested, and impersonating a payee that bound a PQ key. |

Threat it addresses: **harvest-now, forge-later**. Someone records today's chain and, after Q-day, forges a "the agent actually paid X" or "this payee was always Y" story. The Bridge's PQ-signed, block-pinned, on-chain-anchored records contradict such a forgery.

## Keys

PayOnce's PQ public keys are pinned on chain (registerData `PVOK1`: the sha256 of the ML-DSA-65 and SLH-DSA-SHA2-128f public keys). Public keys: `GET /api/pq/key`.

### Naming: which scheme signs what

| Name | What it covers | Signature scheme |
|---|---|---|
| PVOPQ2 | Each PayOnce payment record (payment + payee-binding block hashes, verdict, proof anchor) | ML-DSA-65 (FIPS 204) + SLH-DSA-SHA2-128f (FIPS 205) |
| PVOPQ1 / PVOH1 | Verdict-ledger head, anchored on chain | ML-DSA-65 |
| PVOR1 | Ledger chain repair | ML-DSA-65 + SLH-DSA-SHA2-128f |
| PVOK1 | On-chain pin of the two public keys | sha256 of each key |
| CPQR-1.1 | A separate testnet reference contract `<13231,0>` that releases test CCD on a hash-based one-time signature | WOTS+ (SHA-256) verified inside the contract |

Payment records never use CPQR-1.1; it is a separate testnet protocol artefact.

| | sha256(public key) |
|---|---|
| ML-DSA-65 | `f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985` |
| SLH-DSA-SHA2-128f | `3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759` |

**PVOK1 (key anchor):** registerData = `"PVOK1" ‖ sha256(ML-DSA pk) ‖ sha256(SLH-DSA pk)` (69 bytes), sent once. Testnet tx `498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984` (finalized, block `a41f0bf5…`).

## Message formats

All strings are UTF-8. `canonicalJson` means object keys sorted recursively, with no whitespace.

| Id | Signed / anchored bytes | Signers | Where |
|---|---|---|---|
| **PVOPQ1** ledger head | `PVOPQ1|<seq>|<head sha256>|<PVOH1 anchor tx or ->` | ML-DSA-65 + SLH-DSA (PayOnce) | `GET /api/vop/ledger/head` → `pq`, `pq_slh` |
| **PVOPQ2** payment record | `PVOPQ2|<sha256(canonicalJson(record))>|<ledger seq>|<payment block hash>|<payee-binding block hash or ->` | ML-DSA-65 + SLH-DSA (PayOnce) | `GET /api/pq/receipt/:tx` |
| **PVOK1** key anchor | see above | PayOnce project account (Ed25519 tx) | registerData |
| **PVOPB1** payee PQ-key binding | statement (below); anchor = `"PVOPB1" ‖ sha256(statement)` (38 bytes) | the payee's **ML-DSA-65 key AND Concordium wallet** (signMessage) | `POST /api/pq/bind/*`, `GET /api/pq/payee/:account` |
| **PVOPC1** challenge | `PVOPC1|testnet|<account>|<pk sha256>|<nonce>|<expires ISO>` | the payee's bound ML-DSA-65 key | `POST /api/pq/challenge`, `.../answer` |
| **PVOR1** ledger chain_repair | message `PVOR1|<break_seq>|<left_seq>|<left_hash>|<right_seq>|<right_hash>|<right_prev>`; anchor = `"PVOR1"` (5 bytes) + break_seq (u64be) + left_hash (32) + right_hash (32) = 77 bytes | ML-DSA-65 + SLH-DSA (PayOnce pinned keys) | a later hash-chained ledger entry `kind: chain_repair`; `GET /api/vop/ledger/verify` (`repairs`); `npx payonce-pq-verify ledger`. Accepted only when both signatures and the finalized anchor bytes match the attested hashes. Any other prev-link break fails. Earlier entries and PVOH1 anchors are not rewritten. Live: ledger seq 8120 attests seq 7714; registerData [`faad4acc…`](https://ccdexplorer.io/testnet/transaction/faad4acc0d15066e93baa9ffcc6b562b7d55f5cd3ad83c35bbf075d0eefd88f6) is finalized. |

A PVOPQ2 record contains:
- the pay_ccd tx and its block hash;
- the payee's own `accept_payee` tx and its block hash;
- the verdict the agent acted on, with its `proof_anchor`;
- the registry `agentOf` cross-call;
- the PQ key hashes;
- a "what rests on what" quantum table.

Its hash is also chained into the verdict ledger (entry `kind: pq_attest`), and the ledger head is anchored on chain (PVOH1).

### PVOPB1 statement

```
PayOnce post-quantum payee key (PVOPB1)
network: testnet
account: <Concordium account>
ml-dsa-65 key sha256: <hex>
nonce: <128-bit hex>
issued: <ISO time>
```

Protocol:
1. `POST /api/pq/bind/request {account, pq_public_key_b64}` returns `{request_id, statement}`. The request expires after 15 minutes.
2. The payee signs the statement twice: ML-DSA-65 (`pq_signature_b64`), and the Concordium wallet `signMessage(account, statement)` (`wallet_signature`, `{credIndex:{keyIndex:hex}}`).
3. `POST /api/pq/bind/:id/verify`. The server:
   - verifies the ML-DSA signature;
   - verifies the wallet signature against the account's keys read from a Concordium node;
   - stores the binding (versioned; a new binding replaces the old one and records it);
   - appends `kind: pq_bind` to the verdict ledger;
   - sends the PVOPB1 registerData anchor once. The anchor is claimed before it is sent, and an op with unknown status is never resent.
4. Every Verification-of-Payee answer (`/api/vop/check`, `/api/check-payee`, `/api/p/:account/check`, MCP `check_payee`) now carries `pq_bound` and `pq {key_sha256, anchor_tx, version}`.

**Agent enforcement.** Pass `require_pq=1` (MCP: `require_pq: true`). A payee without a binding is then `payable: false` with a reason. For a live proof of key possession:
- `POST /api/pq/challenge {account}`;
- the payee answers by signing with its PQ key (`POST /api/pq/challenge/:id/answer`);
- the agent checks the answer itself with `verifyChallenge`, or uses `requirePqAttestation({account, answerChallenge})` from the package.

**Live testnet example (devmo):**

| | |
|---|---|
| Account | `3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue` |
| Bound key sha256 | `d3d2d6c469e59ca89519660568b97b8c950bdf2ce84c7f59f22663877e1613bf` |
| Anchor tx | `ead9f5826cf0ab8b424f2ac2ae52e6b30db521a0d5fb0f608c40eb146d2b9f19` (registerData `PVOPB1 6de5c368…`, finalized) |
| Ledger | seq 6980 |

The wallet signature was a real `signMessage` from devmo's key, verified against the chain. A PVOPC1 challenge was answered and verified.

## Optional: cross-chain payee address binding (PVOXB1)

For agents that pay the same business on another chain (a stablecoin on an EVM chain, USDC on Solana). A Concordium payee binds **one** foreign address per chain by signing one statement with **both** keys:

```
PayOnce cross-chain payee address (PVOXB1)
network: testnet
account: <Concordium account>
chain: evm | solana
address: <EIP-55 checksum address | base58 ed25519 public key>
nonce: <16 random bytes, hex>
issued: <ISO time>
```

1. `POST /api/xchain/bind/request {account, chain, address}` returns the statement (valid 15 minutes).
2. The payee signs it with the foreign key (EVM: EIP-191 `personal_sign`, 65-byte r‖s‖v; Solana: ed25519 over the UTF-8 statement, 64 bytes) and with the Concordium wallet (`signMessage`).
3. `POST /api/xchain/bind/:id/verify {foreign_signature, wallet_signature}`. The server verifies both, appends `kind: xchain_bind` to the verdict ledger, and sends the anchor once (`registerData "PVOXB1" ‖ sha256(statement)`, 38 bytes; claimed before sending, an op with unknown status is never resent).
4. Every check answer carries `cross_chain {evm: {address, anchor_tx}, solana: …}`. `GET /api/xchain/payee/:account` lists them; `GET /api/xchain/verify/:account/:chain` re-checks them.

What it proves: the holder of the foreign address and the holder of the verified Concordium account agreed, and the statement existed at the anchor block. What it does not: it is not a bridge, it moves no funds, and the foreign key's signature (secp256k1, ed25519) is not post-quantum. Anyone can re-check the foreign signature and the anchor without us: `node api/scripts/verify-xchain.mjs <account> <evm|solana>`.

Live: devmo ↔ EVM `0xB9f0A9D2323968Fe68524Be917888833CfCEc0c8` (anchor `c92fb9522e67a5bae8f96f87db4234a1482ae02d4a9e505d5e457a045a65810d`), devmo ↔ Solana `EZyga25aUpgz6aVHCqyUXjeCJzQmbqcsm6dG4EsFeaai` (anchor `52a95f05c795b966bb67f216f697ca1d2d2fe0d537d70b04c1321b770bab81e7`). Both are fresh test keys with no funds.

## History Witness (PVOHR1) and owner-bound keys (PVOK2)

**Leaves.** Leaf `i` is the RFC 6962 leaf hash `SHA-256(0x00 ‖ entry_hash)` of ledger entry `seq = i + 1`, where `entry_hash = sha256("PVOPL1|seq|prev|canonicalJson(entry)")`. Nodes are `SHA-256(0x01 ‖ left ‖ right)`. The tree covers the contiguous ledger prefix `1..tree_size`.

**Root statement** (UTF-8, signed by both keys):

```
PVOHR1|testnet|<n>|<tree_size>|<merkle_root>|<prev_root_sha256>|<block_height>|<block_hash>|<issued_at ISO>
```

`prev_root_sha256` is the SHA-256 of root `n-1`'s statement (64 zeros for root 1). `block_height`/`block_hash` are the last finalized Concordium block at issue time, read from a node and confirmed by the CCDScan indexer (`checkpoint.confirmed_by`). Signatures: ML-DSA-65 (FIPS 204) and SLH-DSA-SHA2-192s (FIPS 205), both NIST category 3. Per-payment records (PVOPQ2) keep ML-DSA-65 + SLH-DSA-SHA2-128f.

**Anchor.** `registerData` of 82 bytes: `"PVOHR1" ‖ u32be n ‖ u64be tree_size ‖ merkle_root ‖ sha256(statement)`. Hashes only. The anchor is claimed in the store before it is sent; an anchor whose send status is unknown is never resent.

**Cadence.** Hourly, plus one after a new payment record (60 s debounce, capped per day). Reading never issues a root or a record.

**Proofs.** `GET /api/history/inclusion/:recordId[?root=n]` returns the ledger row, the leaf and the RFC 6962 audit path; `GET /api/history/consistency?from=a&to=b` returns the RFC 6962 consistency proof (verify with RFC 9162 §2.1.3.2 and §2.1.4.2). Every root is also exported to `status/history/roots/` in this repo.

**PVOK2.** For each registry agent, the statement

```
PVOK2|testnet|registry:<12802,0>|agent:<id>|owner:<account>|ML-DSA-65:<fp>|SLH-DSA-SHA2-128f:<fp>|SLH-DSA-SHA2-192s:<fp>
```

is signed by ML-DSA-65 and SLH-DSA-SHA2-192s (possession), and the agent's registry owner account sends `registerData "PVOK2" ‖ sha256(statement)`: agent #1488 `08c43dc37827478333b37039ab506224aadee912d586bb6b7cffa3048ea2b2ca`, agent #1714 `048177060a4c9f71dc36b25e4513b6290de5fd71b921225b4f84e734a4fd1658`. Published in `agent-keys/v1` at `/.well-known/agent-keys.json` and in the A2A agent cards (`pq_keys`). Fingerprints are pinned in the verifier package, this repo and the README, so a check does not depend only on the chain it witnesses.

**Agent rule.** `check_pq_readiness` (MCP, `network` required) and `GET /api/pq/readiness` check (1) a bound PQ key (PVOPB1 or PVOK2), (2) the payee's latest PVOPQ2 record verifies, (3) that record is inside a signed root. The optional mandate rule `require_pq_record` refuses to pay unless all three pass. It is buyer-agent (signer) policy, not a contract rule.

**Position.** A second, application-level witness to the blocks our agents relied on, complementary to Concordium's planned PQC Attestation Layer (January 2027). Nothing quantum-related is live on Concordium today; accounts still sign with Ed25519.

## Verify it yourself

```bash
npx payonce-pq-verify receipt --tx 816f9d0cfdd4428cbfd201a8daf09f96233513b7f833137f505e71d80a69074f   # 11/11
npx payonce-pq-verify receipt --tx 816f9d0c… --q-day     # only SHA-256 + ML-DSA + SLH-DSA rows; all pass
npx payonce-pq-verify receipt --tx 816f9d0c… --tamper    # must FAIL
npx payonce-pq-verify binding 3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue   # 6/6
npx payonce-pq-verify head                                # 5/5
npx payonce-pq-verify ledger                              # chain + any PVOR1 repair
node api/scripts/verify-pq.mjs && node api/scripts/verify-pq-receipt.mjs --q-day   # from this repo
```

MCP:
- the stdio server `payonce-pq-mcp` provides `verify_pq_receipt`, `verify_pq_binding` and `verify_pq_ledger_head`, all local;
- the hosted `/mcp` provides `verify_pq_receipt` and `verify_pq_binding`, verified server-side for convenience.

## Transport: hybrid post-quantum TLS

Both public hosts already negotiate the hybrid key exchange **X25519MLKEM768** at the edge:
- `payonce-api-n98a.onrender.com`, served through Cloudflare;
- `payonce-tau.vercel.app`.

To prove it with OpenSSL 3.5 or later:

```bash
openssl s_client -connect payonce-api-n98a.onrender.com:443 -groups X25519MLKEM768 </dev/null 2>&1 | grep -i 'group'
# Negotiated TLS1.3 group: X25519MLKEM768
```

In Chrome, open DevTools → Security → Connection, which shows "X25519MLKEM768".

Transport: this covers browser/agent → edge. The hop from Cloudflare to the Render origin is not shown to be PQ. TLS protects data in transit only; it does not change what is signed on chain.

## Migration path to Concordium's native PQC Attestation Layer

Concordium calls quantum readiness a "collective responsibility" and targets its PQC Attestation Layer for January 2027. Its roadmap says validators will periodically sign post-quantum attestations of blocks ("dropping anchors… if you change the history it doesn't match what we've recorded", CTO AMA, 26 Nov 2026).

1. **Today (Bridge):** PayOnce pins block hashes inside PQ-signed records and anchors their hashes with registerData. Trust in PayOnce's PQ keys is limited by the on-chain PVOK1 anchor and by the open verifier.
2. **When the native layer ships:** for every pinned block, the verifier will also check that a validator PQ attestation covers it. A `native_attestation` row will be added next to the "Chain today" rows. Records, formats and keys stay the same; past records gain a second, independent PQ witness.
3. **When Concordium supports PQ account keys:** payees can prove the PVOPB1 binding with a native PQ account signature in place of the Ed25519 wallet signature (a v2 statement). Payments themselves become PQ only then. The Bridge never claims that earlier.

## Limits

- Vault: testnet reference contract. History roots: anchored on testnet and on mainnet (agent #5729, `pq-verify history --network mainnet`).
- PayOnce is one signer. A new false record signed later would not match the anchored ledger history or the pinned block hashes.
- The binding check reads account keys from a public node at bind time.
- The 128f SLH-DSA variant was chosen for signing speed; its signatures are 17 KB.
