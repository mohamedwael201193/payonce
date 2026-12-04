# CPQR-1: Concordium PQ Release, authored by PayOnce (devmo)

**Status:** v1.1, live on Concordium testnet (module `cpqr_v1_1`). v1 (`concordium_pq_vault`) stays on chain as history. **Reference implementation** by PayOnce, built by devmo: [github.com/mohamedwael201193/payonce](https://github.com/mohamedwael201193/payonce).

| Part | Where |
| --- | --- |
| Contract (v1.1) | [`contracts/cpqr_1_1`](../contracts/cpqr_1_1) (`cpqr_v1_1`): reference vault + PQ Agent Mandate in one module, verifiable build in `verifiable/` |
| Contract (v1, history) | [`contracts/concordium_pq_vault`](../contracts/concordium_pq_vault) (`concordium_pq_vault`) |
| Signer + verifier (JS) | v1.1: [`src/cpqr-mandate.mjs`](../packages/payonce-pq-verify/src/cpqr-mandate.mjs) (keyring, digests with the network id, release / mandate / rotate / recovery signers). WOTS+ core and v1: [`src/cpqr.mjs`](../packages/payonce-pq-verify/src/cpqr.mjs), exported as `concordiumPqRelease` |
| Agent tools (MCP) | `concordium_pq_keygen`, `concordium_pq_sign_register`, `concordium_pq_sign_release`, `concordium_pq_verify_release`, `concordium_pq_vault_status` |
| Reference vault (public break-it challenge, testnet bounty) | testnet `<13231,0>`, module `564af2bd374b131e91cb8768cde6c7c886a909945634ac50fdf04256148e640d` (v1.1). v1 history: `<13228,0>`, module `040750ad…` |
| Test vectors | v1.1: [`test/cpqr-mandate.vector.json`](../packages/payonce-pq-verify/test/cpqr-mandate.vector.json); WOTS+ core / v1: [`test/cpqr.vector.json`](../packages/payonce-pq-verify/test/cpqr.vector.json); both checked by the Rust and JS suites |
| Live run | v1.1: [`docs/proof/cpqr-v1-1-testnet-run.json`](proof/cpqr-v1-1-testnet-run.json); v1: [`docs/proof/PQ_GATED_RELEASE.md`](proof/PQ_GATED_RELEASE.md) |

## 1. What CPQR-1 does

CPQR-1 is a **release condition**: a post-quantum signed yes/no on one exact payment. The PayOnce payment flow never routes through a vault and its payment contract never holds funds (`pay_ccd` forwards in the same transaction). The reference vault below is a separate public break-it challenge that holds a testnet bounty; in production the same verdict becomes the condition of a Protocol-Level Lock on a PLT (§10), and v1.1 (§11) applies it to an AI agent's spend mandate without holding anything.

In the reference vault, funds leave a lock only when the contract itself verifies a **hash-based post-quantum signature** over the exact release (network, vault, lock, seller, payee, amount, payable reference) from the lock owner's registered PQ key, and, for any payee other than the owner, the payee has a **Verification-of-Payee Match** recorded on the PayOnce book. The signature check runs inside the contract on every release; there is no admin key, no upgrade path and no classical withdrawal entrypoint.

Release authorization rests on SHA-256 preimage and second-preimage resistance only (WOTS+ one-time signatures under a Merkle tree, XMSS-style). Concordium account keys, transaction signatures and consensus are Concordium's own (Ed25519); CPQR-1 adds a post-quantum signed release condition on top of them; it complements Concordium's own PQC roadmap (PQC Attestation Layer, January 2027) as a second witness for payment history, not a replacement.

## 2. Roles and flow

```
owner (Concordium account + CPQR-1 key file)
  1. keygen            2^h one-time WOTS+ keys -> Merkle root (secret stays in the owner's key file)
  2. register_pq_key   root, seed, height, alg, commitment to the next key, recovery delay
                       + proof of possession signed by one-time key 0
  3. lock              payable: CCD + a 32-byte payable_ref                         -> lock_id
  4. release           ReleaseParam signed by the next unused one-time key          -> CCD to payee
     (the contract: leaf == next_leaf and not the last leaf, WOTS+ + Merkle verify, the leaf is spent,
      then lock open and VoP Match for the payee)
  5. rotate            signed by the current key (the reserved last leaf may be used) AND the committed
                       next key's leaf 0; a root is never reused
  6. recovery          begin_recovery reveals the committed next key; after the time lock finish_recovery
                       installs it and bumps the key epoch; the current key can cancel_recovery
```

Anyone may call `attempt_release` with any parameter: a refusal is recorded on chain (counter + `Refused` event with the error code, and the leaf when a valid signature was spent) instead of reverting. `release` is the strict form and reverts on any failure.

## 3. Algorithm 1: WOTS+ (w=16, n=32, SHA-256) under a Merkle tree

| Parameter | Value |
| --- | --- |
| alg id | `1` |
| hash | SHA-256, n = 32 bytes |
| Winternitz w | 16 (4-bit digits) |
| chains | len1 = 64, len2 = 3, len = 67 |
| signature | 67 × 32 = 2,144 bytes |
| tree height h | 1..20 (live vault key: 10, i.e. 1,024 releases per key) |
| auth path | h × 32 bytes |

**Address (ADRS), 16 bytes:** `kind u8 ‖ 0x000000 ‖ a u32 BE ‖ b u32 BE ‖ c u32 BE`

| kind | use | a | b | c |
| --- | --- | --- | --- | --- |
| 0 | chain step | leaf | chain i | step j |
| 1 | leaf compression | leaf | 0 | 0 |
| 2 | tree node | level (1..h) | index | 0 |
| 3 | secret derivation (signer only) | leaf | chain i | 0 |

**Functions** (‖ is concatenation; `seed` is the public seed):

```
F(seed, adrs, x)       = SHA256(seed ‖ adrs ‖ x)
chain(x, leaf, i, s, k) = apply F with adrs(0, leaf, i, j) for j = s .. s+k-1
sk_i(leaf)             = SHA256(sk_seed ‖ adrs(3, leaf, i, 0))           (signer side)
pk_i(leaf)             = chain(sk_i, leaf, i, 0, 15)
leaf_hash(leaf)        = SHA256(seed ‖ adrs(1, leaf, 0, 0) ‖ pk_0 ‖ … ‖ pk_66)
node(level, idx, L, R) = SHA256(seed ‖ adrs(2, level, idx, 0) ‖ L ‖ R)
digits(d)              = 64 nibbles of d (high nibble first) ‖ 3 nibbles of csum = Σ(15 − d_i), big-endian
sign(d, leaf)          = [ chain(sk_i, leaf, i, 0, m_i) ]_i            with m = digits(d)
verify                 : pk_i = chain(sig_i, leaf, i, m_i, 15 − m_i); fold leaf_hash up the auth path
                         (even index: node(L = current, R = sibling), odd index: node(L = sibling, R = current))
                         and compare with the registered root
```

This follows the tweakable-hash pattern of SPHINCS+ (FIPS 205) and XMSS (RFC 8391): every hash call is keyed by the public seed and a unique address, which blocks multi-target attacks across chains, leaves and keys. The address layout (16 bytes), the single-hash leaf compression and the key derivation are CPQR-1's own, so algorithm 1 has its own test vectors (§8) rather than RFC 8391 or FIPS 205 ones.

## 4. Domain separation and message formats

Three 24-byte domain tags; a signature for one purpose can never verify for another.

| Tag (ASCII, zero-padded to 24) | Hex |
| --- | --- |
| `Concordium/CPQR1/release` | `436f6e636f726469756d2f43505152312f72656c65617365` |
| `Concordium/CPQR1/rotate\0` | `436f6e636f726469756d2f43505152312f726f7461746500` |
| `Concordium/CPQR1/keypop\0` | `436f6e636f726469756d2f43505152312f6b6579706f7000` |

Integers: `LE8` = u64 little-endian, `BE4` = u32 big-endian. Accounts are the 32 raw address bytes (base58check payload).

```
release digest = SHA256( TAG_RELEASE ‖ vault.index LE8 ‖ vault.subindex LE8 ‖ owner(32) ‖ root(32)
                         ‖ leaf BE4 ‖ lock_id LE8 ‖ seller(32) ‖ payee(32) ‖ amount_microCCD LE8 ‖ payable_ref(32) )
rotate digest  = SHA256( TAG_ROTATE ‖ vault LE8 LE8 ‖ owner ‖ root ‖ leaf BE4 ‖ new_alg u8 ‖ new_root ‖ new_seed ‖ new_height u8 )
pop digest     = SHA256( TAG_POP ‖ vault LE8 LE8 ‖ owner ‖ alg u8 ‖ root ‖ seed ‖ height u8 )   signed by leaf 0
```

The digest binds the contract instance (no cross-vault replay), the owner and root (no cross-key replay), the leaf (each one-time key signs exactly one digest), the lock, both parties, the amount and the payable reference.

**Contract parameters** (Concordium serialization: `Vec` = u32 LE length + items):

```
RegisterParam { alg u8, root [32], seed [32], height u8, pop_sig Vec<[32]>, pop_path Vec<[32]> }
ReleaseParam  { lock_id u64, seller Account, payee Account, leaf u32, sig Vec<[32]>, path Vec<[32]> }
RotateParam   { new_alg u8, new_root, new_seed, new_height u8, leaf u32, sig, path, new_pop_sig, new_pop_path }
```

A height-10 `ReleaseParam` is 2,548 bytes.

### 4.1 v1.1 digests (network-bound)

Every v1.1 digest starts with the **network id** (the 32-byte genesis block hash, fixed at `init`; testnet `4221332d…50f796`), so a signature made for testnet can never verify on mainnet or another chain, and vice versa. The release digest keeps the v1 tag and layout with the network id inserted after the tag; the other v1.1 messages use new tags.

| Tag | Hex |
| --- | --- |
| `Concordium/CPQR1/release` | `436f6e636f726469756d2f43505152312f72656c65617365` |
| `Concordium/CPQR1/keypop2` | `436f6e636f726469756d2f43505152312f6b6579706f7032` |
| `Concordium/CPQR1/rotate2` | `436f6e636f726469756d2f43505152312f726f7461746532` |
| `Concordium/CPQR1/nextkey` | `436f6e636f726469756d2f43505152312f6e6578746b6579` |
| `Concordium/CPQR1/cancel\0` | `436f6e636f726469756d2f43505152312f63616e63656c00` |
| `Concordium/CPQR1/mandate` | `436f6e636f726469756d2f43505152312f6d616e64617465` |
| `Concordium/CPQR1/revoke\0` | `436f6e636f726469756d2f43505152312f7265766f6b6500` |

```
key(k)         = alg u8 ‖ root ‖ seed ‖ height u8
next commit    = SHA256( TAG_NEXTKEY ‖ key(next) )
release digest = SHA256( TAG_RELEASE ‖ network(32) ‖ vault LE8 LE8 ‖ owner ‖ root ‖ leaf BE4 ‖ lock_id LE8
                         ‖ seller ‖ payee ‖ amount_microCCD LE8 ‖ payable_ref )
pop digest     = SHA256( TAG_POP2 ‖ network ‖ vault LE8 LE8 ‖ owner ‖ key(k) ‖ next_commit )        signed by leaf 0
rotate digest  = SHA256( TAG_ROTATE2 ‖ network ‖ vault LE8 LE8 ‖ owner ‖ root ‖ leaf BE4 ‖ key(new) ‖ new_next_commit )
cancel digest  = SHA256( TAG_CANCEL ‖ network ‖ vault LE8 LE8 ‖ owner ‖ root ‖ leaf BE4 ‖ started_at_ms LE8 )
mandate core   = SHA256( TAG_MANDATE ‖ network ‖ vault LE8 LE8 ‖ owner ‖ agent ‖ agent_token LE8 ‖ max_total LE8
                         ‖ per_payment_cap LE8 ‖ expiry_ms LE8 ‖ n u8 ‖ (seller ‖ payee) × n )
mandate digest = SHA256( TAG_MANDATE ‖ core ‖ root ‖ leaf BE4 ‖ mldsa_hash )
revoke digest  = SHA256( TAG_REVOKE ‖ network ‖ vault LE8 LE8 ‖ owner ‖ root ‖ leaf BE4 ‖ mandate_id LE8 )
```

v1.1 signatures are serialized as `leaf u32 ‖ Vec sig ‖ Vec path`, so the v1.1 `ReleaseParam` has the same layout and size as v1.

## 5. Contract rules (normative, v1.1)

**The core rule: a valid signature always consumes its leaf.** Once the contract has verified a signature at the next leaf, that leaf is spent in the same transaction, whatever a later check decides. A signature can never sit unspent in a refused transaction, public on chain, waiting for the state to change (a lock reopening, a payee maturing, a mandate still in force) so that someone else can replay it later.

1. `register_pq_key`: alg must be supported (`-25`), 2 ≤ height ≤ 20 (`-4`), the root never registered before by anyone (`-24`), recovery delay ≥ 60 s, the PoP must verify at leaf 0 over the network-bound PoP digest (`-26`). `next_leaf` starts at 1.
2. **The last leaf (`2^h − 1`) is reserved** for `rotate` and `cancel_recovery`. A release, mandate or revoke can never spend it (`-10` / `-11`), so a key can always be rotated and an open lock can never freeze behind an exhausted key.
3. `lock` (payable, amount > 0) requires a registered key; it records owner, amount, payable_ref, time.
4. `release` / `attempt_release`, **in this order**:
   1. lock exists (`-45`) → owner has a key (`-5`) → a spendable leaf is left (`-11`) → leaf not spent (`-9`) → leaf equals `next_leaf` (`-10`) → signature shape (`-12`): refused here, nothing is spent.
   2. **WOTS+ + Merkle verify** over the release digest (`-13`): a bad signature spends nothing.
   3. **The leaf is spent** (`next_leaf += 1`).
   4. Gate: lock open (`-46`) → refund rule (payee = owner needs seller = owner, `-27`) or the VoP gate (book readable `-14`, payee in book `-15`, Bound `-16`, matured `-17`, owner's acknowledgement `-18` for the current version `-20` with verdict Match `-19`).
   5. On a gate refusal the lock stays open and nothing moves, but the transaction does not revert: both `release` and `attempt_release` return `Refused{code, leaf_consumed: true}`, log `Refused{lock_id, sender, code, leaf}` and keep the leaf spent. A refusal before the signature check (steps i and ii) spends nothing: `release` rejects, `attempt_release` logs `Refused{…, leaf: None}`.
   6. On success the lock becomes `Released{seller, payee, leaf, at}`, CCD goes to the payee, and `Released` logs the digest, a proof anchor and the VoP evidence hash.
5. `set_mandate` and `revoke_mandate` follow the same pattern: leaf and signature first, the leaf is spent, then the agent / expiry / active checks. A refusal returns `None` (or `()`), logs `MandateRefused{owner, leaf, code}` and keeps the spent leaf.
6. `rotate` needs the current key's next leaf (the reserved last leaf is allowed) over the rotate digest **and** the committed next key with its PoP; the new root must be unused. The key epoch stays the same.
7. `begin_recovery` (sent by the owner account) reveals the key matching the commitment; `finish_recovery` installs it after `recovery_delay_ms` and bumps the key epoch, which turns every mandate signed under an older epoch red (`-35`); `cancel_recovery` needs a signature from the current key.
8. Views: `view`, `get_key`, `get_lock`, `get_mandate`, `release_digest`, `check`, `impl_info`.

Error codes `-1..-46` are listed in `cpqr-mandate.mjs` (`ERRORS_V11`) and `contracts/cpqr_1_1/src/lib.rs`.

**v1 difference (history module `<13228,0>`):** v1 ran every refusable check before the signature and did not reserve the last leaf. A valid signature refused by a later state check (for example a payee not yet matured) stayed unspent in a public transaction, and a key at its last leaf could not rotate. v1.1 fixes both; v1 is kept unchanged as history. Its lock 0 release bytes are archived at [docs/history/cpqr-v1-release-lock0.hex](history/cpqr-v1-release-lock0.hex).

## 6. Threat model

| Attacker can | CPQR-1 answer |
| --- | --- |
| Forge signatures with a quantum computer (Shor) | No ECC/RSA in the release path; WOTS+/Merkle rest on SHA-256 (Grover leaves ~128-bit security at n = 32) |
| Replay a published release | The leaf is spent (`-9`) and the lock is no longer open (`-46`) |
| Re-aim a published signature at another lock, payee or amount | All are inside the digest: verify fails (`-13`) |
| Pick another leaf | Leaves are strictly sequential (`-9`, `-10`); the last leaf only rotates |
| Replay across vaults, keys or networks | Network id (genesis hash), vault address, owner and root are in every digest |
| Hold a refused, valid signature and replay it once the state changes | A valid signature always consumes its leaf, refused or not |
| Drive the key to its last leaf so open locks freeze | The last leaf is reserved for `rotate`; lost key: time-locked recovery from the committed next key |
| Register someone else's root | PoP at leaf 0 bound to vault + owner; roots are single-use |
| Send funds to an unverified payee with a valid signature | VoP gate: Bound, matured, Match acknowledged by the owner |
| Steal the owner's Ed25519 key | Cannot release: every release needs the PQ key |
| Make the signer reuse a one-time key (crash, retry) | The signer advances and saves `next_leaf` before it returns any signature (write-ahead) |

## 7. Integration guide

```js
import * as cpqr from 'payonce-pq-verify/cpqr-mandate';   // CPQR-1.1

// 1. keyring: current key + committed next key (secret file: mode 600, keep it out of any repo; durable fsync writes)
const kr = cpqr.newKeyring({ height: 10 });
cpqr.saveKeyring('/secure/owner.cpqr11.json', kr);

// 2. registration parameter (PoP with leaf 0, bound to the network) -> cpqr_v1_1.register_pq_key from the owner account
const reg = cpqr.signRegister({ file: '/secure/owner.cpqr11.json', network: 'testnet', contract: '<13231,0>', owner: OWNER, recoveryDelayMs: 7 * 86400000 });

// 3. before signing a release: dry-run attempt_release with a placeholder signature; sign only on -13 (BadSignature)
const probe = cpqr.placeholderRelease({ lockId: 0n, seller, payee, leaf: onChainNextLeaf, height: 10 }); // invokeContract, decodeOutcome(...)
const rel = cpqr.signRelease({ file: '/secure/owner.cpqr11.json', network: 'testnet', contract: '<13231,0>', owner: OWNER,
  lockId: 0n, seller, payee, amountMicro: 100000000n, payableRef, expectLeaf: onChainNextLeaf });  // refuses the reserved last leaf

// 4. anyone can check it offline
cpqr.verifyReleaseV11({ paramHex: rel.param_hex, network: 'testnet', contract: '<13231,0>', owner: OWNER,
  root, seed, height: 10, amountMicro: 100000000n, payableRef });
```

The live API does step 3's dry-run for you: `GET /api/cpqr/digest?lock_id=&seller=&payee=` returns the digest (checked against the contract's `release_digest` view), the dry-run code and `gate_ok`.

CLI: `npx payonce-pq-verify cpqr keygen|register|sign|verify|status`. MCP: run `payonce-pq-mcp` and call `concordium_pq_sign_release` / `concordium_pq_verify_release`. Before signing for the PayOnce vault, the tool cross-checks its digest against the contract's `release_digest` view and the on-chain next leaf.

Signer rules: one key file per owner and vault; never restore an older copy of a key file (it would point at a spent leaf); back up the file (encrypted, off the machine) after each rotation or recovery; the SDK writes the advanced leaf durably (fsync) before it returns any signature; the last leaf (`2^h − 1`) is reserved for `rotate` (the SDK and the contract both refuse to spend it elsewhere). Before signing a release, dry-run it (`invokeContract` on `attempt_release`) with a placeholder signature for the same lock, seller, payee and leaf, and sign only when the answer is `-13`: that code means every other check already passes. In v1.1 a valid signature spends its leaf even when the gate refuses, so a refused real signature is never left replayable; the dry-run is there so the leaf is not wasted.

## 8. Test vectors

The WOTS+ / Merkle vectors below are unchanged in v1.1 (the digests shown are the v1 forms). The v1.1 cross-implementation vector ([`cpqr-mandate.vector.json`](../packages/payonce-pq-verify/test/cpqr-mandate.vector.json): contract `<2,0>`, test network id `7e…7e`) covers register, mandate, intent, revoke, release and rotate; its release digest is `9dd07ced068a5170958dcac4b57a6b752b719f6667d126a76414290d7323e7d8`.

TEST KEY, public on purpose: `sk_seed = 11…11`, `seed = 22…22`, h = 3, vault `<13300,0>`, owner `42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB`, seller = payee `3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue`, lock 7, leaf 5, 10000 µCCD, payable_ref `ab…ab`.

| Value | Hex |
| --- | --- |
| `adrs(0,5,2,3)` | `00000000000000050000000200000003` |
| `sk_0(leaf 5)` | `4cde6e10a71f774d03924f57062b8e086536886e24628873b0eea5b7327bb896` |
| `F(seed, adrs(0,5,0,0), sk_0)` | `728bb579191cdffb7d66edd42c50715d4c1ce81b31f84d86afa90539b48bcaa9` |
| `pk_0(leaf 5)` | `6613f0f71154b02b2fb5ddb8e1f03e4b81cd9351c5505aec26e4f48247c805d2` |
| `leaf_hash(5)` | `cd227072669777e1b5bb229008c85179f969f63585035434a754c6b51b6362bb` |
| root | `7c49c7433243d57ac559ee8cb66349814554b5f6f606a650ad8acccf5fd2b3d2` |
| PoP digest (alg 1) | `64e624de5ed6344e2469de79dfd556ff346ac5cf54c0576d9579a49ca0385aa1` |
| release digest | `08ba119e56b3ab901064cd25c197cdbdbd628fa97fe68e8c48dcfc545fb27d2a` |
| digits(release digest) | `0,8,11,10,1,1,9,14,5,6,11,3,10,11,9,0,1,0,6,4,12,13,2,5,12,1,9,7,12,13,11,13,11,13,6,2,8,15,10,9,7,15,14,6,8,14,8,12,4,8,13,12,15,12,5,4,5,15,11,2,7,13,2,10,1,11,2` |
| auth path (leaf 5) | `beda7102…89f3a4`, `72924c82…d675d8`, `5b35869c…3c473f` |
| rotate digest (leaf 6 → root `cd…cd`, seed `ef…ef`, h 10) | `f0dc95a34ebba622ce8fb7193cba48c38608efade6779030349ef3a4b505d487` |

The full signature, auth path, `ReleaseParam` (2,324 bytes) and `RegisterParam` (2,314 bytes) are in the vector file.

## 9. Cost

Measured with `concordium-smart-contract-testing` (same energy accounting as the chain) and on testnet.

| Operation | Energy (NRG) |
| --- | --- |
| WOTS+ h=10 verify alone | 4,348 – 4,956 |
| Lamport-SHA256 h=10 verify (rejected alternative, 16.8 KB parameter) | 19,671 |
| Full `release` on testnet (VoP cross-calls + verify + transfer), tx total | **6,866** ([`a8a08d8b…`](https://ccdexplorer.io/testnet/transaction/a8a08d8b6a02e91c6ce3704aafb3b8e3905728e73722fc91763de648f82c7a28)) |
| `register_pq_key` with PoP | 5,248 |
| v1.1 full `release` on testnet, tx total | **7,660** ([`0b59b6f0…`](https://ccdexplorer.io/testnet/transaction/0b59b6f08ad5df7af621e76ae02b7a24c0a2f58bb62b4246fd9f841fedc045cb)) |
| v1.1 `register_pq_key` (PoP + next-key commitment) | 5,602 |
| v1.1 `rotate` (two signatures) | 9,518 |
| v1.1 `set_mandate` / `revoke_mandate` | 6,606 – 6,838 / 5,577 |
| v1.1 `begin_recovery` / `cancel_recovery` / `finish_recovery` | 1,626 / 5,335 / 5,776 |

**A release costs about €0.15** in v1.1 (7,660 NRG; v1: about €0.14 at 6,866 NRG), estimate: NRG at the chain's energy price of €1 per 50,000 NRG (`euroPerEnergy = 1/50000`, read from the chain parameters on 4 Dec 2026), the v1.1 release is the same as about 15 simple transfers (501 NRG, about €0.01 each). Concordium prices energy in EUR and converts to CCD with the on-chain exchange rate, so the CCD amount moves with the CCD price while the EUR cost stays put. `register_pq_key` is about €0.10 (5,248 NRG).

## 10. Production path: Protocol-Level Locks

The reference vault holds CCD only because it is a testnet challenge. Production does not put funds in a CPQR contract:

* Concordium's Protocol-Level Locks (PLLs) hold **PLTs, not CCD**: Simple locks are scheduled for January 2027 and Enhanced locks for March 2027, where a smart contract outputs a true or false value that decides the release.
* Migration: the funds sit in a PLL on a PLT such as EUDemo (or EURQ), and the CPQR check (registered PQ key, one-time leaf, VoP Match on the payee, exact amount and reference) is that Enhanced-lock contract. It keeps no balance; it answers true or false.
* What carries over unchanged: the key format, digests (§4), leaf rules (§5) and the VoP gate. What goes away: the contract-held balance and the `lock` / `refund` entrypoints.

Until PLLs ship, nothing here is claimed as chain-enforced except a payment that actually executes through a contract.

## 11. The PQ Agent Mandate (non-custodial, v1.1)

`contracts/cpqr_1_1` (module `cpqr_v1_1`, the same module as the reference vault) applies the same verdict to an AI agent's spending. The verified human behind the agent signs **one** mandate twice: the Ed25519 signature of the owner's own identity-backed account (the contract requires the owner to send it) and a CPQR-1 post-quantum signature. Fields: per-payment cap, total cap, expiry, allowed payee accounts (each must hold a VoP Match), owner, agent account and the agent's Agent Registry token id; only hashes and accounts are stored, no personal data. The contract never holds funds.

| Path | What the chain enforces |
| --- | --- |
| `pay` (CCD) | Everything: the agent pays from its own account, the contract forwards in the same transaction on green and rejects on red; nothing stays in the contract. |
| `authorize` (x402, PLT transfers) | The decision is recorded on chain (green consumes budget, red is logged with its code). Enforcement is the agent's small balance plus the sponsor / relayer refusing to co-sign without a green verdict, until Protocol-Level Locks ship. |

Revocation is one post-quantum signed transaction by the owner and takes effect on the next decision. A committed next key allows planned rotation and a time-locked emergency recovery that bumps the key epoch and voids every mandate signed under the old key. An optional ML-DSA-65 (FIPS 204) co-signature can be attached to the mandate; the contract only anchors its hash, and ML-DSA **verification happens off chain** (SDK / MCP against a pinned key).

## 12. Standards this builds on

| Standard | Link | Used for |
| --- | --- | --- |
| RFC 8391, XMSS: eXtended Merkle Signature Scheme | [rfc-editor.org/rfc/rfc8391](https://www.rfc-editor.org/rfc/rfc8391) | WOTS+ one-time signatures under a Merkle tree; stateful, strictly sequential leaf use |
| NIST FIPS 205, SLH-DSA (SPHINCS+) | [csrc.nist.gov/pubs/fips/205/final](https://csrc.nist.gov/pubs/fips/205/final) | Seeded tweakable hash with typed addresses; WOTS+ chain and checksum layout (w = 16, len = 67 at n = 32) |
| NIST FIPS 180-4, SHA-256 | [csrc.nist.gov/pubs/fips/180-4/upd1/final](https://csrc.nist.gov/pubs/fips/180-4/upd1/final) | The only hash function in the release path |
| NIST SP 800-208, stateful hash-based signatures | [csrc.nist.gov/pubs/sp/800/208/final](https://csrc.nist.gov/pubs/sp/800/208/final) | Signer state handling: never reuse a one-time key, advance state before releasing a signature |

**What CPQR-1 adds:** the release is gated on a Verification-of-Payee Match in the same transaction, only hash-based keys are used, key registration carries a proof of possession, rotation is signed by the old and the new key, and it runs today on Concordium with a verifiable build.
