# Mainnet and testnet: where each part lives

**Live on Concordium mainnet and testnet.** PayOnce has a live agent, a live payee book, a live co-signer check and an anchored post-quantum history root on Concordium mainnet, a test payment from a separate account that paid invoice #2 on the mainnet book, and the full payment flow on Concordium testnet. One switch (site header, app sidebar, `?network=` on every API route) changes the network; every mainnet artefact is labelled mainnet. As of 9 Dec 2026, 20:30 Cairo.

**Production path for fees.** Mainnet payments use sponsored transactions, as on testnet: the sponsor co-signs the network fee, so the payer pays only the invoice amount. The mainnet history anchors already work this way (sender cost 0 CCD).

## 1. State

| # | Item | Mainnet | Testnet |
| --- | --- | --- | --- |
| 1 | Official Agent Registry | CIS-8004 `<10082,0>`, CIS-8 `<10081,0>`, module `0e574737…a7d3eb` | CIS-8004 `<12802,0>`, CIS-8 `<12801,0>` |
| 2 | PayOnce agent | **#5729 Active**, badge `Mf22qL3p1w4rvzDsegvv7`, registration [`40dab066…`](https://ccdexplorer.io/mainnet/transaction/40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9), card pin [`ff00d057…`](https://ccdexplorer.io/mainnet/transaction/ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5) (card sha256 equals the on-chain metadata hash) | #1476, #1488, #1506, #1554, #1714, #1553 |
| 3 | Badge | `badge_valid: true`, no issues, every boolean check true (Concordium's hosted badge check) | valid for the service agents ([/audit](https://payonce-tau.vercel.app/audit)) |
| 4 | Payee book v3 | **`<10115,0>`**, module `8641046e…` (the testnet verified module), init: registry `<10082,0>`, reservation 3600 s, cooling-off 60 s | `<13172,0>` (live), `<13173,0>` (demo) |
| 5 | Book transactions | deploy [`a450ab3a…`](https://ccdexplorer.io/mainnet/transaction/a450ab3a27769ece52fa81a3fd4f4fd2dcdbef7024a53f73b81912cbd5172751) · init [`843b40ae…`](https://ccdexplorer.io/mainnet/transaction/843b40ae2aa3432d3bf63cbdc7ca8676b4cd75890dfaaeb3dd42bf5352686ade) · payee binding [`c98aeebf…`](https://ccdexplorer.io/mainnet/transaction/c98aeebfc93314b7507399a0f93788096299b003f9af43271535a7495f3c7d9d) · invoice #1, 0.01 CCD [`291fb547…`](https://ccdexplorer.io/mainnet/transaction/291fb5472e6a7aaabd10c2fb21b5932a93d6b7c63b47c287175be03448cf1b6a) · payer acknowledge_payee [`cbb9ff9e…`](https://ccdexplorer.io/mainnet/transaction/cbb9ff9e667e8a33f5dd8a250a995030223031ed945a357eb41e1681bad09e60) · invoice #2 paid, test payment from a separate account [`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3) | [attack run](https://ccdexplorer.io/testnet/transaction/550cc4f64b452219c5ffbbd689ab7c5ec6de93b7f95b2a042d8b31cd2b80efdf), receipts at [/api/pq/receipts](https://payonce-api-n98a.onrender.com/api/pq/receipts) |
| 6 | Payee binding | Bound by the seller's own signature; payee record [`docs/mainnet/payee_record_3zs9.json`](mainnet/payee_record_3zs9.json) (sha256 `b617e0a8…`); invoice [`docs/mainnet/invoice_1.txt`](mainnet/invoice_1.txt) (sha256 `f65d8ded…`) | devmo (Test IDP (Business)) bound and paid |
| 7 | Payee check | Live: `GET /api/vop/check?network=mainnet&payee=…&name=…`, `npx payonce-check-payee --network mainnet`; reads the identity provider from a mainnet node | Full check: payee book, name proof, cooling-off, acknowledgment |
| 8 | Co-signer | `GET /api/mainnet/pay/check?payer=…`: agent #5729 Active and owned by the seller on `<10082,0>`, payee Bound and mature, payable open, `pay_ccd` simulated at the last finalized block; refuses before anything is signed | PVOCS1 approvals with the registry reads inside; `npx payonce-pq-verify cosign` |
| 9 | Post-quantum history | Root 31 anchored on mainnet (cut after the mainnet test payment; earlier roots 20 and 14 stay listed): [`fefb4014…`](https://ccdexplorer.io/mainnet/transaction/fefb401461ca9a781c6dd49faabe0cead68742a444ffa4a516c7fbfcdf36316d), `payonce.pq_history_root` on agent #5729; `npx payonce-pq-verify history --network mainnet` 8/8 | signed roots, each anchored on testnet; `npx payonce-pq-verify history` |
| 10 | Business identity providers | mainnet `[3]` (Global FinReg) | `[2, 4]` (Test IDP (Business)) |
| 11 | Custody | Nothing holds funds: `pay_ccd` forwards the amount in the same transaction; the contract balance is read live and is 0 CCD (`GET /api/mainnet/book`) | same |
| 12 | Euro token | n/a | EUDemo PLT: reserve, transfer, confirm ([EUDEMO.md](EUDEMO.md)) |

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
