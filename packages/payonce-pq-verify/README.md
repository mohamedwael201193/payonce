# payonce-pq-verify

The verifier for the **PayOnce PQ Bridge**, an application-level post-quantum attestation layer for Concordium. It runs until Concordium's own PQC Attestation Layer ships (roadmap: January 2027).

All cryptography runs on your machine, so you don't have to trust PayOnce's server. The network is used only to fetch PayOnce's public data and to read Concordium testnet through the public wallet-proxy.

**What it does NOT do.** It does not replace Concordium's Ed25519 transaction signatures or consensus, so a payment is not quantum-safe. What the Bridge adds:
- PQ-signed records, anchored on chain, for payee bindings, payments and the verdict-ledger head.
- Agent-side enforcement: an agent can refuse to pay a payee that has no valid PQ attestation.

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

Both key fingerprints are anchored on Concordium testnet in one registerData tx: `PVOK1 + sha256(ML-DSA pk) + sha256(SLH-DSA pk)`, tx `498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984`.

- ML-DSA-65 (FIPS 204): `f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985`
- SLH-DSA-SHA2-128f (FIPS 205): `3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759`

Formats and the migration path to the native layer are in [PQ_SPEC.md](https://github.com/mohamedwael201193/payonce/blob/main/PQ_SPEC.md). Testnet only. Apache-2.0.
