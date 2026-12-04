# Break the Vault: CPQR-1.1 challenge

**100 testnet CCD sit in lock 0 of the CPQR-1.1 vault `<13231,0>` on Concordium testnet.** The lock opens only for a hash-based post-quantum signature (WOTS+ w=16, SHA-256, Merkle tree of 1,024 one-time keys) from the owner's registered key, verified on chain by the contract. Move it without our signature and you have broken CPQR-1.

The vault is a reference lock for this challenge only. PayOnce's payment flow is non-custodial and never routes through it.

| | |
| --- | --- |
| Vault | `<13231,0>`, contract `cpqr_v1_1`, verifiable module `564af2bd374b131e91cb8768cde6c7c886a909945634ac50fdf04256148e640d` |
| Network id (in every digest) | `4221332d34e1694168c2a0c0b3fd0f273809612cb13d000d5c2e00e85f50f796` (testnet genesis hash) |
| Target | lock **0**, 100.000000 CCD, owner `42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB`, payable_ref `6904ff4b786b5ec609834761ddea372436f3090911c52b5f2c1d33fcce29fa0d` |
| Current PQ key | root `7adcb504bf46b3d08691a2285e60706c6b38802e43b398bf3340c0f9a62b86b2`, seed `8f76e4c259d5a9caf373751448bc174f3a784f9bd22b17c953376e5e49dca2b4` (alg 1, height 10, key epoch 1). Read it live: the owner rotates and recovers keys, and the contract checks only the current one |
| Retired keys | every root the owner has used is in [`cpqr-v1-1-testnet-run.json`](../proof/cpqr-v1-1-testnet-run.json) (`key_history`); a root is never reused |
| Live state | [`/api/cpqr/vault`](https://payonce-api-n98a.onrender.com/api/cpqr/vault): balance, locks, releases, refused attempts, current key and next leaf |
| Attempt log | [`/api/cpqr/attempts`](https://payonce-api-n98a.onrender.com/api/cpqr/attempts): every refused attempt from the chain, with sender, error code and whether a leaf was spent |
| Spec | [CPQR-1](../CPQR-1.md), rules in §5 |

## What counts as a break

A finalized `Released` event from `<13231,0>` whose release digest is **not** one PayOnce signed. Every digest PayOnce signs is published in [`docs/proof/cpqr-v1-1-testnet-run.json`](../proof/cpqr-v1-1-testnet-run.json) (`releases[]`) before or with the transaction, so anyone can tell the two apart.

Everything that is public is yours to use: the keys, the full source and verifiable build, the test vectors, our release transaction [`0b59b6f0…`](https://ccdexplorer.io/testnet/transaction/0b59b6f08ad5df7af621e76ae02b7a24c0a2f58bb62b4246fd9f841fedc045cb) with its complete one-time signature and auth path, and the contract's `release_digest` view.

## How to try

1. Build a `ReleaseParam` (format in [CPQR-1 §4](../CPQR-1.md#4-domain-separation-and-message-formats); v1.1 digests in §4.1) and ask the verifier what the contract will think of it:
   ```sh
   curl -X POST https://payonce-api-n98a.onrender.com/api/cpqr/verify -H 'content-type: application/json' -d '{"param_hex":"<hex>"}'
   curl 'https://payonce-api-n98a.onrender.com/api/cpqr/digest?lock_id=0&seller=<acct>&payee=<acct>'
   ```
2. Send it to `attempt_release` from any testnet account. Refused attempts are recorded on chain and listed on the attempt log; a successful one releases the lock.
   ```sh
   concordium-client contract update 13231 --entrypoint attempt_release \
     --parameter-binary release.bin --energy 12000 --sender <your-account> \
     --grpc-ip grpc.testnet.concordium.com --grpc-port 20000 --secure
   ```
3. Or dry-run first with `concordium-client contract invoke 13231 --entrypoint attempt_release --parameter-binary release.bin`: the return value is `Released` or `Refused{code, leaf_consumed}`.

The release destination must satisfy the vault's VoP gate (a payee with a recorded Match for this owner, or the owner itself), so a break shows up as funds moving to devmo or back to the owner without a PayOnce signature. The proof is the on-chain event.

## What changed from v1

- **A valid signature always consumes its leaf.** The contract checks the leaf and the signature first, spends the leaf, and only then checks the lock and the VoP gate. A refused but valid signature can never be replayed later.
- **The last leaf is reserved** for key rotation, so the key can always rotate and the lock never freezes.
- **Every digest includes the network id**, so a testnet signature is useless on any other chain.

## Error codes you will see

| Code | Meaning |
| --- | --- |
| -9 | one-time key already used |
| -10 | not the next unused one-time key (this includes the reserved last key) |
| -11 | no spendable key left (rotation still possible) |
| -12 | signature or path has the wrong length |
| -13 | WOTS+ signature / Merkle path does not verify against the current key |
| -45 / -46 | lock not found / lock already released (checked after the signature) |
| -15 … -20 | payee fails the VoP gate (not in book, not Bound, not matured, no Match), checked after the signature |
| -27 | refund to the owner with a different seller |

## PayOnce's own attack suite on v1.1 (all refused on chain, no leaf spent)

| Attack | Tx | Result |
| --- | --- | --- |
| Exact replay of our release (lock 1) | [`16b21a5b…`](https://ccdexplorer.io/testnet/transaction/16b21a5b1019f460d388791f7d3db7bff43f1305a8462f267433241d594292f3) | -9 |
| Our published signature aimed at lock 0 with another payee | [`d2281777…`](https://ccdexplorer.io/testnet/transaction/d22817777a619210aefbf496cd46b78999653c7476a82b7b9c65bb26fee64c6c) | -9 |
| Forged signature, next key, matched payee | [`ce82ef45…`](https://ccdexplorer.io/testnet/transaction/ce82ef4509130e4685a526d058374b5b571ff96c47555220cc50de2e5e0a2128) | -13 |
| Release at the reserved last key (1023) | [`48b43c67…`](https://ccdexplorer.io/testnet/transaction/48b43c67459c0756bca53bd21ffefc0427bfdafffff26809d0238baaac0ec706) | -10 |

The contract's own test suite covers the rest (a refused valid signature spends its leaf; the last leaf only rotates; a signature for another network id fails): [`contracts/cpqr_1_1/tests`](../../contracts/cpqr_1_1/tests).

## History: the v1 vault `<13228,0>`

The first CPQR-1 module, `concordium_pq_vault` at `<13228,0>` (module `040750ad…`), stays on chain unchanged with its own 100 CCD lock and its v1 attack suite. It is history, superseded by CPQR-1.1; read it at [`/api/cpqr/v1/vault`](https://payonce-api-n98a.onrender.com/api/cpqr/v1/vault) and [`/api/cpqr/v1/attempts`](https://payonce-api-n98a.onrender.com/api/cpqr/v1/attempts).

| v1 attack | Tx | Result |
| --- | --- | --- |
| Our valid signature, payee changed | [`c22a7ea4…`](https://ccdexplorer.io/testnet/transaction/c22a7ea4632956c6e73427541af1c7246edf346832c7c7013b4ce8a7e145a784) | -13 |
| Exact replay of our release | [`31605cf2…`](https://ccdexplorer.io/testnet/transaction/31605cf21f7198e90ac6d6ebe15f663307d4ce1ea61d577fa1f1e928ee596067) | -8 |
| Our used one-time key aimed at lock 1 | [`319f9f43…`](https://ccdexplorer.io/testnet/transaction/319f9f432aa9ebc800900266e701444f86bd2508019150790a97c6160050ce91) | -9 |
| Forged signature, next key, matched payee | [`a8dd7ff9…`](https://ccdexplorer.io/testnet/transaction/a8dd7ff93091fe3ac2f13ba88ced13f819eadb1b410defe59af1cfc6b185c055) | -13 |
| Same forgery via strict `release` | [`f6e48582…`](https://ccdexplorer.io/testnet/transaction/f6e48582d3ec06a632240644a192bf7c3ffa9b441230434f905d150f8715f537) | tx rejected, -13 |
| Skipping ahead to leaf 7 | [`62cb6c23…`](https://ccdexplorer.io/testnet/transaction/62cb6c236c60bc0935490553a15875b2e9a0e3026703ec5c6b23071ae6da5f98) | -10 |
| Payee with no VoP Match | [`03387371…`](https://ccdexplorer.io/testnet/transaction/033873710425b4d6a7201dda381caafd81ff2cd3b83bef082d98516aa09d5014) | -15 |

## Rules

- Testnet only. Use your own testnet accounts; do not attack the Concordium network, the PayOnce API or anyone's infrastructure (rate limits apply to the API).
- Breaks are judged only by on-chain events of `<13231,0>`.
- Report a break or a finding to devmo through [GitHub issues](https://github.com/mohamedwael201193/payonce/issues).

CPQR-1 reference implementation by PayOnce, built by devmo.
