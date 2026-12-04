# Security review: CPQR-1 vault, payee book v3, PQ signatures, API (4 Dec 2026)

Independent adversarial review of everything PayOnce runs on Concordium testnet, done on 4 Dec 2026 (Cairo, UTC+2) against `main`. Every statement below links to code, a test, a transaction or a command anyone can re-run. Standards referenced: RFC 8391 (XMSS), NIST FIPS 205 (SLH-DSA), FIPS 204 (ML-DSA), FIPS 180-4 (SHA-256), SP 800-208 (stateful hash-based signatures).

## 1. What was reviewed

| Target | Where |
| --- | --- |
| CPQR-1 vault `<13228,0>` (module `040750ad…`) | [`contracts/concordium_pq_vault`](../../contracts/concordium_pq_vault), spec [CPQR-1](../CPQR-1.md) |
| Payee book `payable_registry_v3` `<13172,0>` (live) and `<13173,0>` (demo) | [`contracts/payable_registry_v3`](../../contracts/payable_registry_v3) |
| WOTS+ / Merkle signer and verifier (Rust and JS) | [`wots.rs`](../../contracts/concordium_pq_vault/src/wots.rs), [`cpqr.mjs`](../../packages/payonce-pq-verify/src/cpqr.mjs) |
| API (`payonce-api-n98a.onrender.com`) | [`api/src`](../../api/src) |
| Live frontend bundle (`payonce-tau.vercel.app`) | all 39 JavaScript files served on 4 Dec 2026 |
| Public claims and links | README, JUDGES, VERIFY, PQ_SPEC, `docs/**`, frontend source |
| Dependencies | `cargo audit`, `npm audit --omit=dev` |

## 2. Deployed bytes are the reviewed source

`sha256(contracts/concordium_pq_vault/verifiable/concordium_pq_vault.wasm.v1)` = `040750ad1c6db7045143a3f34f2f76c54025c723c15b51d6535858737590daa5`, the module reference of the deployed vault ([deploy tx `c856b404…`](https://ccdexplorer.io/testnet/transaction/c856b404ad5b5c824ee5103cdae88d055a90e81abdebaf56ca8fbe9536ff6444)). The behaviour tests load these exact bytes. Rebuild steps: [VERIFIABLE_BUILD.md](../VERIFIABLE_BUILD.md).

The deployed vault's dependency tree inside the wasm is `concordium-std` 11 with `concordium-contracts-common` 10, `dlmalloc`, `hashbrown`, `fnv` and `cfg-if` (`cargo tree -e normal --target wasm32-unknown-unknown`). Every `cargo audit` advisory in the crate's lock file sits in test-only crates (`concordium-smart-contract-testing` and its node dependencies), none in the deployed module.

## 3. Contract checks

| Property | Result | Evidence |
| --- | --- | --- |
| No admin, no upgrade, no classical withdrawal entrypoint | Holds: entrypoints are `register_pq_key`, `rotate_pq_key`, `lock`, `release`, `attempt_release` and five read-only views | `src/lib.rs`, test `t18_admin_and_input_rules` |
| CCD leaves a lock only with a valid WOTS+ signature from the owner's registered root, at the next unused leaf | Holds | tests `t03`–`t08`, `t14`; on-chain refusals [`c22a7ea4…`](https://ccdexplorer.io/testnet/transaction/c22a7ea4632956c6e73427541af1c7246edf346832c7c7013b4ce8a7e145a784) (-13), [`31605cf2…`](https://ccdexplorer.io/testnet/transaction/31605cf21f7198e90ac6d6ebe15f663307d4ce1ea61d577fa1f1e928ee596067) (-8), [`319f9f43…`](https://ccdexplorer.io/testnet/transaction/319f9f432aa9ebc800900266e701444f86bd2508019150790a97c6160050ce91) (-9), [`a8dd7ff9…`](https://ccdexplorer.io/testnet/transaction/a8dd7ff93091fe3ac2f13ba88ced13f819eadb1b410defe59af1cfc6b185c055) (-13), [`62cb6c23…`](https://ccdexplorer.io/testnet/transaction/62cb6c236c60bc0935490553a15875b2e9a0e3026703ec5c6b23071ae6da5f98) (-10) |
| The release digest binds vault address, owner, root, leaf, lock id, seller, payee, amount and payable reference, under a 24-byte domain tag distinct from rotation and key-registration tags | Holds (fixed-width fields, no length ambiguity) | `release_digest`, `rotate_digest`, `pop_digest`; test `t02` (contract view = off-chain digest) |
| Payee swap, cross-lock and cross-amount reuse of a published signature | Refused (`-13`) | `t07`, `t08`, tx `c22a7ea4…` |
| Cross-vault reuse and someone else registering an owner's root | Refused: vault address and owner are in every digest; key registration carries a proof of possession at leaf 0; a root is accepted once per vault | `t15`, `t18` |
| Releases to a payee other than the owner pass the VoP gate: payee Bound in `<13172,0>`, cooling-off over, the lock owner's own on-chain acknowledgement with verdict Match for the current payee version | Holds; Close match, No match, revoked or re-proposed payees are refused | `t09`–`t12`; tx [`03387371…`](https://ccdexplorer.io/testnet/transaction/033873710425b4d6a7201dda381caafd81ff2cd3b83bef082d98516aa09d5014) (-15) |
| Who can write a VoP acknowledgement into the book | Only the buyer account itself (the ack is keyed by the sender); the seller and the payee cannot acknowledge themselves (`-27`); only Match or Close match can be recorded | `payable_registry_v3` `acknowledge_payee` |
| State is written before the CCD transfer; the transfer goes to an account (no contract callback) | Holds | `commit` in `src/lib.rs` |
| Integer bounds: leaf `< 2^height`, `height ≤ 20`, checksum `≤ 960 < 2^12`, chain start + steps `≤ 15`, auth path length = height | Holds | `wots.rs` `verify`, `digits`, `chain`; property tests `props.rs` |

## 4. Signature scheme checks

| Check | Result |
| --- | --- |
| WOTS+ parameters | w = 16, n = 32, len = 64 + 3 = 67, the same chain and checksum layout as FIPS 205 at n = 32 |
| Tweakable hash | every call is `SHA-256(seed ‖ address ‖ input)` with a typed 16-byte address (chain, leaf, node, secret), the multi-target protection pattern of FIPS 205 and RFC 8391 |
| Cross-implementation | the JS signer and the Rust verifier agree on a published vector ([`cpqr.vector.json`](../../packages/payonce-pq-verify/test/cpqr.vector.json), test `vector.rs`); the vector key is a public test key, distinct from the live root |
| Signer state (SP 800-208 rule: never reuse a one-time key) | the signer saves `next_leaf + 1` before it returns a signature, refuses a leaf other than its saved next leaf, and the PayOnce runbook refuses to sign when the on-chain next leaf differs from the key file |
| Key generation | `crypto.randomBytes(32)` for the secret seed and the public seed; secret file mode 600, never overwritten |

## 5. Secrets

| Scan | Result |
| --- | --- |
| `gitleaks git` over the full history (355 commits) and `gitleaks dir` over the tree | 0 secrets. The 26 rule matches are public identifiers: registry token addresses, transaction hashes and CI cache keys |
| History search for wallet exports, signing keys, npm tokens and private-key blocks | none; the one `sk_seed` in history is the public CPQR-1 test vector |
| The live frontend: all 39 JavaScript files | 0 secrets |
| API responses | errors use a fixed envelope; internal errors return a generic message; no endpoint returns a key, seed or environment value |

## 6. Links and transactions

Every 64-hex value in README, JUDGES, VERIFY, PQ_SPEC, `docs/**/*.md`, SECURITY_REVIEWS, THREAT_MODEL and the frontend source was looked up on CCDScan testnet on 4 Dec 2026. Of 169 distinct values, 116 are successful testnet transactions and 26 are rejected transactions, each one presented as a refusal (attack evidence: the chain's reject code is the point); the other 27 are module references, keys, digests and test vectors, not transactions.

## 7. API hardening applied during this review

| # | Change | Test | Commit |
| --- | --- | --- | --- |
| H1 | Per-IP rate limits key on Cloudflare's `CF-Connecting-IP`; a caller-supplied `X-Forwarded-For` no longer selects the bucket (live re-test after deploy: rotating the header hits 429 after 30 calls) | `api/test/client-ip.test.mjs` | `5a55481` |
| H2 | `POST /api/balance-watch/top-up`: fixed 50 CCD, only when the payer is below 100 CCD, daily cap | (route) | `5a55481` |
| H3 | CPQR read API: strict `lock_id` / `leaf` / account checks (400 before any node read); `verify` refuses a `lock_id` that differs from the signed parameter; reads retried on a busy node | `api/test/cpqr.test.mjs` | `e352e6f`, `cc2ccea` |
| H4 | x402 seller: settled payments are persisted, so a replayed payment proof is refused after a restart; one payment proof is processed at a time | `api/test/x402-seller.test.mjs` | `6fba440` |
| H5 | `X-Content-Type-Options: nosniff` on every API response; CIS-8 request route rate-limited | (server) | `5a55481` |
| H6 | CPQR-1 signer rules made normative: the last leaf is kept for rotation; dry-run a release with a placeholder signature and sign only when the answer is `-13` | [CPQR-1 §7](../CPQR-1.md#7-integration-guide) | `85e5c9c` |

## 8. Re-run it

```sh
cd contracts/concordium_pq_vault && cargo concordium test --out out/concordium_pq_vault.wasm.v1
cd api && npm run test:unit
gitleaks git --redact . && gitleaks dir --redact .
cargo tree -e normal --target wasm32-unknown-unknown --manifest-path contracts/concordium_pq_vault/Cargo.toml
sha256sum contracts/concordium_pq_vault/verifiable/concordium_pq_vault.wasm.v1
```
