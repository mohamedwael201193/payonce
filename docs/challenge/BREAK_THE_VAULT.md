# Break the Vault: CPQR-1 challenge

**100 testnet CCD sit in lock 1 of the CPQR-1 vault `<13228,0>` on Concordium testnet.** The lock opens only for a hash-based post-quantum signature (WOTS+ w=16, SHA-256, Merkle tree of 1,024 one-time keys) from the registered root below, verified on chain by the contract. Move it without our signature and you have broken CPQR-1.

| | |
| --- | --- |
| Vault | `<13228,0>`, contract `concordium_pq_vault`, verifiable module `040750ad1c6db7045143a3f34f2f76c54025c723c15b51d6535858737590daa5` |
| Target | lock **1**, 100.000000 CCD, owner `42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB`, payable_ref `0dc8ad11c20225dd616f6fe346b0f8c9ee67d293596640e4d80fbc5a948b81dc` |
| Published PQ root | `f6050cf7299069b0d5f94e496f3d12927b40bd1ce0d7e9553bcd31a47b52650d` (alg 1, height 10) |
| Public seed | `b93fb6033de09ba14ade4aba3cf7ec1a837191df44054ad4affbd602caff17b2` |
| Next unused one-time key | leaf 2 (leaf 0 signed the registration proof, leaf 1 signed release `a8a08d8b…`) |
| Live state | [`/api/cpqr/vault`](https://payonce-api-n98a.onrender.com/api/cpqr/vault): balance, locks, releases, refused attempts, next leaf |
| Attempt log | [`/api/cpqr/attempts`](https://payonce-api-n98a.onrender.com/api/cpqr/attempts): every refused attempt from the chain, with sender and error code |
| Spec | [CPQR-1](../CPQR-1.md) |

## What counts as a break

A finalized `Released` event from `<13228,0>` whose release digest is **not** one PayOnce signed. Every digest PayOnce signs is published in [`docs/proof/cpqr1-testnet-run.json`](../proof/cpqr1-testnet-run.json) (`releases[]`) before or with the transaction, so anyone can tell the two apart.

Everything that is public is yours to use: the root, the seed, the full source and verifiable build, the test vectors, our release transaction with its complete one-time signature and auth path, and the contract's `release_digest` view.

## How to try

1. Build a `ReleaseParam` (format in [CPQR-1 §4](../CPQR-1.md#4-domain-separation-and-message-formats)):
   ```sh
   npx payonce-pq-verify cpqr verify <param_hex> --lock 1     # what the contract will think of it
   curl 'https://payonce-api-n98a.onrender.com/api/cpqr/digest?lock_id=1&seller=<acct>&payee=<acct>'
   ```
2. Send it to `attempt_release` from any testnet account. Refused attempts are recorded on chain and listed on the attempt log; a successful one releases the lock.
   ```sh
   concordium-client contract update 13228 --entrypoint attempt_release \
     --parameter-binary release.bin --energy 12000 --sender <your-account> \
     --grpc-ip grpc.testnet.concordium.com --grpc-port 20000 --secure
   ```
3. Or dry-run first with `concordium-client contract invoke 13228 --entrypoint attempt_release --parameter-binary release.bin`: the return value is `Released` or `Refused{code}`.

The release destination must satisfy the vault's VoP gate (a payee with a recorded Match for this owner, or the owner itself), so a break shows up as funds moving to devmo or back to the owner without a PayOnce signature. The proof is the on-chain event.

## Error codes you will see

| Code | Meaning |
| --- | --- |
| -8 | lock already released |
| -9 | one-time key already used |
| -10 | not the next unused one-time key |
| -12 | signature or path has the wrong length |
| -13 | WOTS+ signature / Merkle path does not verify against the root |
| -15 … -20 | payee fails the VoP gate (not in book, not Bound, not matured, no Match) |

## PayOnce's own attack suite (all refused on chain)

| Attack | Tx | Result |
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
- Breaks are judged only by on-chain events of `<13228,0>`.
- Report a break or a finding to devmo through [GitHub issues](https://github.com/mohamedwael201193/payonce/issues).

CPQR-1 reference implementation by PayOnce, built by devmo.
