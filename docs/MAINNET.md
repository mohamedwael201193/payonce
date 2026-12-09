# Mainnet and testnet: where each part lives

**Mainnet identity live, testnet settlement.** PayOnce has a live, valid agent identity on Concordium mainnet and runs every payment on Concordium testnet. Testnet is the default everywhere; every mainnet artefact is labelled mainnet. As of 9 Dec 2026, 09:30 Cairo (07:30 UTC).

## 1. State

| # | Item | State | Evidence | Re-check |
| --- | --- | --- | --- | --- |
| 1 | Official Agent Registry on mainnet | Live | CIS-8004 `<10082,0>`, CIS-8 `<10081,0>`, module `0e574737…a7d3eb` | `GET /api/mainnet` → `registry` |
| 2 | PayOnce agent **#5729** | **Active** on `<10082,0>` | Registration tx [`40dab066…`](https://ccdexplorer.io/mainnet/transaction/40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9), badge `Mf22qL3p1w4rvzDsegvv7` | badge check below |
| 3 | Agent card pinned and matching | Done | Card pin tx [`ff00d057…`](https://ccdexplorer.io/mainnet/transaction/ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5); card sha256 `efd7e64a…16af52` equals the on-chain metadata hash | badge check below |
| 4 | Badge | `badge_valid: true`, no issues, every boolean check true | Concordium's hosted badge check | `curl https://agent-registry-mcp.concordium.com/v1/badge-check/Mf22qL3p1w4rvzDsegvv7` |
| 5 | Owner account | Mainnet account `3zs9ScKa…ub9jo`, backed by an identity provider credential. It owns agent #5729. No company identity is claimed | the same badge check, `owner_matches: true` | `GET /api/mainnet` → `payonce_agent.owner` |
| 6 | Read-only identity check on mainnet | Live; returns identity facts for mainnet accounts and never a payable Match | `GET /api/vop/check?network=mainnet&payee=…&name=…`; live reads for a business (provider 3) and a person | `GET /api/mainnet` → `live_reads` |
| 7 | Per-network identity providers | Testnet `[2, 4]`, mainnet `[3]` for business | `GET /api/vop/config` → `business_identity_providers` | same |
| 8 | Settlement: payee book v3, payments, receipts, sponsored fees | **Testnet.** Payee book `<13172,0>` (v3), EUDemo euro-token rail, x402 sales with a dedicated fee sponsor, post-quantum signed records and receipts | [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md), `GET /api/config`, `GET /api/sponsor` | `GET /api/status` |
| 9 | Mainnet module | Built reproducibly; the module is called verified when `scripts/verifiable-build.sh` and `cargo concordium verify-build` both pass | [VERIFIABLE_BUILD.md](VERIFIABLE_BUILD.md) | script output |
| 10 | Anything that holds funds on mainnet | **Not part of the design.** No vault, no escrow contract; payments forward in the same transaction | n/a | n/a |
| 11 | Euro token | EUDemo on testnet is the token evidence ([EUDEMO.md](EUDEMO.md)) | n/a | n/a |

The split is deliberate: identity is the part that benefits from the public mainnet registry today, and a read-only check proves it without moving money. Settlement runs where the free faucet, the demo euro token and the full test suite are.

## 2. Rules for every network

One submission per operation; an operation with unknown status is never resubmitted; amounts stay tiny; the signing material never appears in a log, file or page; each step is logged with its tx hash.

## 3. Live re-check (copy and run)

```bash
A=https://payonce-api-n98a.onrender.com
echo "agent:    $(curl -s $A/api/mainnet | jq -r '.payonce_agent | "#\(.token_id) \(.status) \(.registry)"')"
echo "badge:    $(curl -s https://agent-registry-mcp.concordium.com/v1/badge-check/Mf22qL3p1w4rvzDsegvv7 | jq -r '"valid=\(.badge_valid) issues=\(.issues|length)"')"
echo "settles:  $(curl -s $A/api/sponsor | jq -r '"\(.network), sponsor \(.sponsor[0:8])…, separate=\(.separate_from_sellers_and_payer)"')"
```

Reading on 9 Dec 2026: `#5729 Active <10082,0>`, `valid=true issues=0`, `testnet, sponsor 3Fue7Dp3…, separate=true`.
