# Concordium mainnet and testnet

PayOnce runs on both networks from one switch. Back to the [README](../README.md).


PayOnce runs on both networks. The site header and the app sidebar carry one **Testnet | Mainnet** switch (remembered, shareable as `?network=mainnet`); every API route takes `?network=`. A mainnet view shows only mainnet data and links to mainnet explorers; a wallet on the other network is refused before anything is signed.

| | **Concordium mainnet** | **Concordium testnet** |
| --- | --- | --- |
| **Payee book (contract)** | v3 book [`<10115,0>`](https://ccdexplorer.io/mainnet/instance/10115/0): the same verifiable module `8641046e…` as testnet, initialised on the mainnet registry; payee bound (version 2) by the seller's own signature with an identity name proof, so a check of its legal name is a **Match**; payable #2 (0.01 CCD) registered and **Paid** by a test payment from a separate account ([`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3)); contract balance 0 CCD | v3 books [`<13172,0>`](https://ccdexplorer.io/testnet/instance/13172/0) (live) and [`<13173,0>`](https://ccdexplorer.io/testnet/instance/13173/0) (demo): source verified on CCDExplorer |
| **Book transactions** | deploy [`a450ab3a…`](https://ccdexplorer.io/mainnet/transaction/a450ab3a27769ece52fa81a3fd4f4fd2dcdbef7024a53f73b81912cbd5172751) · init [`843b40ae…`](https://ccdexplorer.io/mainnet/transaction/843b40ae2aa3432d3bf63cbdc7ca8676b4cd75890dfaaeb3dd42bf5352686ade) · payee binding [`c98aeebf…`](https://ccdexplorer.io/mainnet/transaction/c98aeebfc93314b7507399a0f93788096299b003f9af43271535a7495f3c7d9d) · invoice [`291fb547…`](https://ccdexplorer.io/mainnet/transaction/291fb5472e6a7aaabd10c2fb21b5932a93d6b7c63b47c287175be03448cf1b6a) | full payment history on CCDExplorer; start from the [attack run](https://ccdexplorer.io/testnet/transaction/550cc4f64b452219c5ffbbd689ab7c5ec6de93b7f95b2a042d8b31cd2b80efdf) and the [receipt page](https://payonce-tau.vercel.app/verify/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4) |
| **Registry agent** | PayOnce agent **#5729** Active on the official registry [`<10082,0>`](https://ccdexplorer.io/mainnet/instance/10082/0), valid badge, card pinned: register [`40dab066…`](https://ccdexplorer.io/mainnet/transaction/40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9) · card [`ff00d057…`](https://ccdexplorer.io/mainnet/transaction/ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5) | Agents #1476, #1488, #1506, #1554, #1714, #1553 on [`<12802,0>`](https://ccdexplorer.io/testnet/instance/12802/0), official badges valid ([/audit](https://payonce-tau.vercel.app/audit)) |
| **Payee check** | Live: reads the account's identity provider from a mainnet node and the registry agents it owns · `GET /api/vop/check?network=mainnet` · `npx payonce-check-payee --network mainnet` | Full check: payee book, name proof, cooling-off, buyer acknowledgment · four answers: Match, Close match, No match, Not possible |
| **Co-signer** | Registry-checked: [`/api/mainnet/pay/check?payer=`](https://payonce-api-n98a.onrender.com/api/mainnet/pay/check?payer=3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo) reads agent #5729 on `<10082,0>`, the payee binding and the payable, and dry-runs `pay_ccd` on the last finalized block before anything is signed | PVOCS1 co-signed payments: every approval is an Ed25519 signature over the exact intent, with the registry reads inside it, a leaf in the history tree · `npx payonce-pq-verify cosign` |
| **Post-quantum history** | History root **34** anchored on mainnet in agent #5729's registry entry; it **contains the post-quantum signed record of the mainnet test payment** (ledger seq 30,694, [`/api/pq/receipt/d6055022…`](https://payonce-api-n98a.onrender.com/api/pq/receipt/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3)): [`0dba82f0…`](https://ccdexplorer.io/mainnet/transaction/0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d) · `npx payonce-pq-verify history --network mainnet` 8/8 | **31 signed roots** (9 Dec 2026, 23:15 Cairo; live count at `/api/history/roots`), each anchored on testnet, newest first at [`/api/history/roots`](https://payonce-api-n98a.onrender.com/api/history/roots) · `npx payonce-pq-verify history` |
| **Payments and receipts** | Mainnet book `<10115,0>`: payable #2 **Paid** by a test payment from a separate account, [`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3) (pay_ccd, 0.01 CCD, finalized, success), after the payer's acknowledge_payee [`cbb9ff9e…`](https://ccdexplorer.io/mainnet/transaction/cbb9ff9e667e8a33f5dd8a250a995030223031ed945a357eb41e1681bad09e60); a second pay_ccd on the same invoice is refused by the contract (-5, wrong status) and by the co-signer check | Full payment flow: Match → pay once → PVOPQ2 receipt (ML-DSA-65 + SLH-DSA) pinned to the payment block; sponsored fees; x402; EUDemo token rail |
| **Attacks** | Same contract rules as testnet (module `8641046e…`): payer ≠ seller, acknowledged payee, pay once, no custody | **41/41** live attacks refused with the contract's own code · [run it](https://payonce-tau.vercel.app/app/proof/judges#break-it) |
| **Look and verify** | [/app/mainnet](https://payonce-tau.vercel.app/app/mainnet?network=mainnet) · [`/api/mainnet/book`](https://payonce-api-n98a.onrender.com/api/mainnet/book) · [`/api/history?network=mainnet`](https://payonce-api-n98a.onrender.com/api/history?network=mainnet) | [/app](https://payonce-tau.vercel.app/app) · [/app/proof](https://payonce-tau.vercel.app/app/proof) · `npx payonce-pq-verify all` |

---

## Two networks, one product

| | Mainnet | Testnet |
| --- | --- | --- |
| Switch | Header or sidebar: **Mainnet**; or `?network=mainnet` on any link | **Testnet** (the default) |
| Registry | official CIS-8004 `<10082,0>`, CIS-8 `<10081,0>` | official CIS-8004 `<12802,0>`, CIS-8 `<12801,0>` |
| Business identity provider | Global FinReg (index 3) | Test IDP (Business) (testnet business indexes 2, 4) |
| Payee book | `<10115,0>` | `<13172,0>`, demo `<13173,0>` |
| Explorer links | `ccdexplorer.io/mainnet`, `ccdscan.io` (mainnet) | `ccdexplorer.io/testnet`, `testnet.ccdscan.io` |
| Wallet | must be on mainnet; a testnet wallet is refused before signing | must be on testnet; a mainnet wallet is refused before signing |

Both networks run the same verifiable module (`8641046e…`), so the contract rules are identical: the payer is not the seller, the payee bound itself and waited out the cooling-off, the buyer acknowledged the payee version, a payable is paid once, the amount is forwarded in the same transaction and the contract holds nothing. Mainnet pages never show a testnet transaction; testnet pages never show a mainnet one.

```sh
A=https://payonce-api-n98a.onrender.com
curl -s "$A/api/network?network=mainnet"                        # both networks: registries, genesis hashes, books, explorers, routes
curl -s "$A/api/mainnet/book"                                   # <10115,0>: payee Bound v2 (identity name proof), payable #2, agent #5729 Active, contract balance 0
curl -s "$A/api/mainnet/pay/check?payer=<mainnet account>"      # co-signer checks, read-only: registry + book reads + pay_ccd dry run
curl -s "$A/api/history?network=mainnet"                        # the history root written on mainnet, read back from the registry now
curl -s "$A/api/vop/check?network=mainnet&payee=<account>&name=<name>"
npx payonce-pq-verify history --network mainnet                 # OK (8/8): mainnet tx, registry value now, signed root, ML-DSA-65 + SLH-DSA
npx payonce-check-payee --network mainnet <account> "<name>"
```
