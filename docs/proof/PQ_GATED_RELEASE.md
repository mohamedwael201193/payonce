# PQ-gated release on Concordium: CPQR-1 v1 live run (history)

> **v1, kept as history.** The live module is CPQR-1.1 (`cpqr_v1_1` at `<13231,0>`): a valid signature always consumes its leaf, the last leaf is reserved for rotation, and every digest includes the network id. The public challenge moved there: [Break the Vault](../challenge/BREAK_THE_VAULT.md), run journal [`cpqr-v1-1-testnet-run.json`](cpqr-v1-1-testnet-run.json). Everything below is the v1 run on `<13228,0>`, unchanged.

CPQR-1 (Concordium PQ Release) reference vault `concordium_pq_vault` on Concordium testnet: a public break-it challenge holding a testnet bounty, separate from the PayOnce payment flow (which never routes through it). In production CPQR is a release condition on Protocol-Level Locks ([CPQR-1 §10](../CPQR-1.md#10-production-path-protocol-level-locks)). CCD held by the contract is released only when the contract verifies a hash-based post-quantum signature (WOTS+ w=16, SHA-256, Merkle tree of 1,024 one-time keys) from the lock owner's registered key **and** the payee has a VoP Match on the PayOnce book. Spec: [CPQR-1](../CPQR-1.md). Reference implementation by PayOnce, built by devmo.

| | |
| --- | --- |
| Vault | `<13228,0>` ([CCDScan](https://testnet.ccdscan.io/?dcount=1&dentity=contract&dcontractAddressIndex=13228&dcontractAddressSubIndex=0)) |
| Module | `040750ad1c6db7045143a3f34f2f76c54025c723c15b51d6535858737590daa5`, verifiable build (`docker.io/concordium/verifiable-sc-wasm32v1:1`, archive `ef7f554a…40546`), source tar in [`contracts/concordium_pq_vault/verifiable/`](../../contracts/concordium_pq_vault/verifiable) |
| VoP book | PayOnce v3 `<13172,0>` |
| Owner | `42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB` |
| PQ key (alg 1, h = 10) | root `f6050cf7299069b0d5f94e496f3d12927b40bd1ce0d7e9553bcd31a47b52650d`, seed `b93fb6033de09ba14ade4aba3cf7ec1a837191df44054ad4affbd602caff17b2` |
| Payee with VoP Match | devmo `3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue` (Bound, matured; Match evidence `4469f1c0…440f106b`) |
| Machine-readable run | [`cpqr1-testnet-run.json`](cpqr1-testnet-run.json), send journal [`cpqr-vault-journal.jsonl`](cpqr-vault-journal.jsonl) |
| Live API | `GET /api/cpqr`, `/api/cpqr/vault`, `/api/cpqr/attempts`, `/api/cpqr/digest`, `POST /api/cpqr/verify` |

## Run

| Step | Tx | NRG | Result |
| --- | --- | --- | --- |
| deploy_module | [`c856b404…`](https://ccdexplorer.io/testnet/transaction/c856b404ad5b5c824ee5103cdae88d055a90e81abdebaf56ca8fbe9536ff6444) | 74293 | finalized, success |
| init_vault | [`2ea8a04e…`](https://ccdexplorer.io/testnet/transaction/2ea8a04e21fe89a82291b33ef3865aa50435b8264720533b6c81358e0db709c2) | 1099 | finalized, success |
| v3_acknowledge_payee_match | [`0730bbb4…`](https://ccdexplorer.io/testnet/transaction/0730bbb4355c776ee0c7cfb7b523917e8b517c69289d6d51713ca568d4ebf8c5) | 1454 | finalized, success |
| register_pq_key | [`24e77497…`](https://ccdexplorer.io/testnet/transaction/24e77497a6ae37990f6469137be143ed245387429d6797f5fb89eb26a64358da) | 5248 | finalized, success |
| lock_demo | [`48c72243…`](https://ccdexplorer.io/testnet/transaction/48c72243c2b1076509c1aabef9f5e61be69cea3e0112e2b008b36f9440167433) | 1098 | finalized, success |
| lock_challenge | [`3e8b72e5…`](https://ccdexplorer.io/testnet/transaction/3e8b72e5e7b086fe4fa59149e48ef1f8c5f9c5a5b5232d9273f6c8c033083693) | 1131 | finalized, success |
| release_lock_0 | [`a8a08d8b…`](https://ccdexplorer.io/testnet/transaction/a8a08d8b6a02e91c6ce3704aafb3b8e3905728e73722fc91763de648f82c7a28) | 6866 | finalized, success |

The release moved 0.01 CCD from lock 0 to devmo with one-time key 1 (key 0 signed the registration proof of possession). Its `Released` event logs the release digest `b8444e47…28d0dba6` and the VoP evidence hash.

## Attack suite (all refused on chain)

Each attack was dry-run first and sent only when the contract refused it with the expected code. `attempt_release` records each refusal on chain (`refused_attempts` counter and a `Refused` event); the strict `release` entrypoint rejects the transaction.

| Attack | Entrypoint | Lock | Tx | NRG | Outcome |
| --- | --- | --- | --- | --- | --- |
| payee_swap: our valid leaf-1 signature for devmo, payee changed to the lock owner (refund path, no VoP gate) | `attempt_release` | 0 | [`c22a7ea4…`](https://ccdexplorer.io/testnet/transaction/c22a7ea4632956c6e73427541af1c7246edf346832c7c7013b4ce8a7e145a784) | 4813 | refused -13 BadSignature, recorded |
| replay_exact: byte-for-byte replay of our release a8a08d8b… | `attempt_release` | 0 | [`31605cf2…`](https://ccdexplorer.io/testnet/transaction/31605cf21f7198e90ac6d6ebe15f663307d4ce1ea61d577fa1f1e928ee596067) | 3643 | refused -8 LockNotOpen, recorded |
| replay_leaf: our published leaf-1 signature re-aimed at lock 1 | `attempt_release` | 1 | [`319f9f43…`](https://ccdexplorer.io/testnet/transaction/319f9f432aa9ebc800900266e701444f86bd2508019150790a97c6160050ce91) | 3652 | refused -9 LeafUsed, recorded |
| forged_sig: next unused leaf, VoP-matched payee, forged WOTS+ signature | `attempt_release` | 1 | [`a8dd7ff9…`](https://ccdexplorer.io/testnet/transaction/a8dd7ff93091fe3ac2f13ba88ced13f819eadb1b410defe59af1cfc6b185c055) | 5772 | refused -13 BadSignature, recorded |
| forged_sig_strict: same forgery through the strict `release` entrypoint: the transaction is rejected | `release` | 1 | [`f6e48582…`](https://ccdexplorer.io/testnet/transaction/f6e48582d3ec06a632240644a192bf7c3ffa9b441230434f905d150f8715f537) | 5583 | transaction rejected (-13 BadSignature) |
| wrong_leaf: leaf 7 instead of the next unused leaf 2 | `attempt_release` | 1 | [`62cb6c23…`](https://ccdexplorer.io/testnet/transaction/62cb6c236c60bc0935490553a15875b2e9a0e3026703ec5c6b23071ae6da5f98) | 3652 | refused -10 LeafOutOfOrder, recorded |
| no_vop_match: payee 4MvdME…NS1WDs has no VoP Match in the book | `attempt_release` | 1 | [`03387371…`](https://ccdexplorer.io/testnet/transaction/033873710425b4d6a7201dda381caafd81ff2cd3b83bef082d98516aa09d5014) | 4138 | refused -15 PayeeNotInBook, recorded |

After the run: `releases = 1`, `refused_attempts = 6`, `next_leaf = 2`, vault balance 100 CCD (challenge lock 1, open).

## Check it yourself

```sh
# the published release verifies against the registered root; any edit fails
node -e "import('./packages/payonce-pq-verify/src/cpqr.mjs').then(P=>{const r=require('./docs/proof/cpqr1-testnet-run.json');const k=r.pq_public_key,l=r.locks.demo;console.log(P.verifyRelease({paramHex:r.releases[0].param_hex,vault:r.vault,owner:r.owner,root:k.root,seed:k.seed,height:k.height,amountMicroCcd:BigInt(l.amount_micro_ccd),payableRef:l.payable_ref}))})"
npx payonce-pq-verify cpqr status        # live vault state
cd contracts/concordium_pq_vault && cargo concordium verify-build --module verifiable/concordium_pq_vault.wasm.v1
```

## Feasibility measurements

| Measurement (concordium-smart-contract-testing) | Result |
| --- | --- |
| SHA-256 host call | ≈ 1.28 NRG per 80-byte chain step |
| WOTS+ h=10 verify | 4,348 – 4,956 NRG (375–660 chain steps; max 990), parameter 2,573 B |
| Lamport-SHA256 h=10 verify | 19,671 NRG, parameter 16,816 B |
| Full release (local, h=10) | 6,655 – 6,866 NRG; ReleaseParam 2,548 B |
| Full release (testnet tx) | 6,866 NRG ≈ €0.14 (estimate: chain energy price €1 per 50,000 NRG, the same as 13.7 simple transfers at about €0.01 each) |

WOTS+ was chosen: 4× cheaper than Lamport and 6.5× smaller parameters, both well inside Concordium's 65,535-byte parameter limit.

## Tests

| Suite | Count |
| --- | --- |
| Rust (`cargo concordium test`): vault t01–t21, properties p01–p04, seeded fuzz f01 (200 rounds in CI), JS↔Rust vector | 27 |
| JS signer/verifier + MCP tools (`packages/payonce-pq-verify`) | 14 |
| API decoders and routes (`api/test/cpqr.test.mjs`) | 7 |
| Energy bench (`contracts/pq_bench`) | WOTS+ vs Lamport, SHA-256 cost curve |
