# payonce-pq-verify

The verifier for the **PayOnce PQ Bridge**, an application-level post-quantum attestation layer for Concordium. It runs until Concordium's own PQC Attestation Layer ships (roadmap: January 2027).

All cryptography runs on your machine, so you don't have to trust PayOnce's server. The network is used only to fetch PayOnce's public data and to read Concordium testnet through the public wallet-proxy.

**What it does NOT do.** It does not replace Concordium's Ed25519 transaction signatures or consensus; accounts still sign payments with Ed25519. What the Bridge adds:
- PQ-signed records, anchored on chain, for payee bindings, payments and the verdict-ledger head.
- Agent-side enforcement: an agent can refuse to pay a payee that has no valid PQ attestation.


## 0.6.5

- `history --network mainnet` also verifies the mainnet payment that an anchored root contains: its PVOPQ2 record (network `mainnet`) with both post-quantum signatures, a re-check against the mainnet chain, and its RFC 6962 inclusion in the anchored root.

## 0.6.4

- `all` and `cosign` check the newest co-signer approval that a signed history root already covers, so a run never races the next root; an approval newer than the latest root reports that the next root covers it.
- `history --latest` always prints the same number of checks (the newest record is reported whether it is inside the root or pending).

## 0.6.3

- `payonce-pq-verify cosign [payable_id|seller:payable_id|pay_ccd tx]`: verifies a PVOCS1 co-signer approval. It checks the Ed25519 co-signature against the pinned co-signer key, the CIS-8004 registry reads recorded inside the signed approval (payer agent Active at a finalized block, badge valid, card hash equal to the on-chain hash, agentWallet is the paying account; seller agent Active with a valid badge; payee verdict Match), the approval's PQ ledger entry (`cosign_approval`) and its RFC 6962 inclusion in a signed, anchored history root. `all` adds it for the newest approval. The root checked is the first signed root whose tree covers the approval's ledger seq. Live example: `npx payonce-pq-verify cosign a1900d7197936860bfb79736393193925256f665d2ced22578e550f4e6a3525e` (27/27). Library: `import { checkCosign } from 'payonce-pq-verify/cosign'`.

## 0.6.2

- `payonce-pq-verify history --network mainnet [--tx <anchor tx>]`: verifies the PayOnce history root anchored on Concordium mainnet. It reads the anchor transaction from the public mainnet wallet-proxy (finalized, `CIS-8004.setMetadata` on the official registry `<10082,0>`, agent #5729, key `payonce.pq_history_root`, value bytes equal to the root), reads the registry value now through the Concordium Agent Registry MCP, checks the merkle root, tree size and the sha256 of the signed PVOHR1 statement against the signed root of the same number, and verifies that root's ML-DSA-65 + SLH-DSA signatures locally. Library: `import { checkMainnetAnchor } from 'payonce-pq-verify/mainnet'`.

## 0.5.4

- `payonce-pq-verify all` runs all 8 checks in one command: `demo`, `attacks` and `reconcile` (chain re-derivations, every row prints its source, one block hash cross-checked across three sources) plus `history`, `receipt`, `binding`, `head` and `ledger` (every hash and ML-DSA-65 / SLH-DSA signature verified locally against the pinned keys). A real run: 8/8, 26/26, 8/8, 12/12, 11/11, 6/6, 5/5, 8/8 in about 140 s.

## 0.5.3

- `payonce-pq-verify all`: demo, attacks and reconcile in one chain-only run. Reads go to the native gRPC node first, then Concordium's public HTTPS endpoints (wallet-proxy and CCDScan indexer, not operated by PayOnce), then the PayOnce gRPC-web relay last. Contract dry runs, which the public endpoints do not offer, go to the next source that serves them. Every row prints the source that answered it, and one payment's block hash is read from the wallet-proxy, CCDScan and each gRPC source and must agree. `--json` gives the full result with the run time.
- `history --latest`: checks the newest post-quantum signed payment record. When the latest root covers it, its inclusion is verified and the root's anchor tx is printed; when it was issued after the latest root, it is reported as pending root (a root is cut after each PQ-signed payment record, at most one per minute).

## 0.5.1

- `history` without `--record` checks the newest post-quantum signed payment record that the checked root covers (ledger seq within the root's tree).
- `demo`, `attacks`, `reconcile`: when the native gRPC node (port 20000) does not answer within 5 s, the CLI reads the chain through the PayOnce gRPC-web relay (`https://payonce-api-n98a.onrender.com`) and prints one line saying so. `--grpc-web <url>` and an explicit `--node` are honoured as given.

## 0.5.2

- `demo` and `reconcile`: when the gRPC-web relay does not complete either, the CLI continues through Concordium's public HTTPS endpoints (wallet-proxy `submissionStatus`, block info and consensus; CCDScan indexer for block heights), the same submission view the `receipt` command uses, and prints one line saying so. `attacks` re-runs contract dry runs, which need a gRPC transport.

## 0.4.0

- `payonce-pq-verify history [--root n] [--record id] [--from n] [--tamper]`: verifies PayOnce History Witness roots (PVOHR1). It checks the pinned key fingerprints, both post-quantum signatures (ML-DSA-65 + SLH-DSA-SHA2-192s), the chain of roots, the 82-byte registerData anchor through the public wallet-proxy, the embedded Concordium block against the public CCDScan indexer, RFC 6962 inclusion of one record recomputed from its ledger row, and RFC 6962 consistency between two roots.
- Library: `import { checkHistory, verifyInclusion, verifyConsistency } from 'payonce-pq-verify/history'`.

## 0.3.2

- `parsePayment` and `payonce-pq-verify receipt --tx` accept CIS-2 / EUDemo transfers whose memo names a PayOnce payable, not only `pay_ccd`.
- The recorded VoP verdict row accepts an honest UNVERIFIED (or Close match / No match) outcome; MATCH still requires a verified name.

## 0.3.1

- `verify_pq_receipt` accepts `tx` and `tx_hash` as aliases of `payment_tx`.
- An argument the tool does not know is an error, never a silent answer about a different (latest) receipt.

## CPQR-1: Concordium PQ Release

Reference implementation by PayOnce, built by devmo ([github.com/mohamedwael201193/payonce](https://github.com/mohamedwael201193/payonce)). Spec: [CPQR-1](https://github.com/mohamedwael201193/payonce/blob/main/docs/CPQR-1.md).

Sign and verify post-quantum release authorizations for the `concordium_pq_vault` contract: WOTS+ (w=16, SHA-256) one-time signatures under a Merkle tree, verified on chain by the contract before it releases CCD to a payee with a VoP Match. Live vault on testnet: `<13228,0>`.

**CPQR-1.1** (live module `cpqr_v1_1` at `<13231,0>`: network id in every digest, a valid signature always consumes its leaf, last leaf reserved for rotation, PQ Agent Mandate): `import * as cpqr from 'payonce-pq-verify/cpqr-mandate'` (keyring, `signRegister`, `signRelease`, `placeholderRelease`, `verifyReleaseV11`, `signMandate`, `signRevoke`, `signRotate`, recovery). The CLI below targets the v1 history vault `<13228,0>`.


```bash
npx payonce-pq-verify cpqr keygen ./owner.cpqr.json --height 10        # secret key file (mode 600) + public root
npx payonce-pq-verify cpqr register ./owner.cpqr.json --owner <acct>   # register_pq_key param, PoP with leaf 0
npx payonce-pq-verify cpqr sign ./owner.cpqr.json --owner <acct> --lock 0 --seller <acct> --payee <acct> --amount 10000 --ref <hex>
npx payonce-pq-verify cpqr verify <param_hex> --lock 0
npx payonce-pq-verify cpqr status
```

`--vault` defaults to the PayOnce testnet vault `<13228,0>`; for it, `sign` first checks the digest against the contract's `release_digest` view and the on-chain next one-time key, and refuses on any difference. Pass `--vault <index,0>` for your own CPQR-1 vault.

```js
import { concordiumPqRelease as cpqr } from 'payonce-pq-verify';   // also 'payonce-pq-verify/cpqr'
const rel = cpqr.signRelease({ file, vault: '<13228,0>', owner, lockId: 0n, seller, payee, amountMicroCcd: 10000n, payableRef });
cpqr.verifyRelease({ paramHex: rel.param_hex, vault, owner, root, seed, height, amountMicroCcd: 10000n, payableRef });
```

MCP tools (`payonce-pq-mcp`): `concordium_pq_keygen`, `concordium_pq_sign_register`, `concordium_pq_sign_release`, `concordium_pq_verify_release`, `concordium_pq_vault_status`. Signing is local and write-ahead: the key file moves to the next one-time key before a signature is returned. No tool sends a transaction.

## Use it

```bash
npx payonce-pq-verify receipt                    # latest payment receipt (PVOPQ2): ML-DSA-65 + SLH-DSA, ledger, chain
npx payonce-pq-verify receipt --tx <tx> --q-day  # show only the checks that survive Q-day (SHA-256 + PQ signatures)
npx payonce-pq-verify receipt --tx <tx> --tamper # change the payee inside the record: it must FAIL
npx payonce-pq-verify binding <account>          # payee PQ key binding (PVOPB1) + its on-chain anchor
npx payonce-pq-verify head                       # PQ co-signatures on the ledger head + PVOK1 key anchor
npx payonce-pq-verify ledger                     # hash chain + any PVOR1 chain_repair
npx payonce-pq-verify xchain <account> evm       # optional: EVM address bound to the Concordium payee (PVOXB1), or `solana`
```

## MCP (stdio)

```json
{ "mcpServers": { "payonce-pq": { "command": "npx", "args": ["-y", "-p", "payonce-pq-verify", "payonce-pq-mcp"] } } }
```

It provides four tools:
- `verify_pq_receipt`
- `verify_pq_binding`
- `verify_pq_ledger_head`
- `verify_xchain` (optional cross-chain payee address binding, EVM or Solana; 0.1.1)

## Library

```js
import { verifyReceipt, verifyBinding, verifyChallenge, verifyHead, requirePqAttestation, PINS } from 'payonce-pq-verify';
const gate = await requirePqAttestation({ account });   // { allow, reason }: refuse to pay when allow is false
```

## Pinned keys

- Ed25519 co-signer (PVOCS1 approvals): `ac34942be5cd1108a4ad362bae3555f6f95a628cfecd719759beb02d5e9a336b` (key id `954e214112bd0eab`, also at `/api/cosign/key`)

Both key fingerprints are anchored on Concordium testnet in one registerData tx: `PVOK1 + sha256(ML-DSA pk) + sha256(SLH-DSA pk)`, tx `498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984`.

- ML-DSA-65 (FIPS 204): `f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985`
- SLH-DSA-SHA2-128f (FIPS 205): `3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759`
- SLH-DSA-SHA2-192s (FIPS 205, history roots): `89065c0fcb6464e3e5a29a95f0401aed7410b6a62b969a8dcde9adc8c4dfb128` (also bound by the agent owners in PVOK2 txs `08c43dc37827478333b37039ab506224aadee912d586bb6b7cffa3048ea2b2ca` and `048177060a4c9f71dc36b25e4513b6290de5fd71b921225b4f84e734a4fd1658`)

Formats and the migration path to the native layer are in [PQ_SPEC.md](https://github.com/mohamedwael201193/payonce/blob/main/PQ_SPEC.md). Testnet and mainnet (`--network mainnet`). Apache-2.0.
