# Mainnet readiness checklist

What exists on Concordium mainnet for PayOnce, what is checked live, and what waits for funding. Testnet stays the default everywhere; every mainnet artefact is labelled mainnet. As of 9 Dec 2026, 09:05 Cairo (07:05 UTC).

## 1. State

| # | Item | State | Evidence | Re-check |
| --- | --- | --- | --- | --- |
| 1 | Official Agent Registry on mainnet | Live | CIS-8004 `<10082,0>`, CIS-8 `<10081,0>`, module `0e574737…a7d3eb` | `GET /api/mainnet` → `registry` |
| 2 | PayOnce agent **#5729** | **Active** on `<10082,0>` | Registration tx [`40dab066…`](https://ccdexplorer.io/mainnet/transaction/40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9), badge `Mf22qL3p1w4rvzDsegvv7` | badge check below |
| 3 | Agent card pinned and matching | Done | Card pin tx [`ff00d057…`](https://ccdexplorer.io/mainnet/transaction/ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5); card sha256 `efd7e64a…16af52` equals the on-chain metadata hash | badge check below |
| 4 | Badge | `badge_valid: true`, no issues, every boolean check true | Concordium's hosted badge check | `curl https://agent-registry-mcp.concordium.com/v1/badge-check/Mf22qL3p1w4rvzDsegvv7` |
| 5 | Owner account | Mainnet account `3zs9ScKa…ub9jo`; every mainnet account is backed by an identity provider credential. No company identity is claimed | the same badge check, `owner_matches: true` | `GET /api/mainnet` → `payonce_agent.owner` |
| 6 | Read-only identity check on mainnet | Live; returns identity facts and never a payable Match | `GET /api/vop/check?network=mainnet&payee=…&name=…`; live reads for a business (provider 3) and a person | `GET /api/mainnet` → `live_reads` |
| 7 | Per-network identity providers | Testnet `[2, 4]`, mainnet `[3]` for business | `GET /api/vop/config` → `business_identity_providers` | same |
| 8 | Funding of the owner account | **0 CCD**, account nonce 3 | Wallet proxy balance read; the registry's sponsor paid the registration, so #5729 cost 0 CCD | command below |
| 9 | Mainnet payee book v3 | **Not deployed.** Needs about 1,100 to 1,300 CCD for module deploy and init; exact figure from the dry run | `GET /api/mainnet` shows no book | command below |
| 10 | Verified build for the mainnet module | Run `scripts/verifiable-build.sh` and `cargo concordium verify-build`; the module is called verified only when both pass | [VERIFIABLE_BUILD.md](VERIFIABLE_BUILD.md) | script output |
| 11 | Mainnet payment | **None exists.** The first one is a single sponsored payment of 0.01 CCD with a post-quantum signed record and receipt, sent once the book is deployed | none yet | explorer search of the owner account |
| 12 | Mainnet sponsor account | Not funded | none | `GET /api/relay/config` shows the testnet sponsor only |
| 13 | Anything that holds funds on mainnet | **Not part of the plan.** No vault, no escrow contract | n/a | n/a |
| 14 | Euro token on mainnet | Not used. EUDemo on testnet is the token evidence ([EUDEMO.md](EUDEMO.md)) | n/a | n/a |

## 2. Order of work (cheapest first)

| Tier | Step | Cost | Condition |
| --- | --- | --- | --- |
| 0 | Read-only checks and this checklist | 0 CCD | Done |
| 1 | Key anchor and one ledger-head anchor from the mainnet owner account | a few tens of CCD (one anchor is 4.76 CCD) | Owner account funded |
| 2 | Payee book v3 from the verified build | about 1,100 to 1,300 CCD | Verified build passes; funding route approved by the owner of the project |
| 3 | One sponsored 0.01 CCD payment with a record | 23.59 CCD sponsor energy plus 20.71 CCD invoice registration, plus 0.01 CCD | Tier 2 finalized |

Rules for every mainnet step: one submission per operation; an operation with unknown status is never resubmitted; amounts stay tiny; the signing material never appears in a log, file or page; each step is logged with its tx hash.

## 3. Live re-check (copy and run)

```bash
A=https://payonce-api-n98a.onrender.com
OWNER=3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo
echo "agent:    $(curl -s $A/api/mainnet | jq -r '.payonce_agent | "#\(.token_id) \(.status) \(.registry)"')"
echo "badge:    $(curl -s https://agent-registry-mcp.concordium.com/v1/badge-check/Mf22qL3p1w4rvzDsegvv7 | jq -r '"valid=\(.badge_valid) issues=\(.issues|length)"')"
echo "balance:  $(curl -s https://wallet-proxy.mainnet.concordium.software/v0/accBalance/$OWNER | jq -r '"\(.finalizedBalance.accountAmount) microCCD, nonce \(.finalizedBalance.accountNonce)"')"
echo "payments: $(curl -s "https://wallet-proxy.mainnet.concordium.software/v1/accTransactions/$OWNER?limit=20&order=descending" | jq -r '[.transactions[] | select(.details.type != "update")] | length') non-update transactions"
```

Reading on 9 Dec 2026, 09:05 Cairo: `#5729 Active <10082,0>`, `valid=true issues=0`, `0 microCCD, nonce 3`, `0 non-update transactions`.
