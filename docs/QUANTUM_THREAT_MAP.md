# Quantum threat map: Concordium's three threats and PayOnce

Concordium's article "Can a Quantum Computer Break a Blockchain?" (7 December 2026, <https://www.concordium.com/article/can-quantum-computers-break-blockchain>) splits the question into three threats and asks three questions of any chain. This page maps each one to what PayOnce does today, what Concordium plans, and where each layer ends. As of 9 Dec 2026, 09:05 Cairo.

Reading guide: the article states that nothing quantum-related is live on Concordium today and that the PQC Attestation Layer is placed in January 2027. PayOnce describes its own records as **post-quantum signed**. Concordium accounts sign with Ed25519; PayOnce does not change that.

## 1. The three threats

| Threat (Concordium's wording) | Concordium's plan | PayOnce today | Where each layer ends |
| --- | --- | --- | --- |
| **1. Forged signatures.** A large quantum computer could derive private keys from public keys and sign as the owner | Moving accounts to post-quantum signatures (FIPS 204, FIPS 205); no date on the roadmap | Payment evidence is post-quantum signed: each record carries an **ML-DSA-65** (FIPS 204) and an **SLH-DSA-SHA2-128f** (FIPS 205) signature (PVOPQ2, `GET /api/pq/receipt/:tx`). A payee can bind an ML-DSA-65 key to its account (PVOPB1) and answer signed challenges (PVOPC1). A release condition on testnet `<13231,0>` (CPQR-1.1) requires a hash-based WOTS+ signature that the contract verifies on chain | Account and transaction signatures stay Ed25519 and stay with Concordium's account layer. PayOnce adds signed evidence next to them |
| **2. A rewritten history.** Forged validator signatures could assemble a different, apparently finalised chain | PQC Attestation Layer, January 2027: validators sign a post-quantum attestation of the chain at regular intervals, "dropping anchors" so a rewritten history does not match | PayOnce's own evidence has its anchors today: a SHA-256 hash-chained verdict ledger (PVOPL1), its head anchored on Concordium every 6 hours (PVOH1, last anchor `3911e8d6…`), the head signed with ML-DSA-65 and SLH-DSA (PVOPQ1), and each payment record pinning the payment and binding block hashes. `GET /api/vop/ledger/verify` re-checks the chain against the anchors on chain | PayOnce attests PayOnce records; the chain's history is attested by Concordium's layer. PayOnce is not an attestation layer for the chain. When Concordium publishes its attestations, PayOnce records gain them as a second witness |
| **3. Harvest now, decrypt later.** Encrypted data on a public ledger can be copied today and read later | Concordium names its on-chain voting encryption and commitments as open items without a date | PayOnce writes **no ciphertext** on chain. Its `registerData` payloads are SHA-256 digests and public statements (PVOH1, PVOK1, PVOPB1, PVOR1), and its agent cards are public. Person names stay off chain. Transport to the API and the frontend negotiates the hybrid key exchange X25519MLKEM768 at the edge (checked with OpenSSL 3.5.9 on 9 Dec 2026) | Concordium's identity commitments and voting encryption belong to Concordium's identity layer |

## 2. The three questions, answered for PayOnce

1. **Which signature scheme protects accounts, and what is the plan to move them?** Accounts sign with Ed25519 today. PayOnce's evidence is signed with two NIST post-quantum families (lattice and hash-based), so a record stays checkable independently of the account scheme.
2. **What protects the history that is already final?** For the chain: Concordium's planned attestation layer. For PayOnce's evidence: the hash chain, the on-chain anchors, the pinned block hashes and the two post-quantum signatures, all re-checkable with the open verifier (`npx payonce-pq-verify`).
3. **What encrypted data sits on chain today, and how long must it stay secret?** From PayOnce, none. Every on-chain payload is a hash or a public statement.

## 3. Key pinning

A verifier should not take the public keys from the same place as the records. PayOnce publishes the SHA-256 of both public keys (`GET /api/pq/key`: ML-DSA-65 `f20389a3…`, SLH-DSA `3b947c31…`), anchors them once on Concordium (PVOK1, tx `498da77f…`), and the verifiers accept pins (`--pin`, `--pin-ml`, `--pin-slh`, see [VERIFY.md](../VERIFY.md)), so a record is checked against a key fingerprint obtained out of band.

## 4. Vocabulary used on purpose

Anchors, attestations, witnesses and pins mirror Concordium's own words. A PayOnce **record** is signed evidence about a payment; a Concordium **attestation** is a validator statement about the chain. The two are different objects that can be checked together.

## 5. Glossary of PayOnce message types

| Id | What it is | Signed by |
| --- | --- | --- |
| PVOH1 | registerData anchor of the verdict-ledger head | PayOnce account (Ed25519 transaction) |
| PVOPQ1 | Ledger head statement | ML-DSA-65 and SLH-DSA-SHA2-128f |
| PVOPQ2 | Payment record pinned to the payment and binding blocks | ML-DSA-65 and SLH-DSA-SHA2-128f |
| PVOK1 | Anchor of the two public-key fingerprints | PayOnce account (Ed25519 transaction) |
| PVOPB1 / PVOPC1 | Payee PQ-key binding and challenge | the payee's ML-DSA-65 key and wallet |
| PVOR1 | Dual-signed ledger repair entry | ML-DSA-65 and SLH-DSA-SHA2-128f |
| CPQR-1.1 | Release condition checked on chain by a contract | WOTS+ (w=16, n=32, SHA-256) under a Merkle tree, testnet reference contract |

Full formats: [PQ_SPEC.md](../PQ_SPEC.md), [CPQR-1.md](CPQR-1.md).
