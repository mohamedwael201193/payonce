# Verify PayOnce yourself (v3, Verification of Payee)

Concordium **testnet** only (genesis `4221332d34e1694168c2a0c0b3fd0f273809612cb13d000d5c2e00e85f50f796`). Every claim has a command or a hash. Needs Node 22+.
No keys, no trust in us: the commands read public nodes, the public registry and our public API, and the ones that matter re-derive the answer from the chain.
The older v1/v2 guide is [docs/VERIFY_LEGACY_V2.md](docs/VERIFY_LEGACY_V2.md) (v2 `<13150,0>` is superseded and is not a verified build).

```sh
git clone https://github.com/mohamedwael201193/payonce && cd payonce
(cd backend && npm ci) && (cd api && npm ci)
```

## 0. Everything at once: 30 live claims (HTTP only)

```sh
node tools/census/check-live.mjs          # exit 0 only if every claim passes; add --json for a machine-readable record
```

Each line is `PASS`/`FAIL`, a claim and the evidence it read. It covers: app and API up (L1-L2); v3 `<13172,0>` and the four verdicts (L3-L5); a finalized payment and a chain refusal (L6-L7);
the 18+ anchors (L8); the 4 badges (L9, L16); stats and census (L10-L13); npm and the official MCP Registry (L14-L15); the receipt ledger (L17); x402 sales (L18-L19);
A2A (L20-L21); signed approvals (L22); the red team and the false-green benchmark (L23-L24); the spend mandate and the two-way gate (L25-L28); the standalone Action (L29); the CI test count (L30).
It only needs HTTPS, so it runs where gRPC is blocked. The public wallet-proxy and registry sometimes answer 429 or 5xx: run it again.

## 1. The contract: payee book v3 on a verifiable build

| What | Value |
|---|---|
| Module | [`8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946`](https://ccdexplorer.io/testnet/module/8641046eb939a5693731b6d79b227a1a4b356d8cf10308baabca0a93a16b3946) (CCDExplorer: Verified) |
| Live payee book | [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0), cooling-off **600 s** (a production book would be 24 h or more, set at init) |
| Demo book | [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0), cooling-off **90 s** so a visitor can watch it mature; same module |
| Registry the books cross-check | official CIS-8004 `<12802,0>` |
| Superseded | v2 `<13150,0>`, v1 `<13149,0>` (not used by VoP) |

```sh
cd api && node scripts/verify-module.mjs
# 1. sha256(committed versioned module) == 8641046e...
# 2. the module the testnet node serves for that reference is byte-identical to the committed file
# 3. both books <13172,0> and <13173,0> run that module reference     -> last line "VERIFIED: committed source build == module on chain == module both v3 books run"
```

Source == deployed, in CI on every push: `verify-v3-module` (archive == `src/`, hash == ref, node bytes == file, both books) and `verify-v3-build`
(`cargo concordium verify-build` rebuilds the committed archive in Concordium's pinned image). By hand:

```sh
cd contracts/payable_registry_v3
cargo concordium verify-build --module verifiable/payable_registry_v3.wasm.v1 --source verifiable/payable_registry_v3.wasm.v1.tar
```

Tests of the contract (101, incl. the property tests): `cargo concordium test` in `contracts/payable_registry_v3`; CI runs them and publishes the number (section 6).
What the chain enforces, and what it does not: it enforces the payee's signature, the cooling-off, the payee version and pay-once. **It does not verify the name proof.**

## 2. The verdict (Verification of Payee)

```sh
npx payonce-check-payee 4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin --name "Nour Design Studio"   # exit 0 match, 2 close match, 3 no match, 4 not possible
curl -s "https://payonce-api-n98a.onrender.com/api/vop/check?seller=3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr&payee=42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB&name=Totally%20Unrelated%20Corp"
# never MATCH for a name nothing stands behind; every answer carries an evidence_hash (sha256 of the facts used)
curl -s "https://payonce-api-n98a.onrender.com/api/vop/config"      # contract <13172,0>, module ref, cooling-off, the four verdicts, reject codes -28..-36
curl -s "https://payonce-api-n98a.onrender.com/api/vop/payee?seller=<seller>&payee=<payee>"   # the raw payee-book record the verdict was derived from
```

A company Match uses a **business** identity. Live example: devmo (Test IDP (Business), provider 2, EG) is bound as its own payee on the live book `<13172,0>` ([`1946b8c3…`](https://ccdexplorer.io/testnet/transaction/1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3)), and `GET /api/vop/check?seller=3vfVqd…&payee=3vfVqd…&name=devmo` answers MATCH, payable, `standin: false`, `identity_kind: business`. An account with no name proof answers `UNVERIFIED` ("not possible"). `network=mainnet` is a read-only identity check.

The testnet business-identity path is **Test IDP (Business)** (provider 2). Concordium's team (Andy | Concordium, Discord, 3 Dec 2026, 17:38 Cairo) pointed testers to it: "We also now have Test IDP (Business) available on testnet, where you can enter any details you want and issue a fake company ID." In the Concordium wallet choose Test IDP (Business), enter company details, create an account from that identity, then prove the name at `/claim`. PayOnce does not use Global FinReg on testnet. A live example is agent **#1714**, owned by devmo (`3vfVqd…`, Test IDP (Business)); `GET /api/check-payee?payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&legal_name=devmo` is a MATCH, `identity_kind: business`.
Re-run the benchmark and the red team yourself:

```sh
curl -s "https://payonce-api-n98a.onrender.com/api/proof/attacks?fresh=1"    # 30/30 attacks refused with the expected code, 18 distinct on-chain codes (-2 ... -36), node dry runs
curl -s "https://payonce-api-n98a.onrender.com/api/proof/false-green"        # 0 false MATCH, 0 false payable in 1,011 impostor checks (seed 20261128); cases: docs/proof/false-green-seed-20261128.json
```

## 3. Receipts: the verdict ledger and its anchors

Every verdict is a hash-chained receipt; the head is anchored on chain with registerData `PVOH1` (and after each signed approval).

```sh
curl -s "https://payonce-api-n98a.onrender.com/api/vop/ledger/verify"   # {"ok":true,...}: the chain recomputes and every anchor reads back finalized and equal
```

A wallet-signed approval of a close match (`/api/approvals/request` then `/verify`) is checked against the account's own keys on chain and written into the same ledger.

## 4. Identity: four agents with valid badges

The official check (note the path is `check-badge`; expect `"badge_valid":true`, `"issues":[]` and 15 checks each):

```sh
for t in JyP9XawpXHMjTN5ocrA5a JyP9Y9nGU4KaM7DBDXRgm JyP9Xp5bhbLsQrw7yTyph JyP9UE8M6sTcxSaorAr8W; do
  curl -s "https://agent-registry-mcp.concordium.com/v1/check-badge/$t?network=testnet" | grep -o '"badge_valid":[a-z]*'
done
```

| Agent | Token | Address |
|---|---|---|
| Seller 1 | 1476 | `JyP9XawpXHMjTN5ocrA5a` |
| Seller 2 | 1506 | `JyP9Y9nGU4KaM7DBDXRgm` |
| Buyer agent | 1488 | `JyP9Xp5bhbLsQrw7yTyph` |
| check_payee agent | 1554 | `JyP9UE8M6sTcxSaorAr8W` |

Cards: `https://payonce-tau.vercel.app/.well-known/registry/*.v4.json` (and `payonce-check-payee.v2.json`); evidence: [docs/evidence/registry-badge-check.json](docs/evidence/registry-badge-check.json), [docs/REGISTRY.md](docs/REGISTRY.md).
Packages: `npm view payonce-check-payee version`, `npm view payonce-mcp version` (0.1.2); MCP Registry: `curl -s "https://registry.modelcontextprotocol.io/v0/servers?search=payonce"`.

## 5. x402: PayOnce sells a check, and verifies the buyer first

```sh
curl -si "https://payonce-api-n98a.onrender.com/api/x402/check-payee?payee=4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin&name=Nour"      # 402, header PAYMENT-REQUIRED: 0.01 CCD, fee sponsored (open route)
curl -si "https://payonce-api-n98a.onrender.com/api/x402/agent-check-payee?payee=4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin&name=Nour"  # 402 + buyerGate {mode: required, headers: X-Buyer-Agent, X-Buyer-Mandate}
curl -s  "https://payonce-api-n98a.onrender.com/api/x402/sales"      # every sale with its tx hash (and buyer_verified / buyer_mandate on gated ones)
```

**The two-way gate (Concordium workshop pattern: the merchant verifies the buyer).** On `/api/x402/agent-check-payee` the seller, *before settling*, requires that the paying account is a registry agent
(exists, Active, owner, MCP agent-of, `agentWallet == payer`, valid badge, all `ok`, none `not_run`) and presents a **signed spend mandate** that it re-verifies. The payer is known cryptographically from the signed payment.
A refused buyer gets `403 buyer_not_verified` and nothing is charged. The open route runs the same gate in `optional` mode (still sells, reports `verified:false`).

**The spend mandate** (reference buyer agent #1488, account `4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs`):

| What | Value |
|---|---|
| Mandate (sha256 of the signed text) | `c5b495352d03b1035d832e1ce2e9616ddd1a7e53fb1fd4c4ad965c473bd2bd7a` |
| Caps | 0.1 CCD per purchase, 1 CCD total, expires 2026-12-12 (12:44 UTC) |
| Signature | the buyer account's own key signs the text (`signMessage`) |
| Anchor | [`20532cf4…828a68`](https://ccdexplorer.io/testnet/transaction/20532cf4ef2ce8416f5c307510ac8893f9eadc1f9039a80d81653e98fa828a68): registerData `"PMD1"` + sha256(text), **sent by the buyer account** |
| Gated sale (verified buyer, mandate recorded) | [`4ab2fc1f…b36f`](https://ccdexplorer.io/testnet/transaction/4ab2fc1f393443ce7260654bbaba8431298f925fdc8f162603899f478492b36f), 0.01 CCD, sponsored fee |

```sh
cd api && node scripts/verify-mandate.mjs          # hash == sha256(text), text == stated caps, signature verifies against the account keys on chain,
                                                    # anchor finalized + sent by that account + carries PMD1+hash, every spend finalized and within the cap
curl -s "https://payonce-api-n98a.onrender.com/api/mandate/c5b495352d03b1035d832e1ce2e9616ddd1a7e53fb1fd4c4ad965c473bd2bd7a/spend"
```
CI runs the same script daily with a public node (`verify-mandate` workflow). The cap is enforced **by the buyer agent before it builds a payment** (and re-checked by the seller before it settles):
the 2 CCD purchase from Oracle Scout is refused with `over_per_purchase_cap` even when a person has approved it. This is a signed, anchored mandate, not a contract: nothing on chain *stops* a leaked buyer key from paying more;
the mandate bounds the agent's own behaviour and lets a merchant refuse a buyer that has no valid mandate.

A2A: `curl -s -X POST https://payonce-api-n98a.onrender.com/a2a -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"message/send","params":{"message":{"kind":"message","role":"user","messageId":"m1","parts":[{"kind":"data","data":{"payee":"4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin","name":"Nour"}}]}}}'`.

## 6. Tests: one number, from CI

```sh
curl -s https://raw.githubusercontent.com/mohamedwael201193/payonce/main/status/tests.json   # total / passing / failing / skipped, per suite, with the commit and the CI run URL
```

The number is parsed from the runners' own summaries (`node --test`, vitest, `cargo concordium test`) in the CI run it names and committed by CI; nobody types it. Skipped tests are listed as skipped, not as passing.

## 7. The standalone GitHub Action

[`mohamedwael201193/payonce-check-payee-action@v1`](https://github.com/mohamedwael201193/payonce-check-payee-action) fails a workflow unless the payee matches the name. Its own self-test runs on every push and daily, against the live API, and asserts the failing paths too.

## 8. Executed baselines and post-quantum receipt co-signatures

```sh
# The same live scenarios through a naive agent, wallet binding, and PayOnce (decision only, nothing is paid)
node api/scripts/baselines.mjs            # -> docs/proof/baselines-<date>.json and baselines-latest.json
# PayOnce's ML-DSA-65 (FIPS 204) co-signature on the verdict-ledger head, and the registerData anchor it signs
node api/scripts/verify-pq.mjs --pin f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985   # key pinned 3 Dec 2026
```

## 9. Post-quantum signed payee records (PVOPQ2)

```sh
# One payment record: re-hash it, verify ML-DSA-65 AND SLH-DSA-SHA2-128f, find it in the hash-chained ledger,
# and re-read the payment and the payee binding from wallet-proxy: both must still sit in the pinned blocks.
node api/scripts/verify-pq-receipt.mjs --tx 15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc \
  --pin-ml f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985 \
  --pin-slh 3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759            # both keys pinned 3 Dec 2026
# Expected: POST-QUANTUM SIGNED RECEIPT OK (13/13)
node api/scripts/verify-pq-receipt.mjs --tx 15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc --q-day    # assume Ed25519 + discrete-log ZK broken: 6 of 11 checks still stand, all pass
node api/scripts/verify-pq-receipt.mjs --tx 15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc --tamper   # edit the payee inside the record: FAILS
```

Signed message: `PVOPQ2|<sha256(canonicalJson(record))>|<ledger seq>|<payment block hash>|<binding block hash>`. Both public keys are pinned on chain (PVOK1); a key change would change both pins and this file. The browser does the same checks at [/app/proof/quantum](https://payonce-tau.vercel.app/app/proof/quantum) (signatures verified client-side with @noble/post-quantum; blocks re-read from wallet-proxy, which allows CORS).

## 10. PayOnce PQ Bridge: key anchor, payee binding, open verifier

The PQ Bridge is an application-level attestation layer. It does **not** replace Concordium's Ed25519 consensus or transaction signatures. It adds PQ-signed, on-chain-anchored attestations for payee bindings, payments and the ledger head. Spec: [PQ_SPEC.md](PQ_SPEC.md).

```sh
# Key anchor: registerData "PVOK1" || sha256(ML-DSA-65 pk) || sha256(SLH-DSA pk), tx 498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984
curl -s https://wallet-proxy.testnet.concordium.com/v0/submissionStatus/498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984
# Payee binding (PVOPB1): devmo bound ML-DSA-65 key d3d2d6c4… with its key AND its wallet; anchor tx ead9f5826cf0ab8b424f2ac2ae52e6b30db521a0d5fb0f608c40eb146d2b9f19
npx -y payonce-pq-verify binding 3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue          # 6/6
npx -y payonce-pq-verify receipt --tx 15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc   # 11/11 (--q-day, --tamper)
npx -y payonce-pq-verify head                                                               # 5/5
# Agent-side enforcement: require_pq=1 makes a payee without a PQ binding not payable
curl -s "https://payonce-api-n98a.onrender.com/api/check-payee?payee=42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB&legal_name=PayOnce%20Labs&require_pq=1"
```

Live claims L36 and L37 in `node tools/census/check-live.mjs` re-check both anchors.

## 11. Cross-chain payee binding (PVOXB1, optional)

```sh
# devmo bound an EVM and a Solana address with BOTH keys (foreign key + Concordium wallet). Keyless re-check: statement, foreign signature (offline), on-chain anchor.
node api/scripts/verify-xchain.mjs 3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue evm      # 4/4, anchor c92fb9522e67a5bae8f96f87db4234a1482ae02d4a9e505d5e457a045a65810d
node api/scripts/verify-xchain.mjs 3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue solana   # 4/4, anchor 52a95f05c795b966bb67f216f697ca1d2d2fe0d537d70b04c1321b770bab81e7
```

Spec: [PQ_SPEC.md](PQ_SPEC.md#optional-cross-chain-payee-address-binding-pvoxb1). Live claim L38 in `check-live`.

## What the keyless verifier checks

- The name proof: the payee's V&A V1 proof of `legalName` + `legalCountry`, checked against the chain by the keyless verifier, which anyone can re-run.
- The v3 contract is a verifiable build (module `8641046e…`, CCDExplorer “Verified”), and CI checks that the committed source archive, the module hash and the bytes on the node match.
- Mainnet: the payee book `<10115,0>` (same module `8641046e…`), agent #5729 on `<10082,0>`, a live identity check, the registry-checked co-signer and the history root anchored on mainnet: `npx payonce-pq-verify history --network mainnet`.
