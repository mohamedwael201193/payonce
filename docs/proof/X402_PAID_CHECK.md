# Live paid x402 check_payee: run 1 (4 Dec 2026, 01:30 Cairo)

One real, tiny, testnet-only purchase of PayOnce's own paid check, end to end. The buyer is the PayOnce reference buyer agent (badged agent #1488, `4MvdME…`); the seller is PayOnce's agents-only endpoint, which verifies the buyer (registry agent + signed, anchored spend mandate) before it settles.

| Item | Value |
| --- | --- |
| Seller | `GET https://payonce-api-n98a.onrender.com/api/x402/agent-check-payee?payee=4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin&name=Nour%20Design%20Studio` |
| Price | 0.01 testnet CCD (10000 microCCD), fee sponsored by PayOnce (`42jaZZ…`; sponsor fee 5,314,322 microCCD) |
| Buyer checked the seller's payTo first | MATCH, payable true, for the seller's payTo `42jaZZ…` and the name "PayOnce Labs"; a person approved this one payment (`approved: true`) |
| Spend mandate | `c5b495352d03b1035d832e1ce2e9616ddd1a7e53fb1fd4c4ad965c473bd2bd7a` |
| Settlement tx | [`d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61`](https://ccdexplorer.io/testnet/transaction/d7899b4f48f9b9509dcfe2fb3cc96f442e5811dbba45a7f88a6e7a4bbc4c0b61) |
| On chain (wallet-proxy) | finalized, outcome success, 10000 microCCD, `4MvdME…` → `42jaZZ…`, block `66bd91e5f4cb8525a3dcd47663e8c6b006dfdf4671e3d6ca131f141bbc89ab62` |
| Delivered | HTTP 200, the paid check_payee answer for the queried payee: **UNVERIFIED** (personal identity provider 0, no name proof, payee book NotBound) |

Run 1 facts: the buyer checked the **seller's payTo** (`42jaZZ…`, name "PayOnce Labs") and got MATCH. The product it bought is a check of the account named in the seller URL (`4gedLU…` against "Nour Design Studio"), and that check answered UNVERIFIED (personal identity provider 0, no name proof, payee book NotBound).

## Run 2

The agents-only seller's payTo is set to devmo (`3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue`), a Test IDP (Business) identity (provider 2), bound as its own payee on the live book `<13172,0>` by its own `propose_payee` ([`1946b8c3…`](https://ccdexplorer.io/testnet/transaction/1946b8c31ed7cc3eec006cbcf125d708af255f5335fab4c21d087feb58c351f3), finalized, success). The seller URL names the same payee and legal name (`payee=3vfVqd…&name=devmo`), so the delivered check is the check of devmo.

Run 2, 4 Dec 2026 03:10 Cairo: `POST /api/x402/buy` `{ "seller_id": "payonce-agents", "name": "devmo" }`, no `approved: true`.

| Item | Value |
| --- | --- |
| Seller payTo | `3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue` (devmo), price 0.01 testnet CCD |
| Buyer checked the seller's payTo first | **MATCH**, payable true, verified name "devmo", identity kind business, standin false; decision `pay`, approved by a person: false |
| Settlement tx | [`e0af30e15bc128ca2ffee14c4c35eb2e6e2206669c42db7d20a1ad32c54cb51f`](https://ccdexplorer.io/testnet/transaction/e0af30e15bc128ca2ffee14c4c35eb2e6e2206669c42db7d20a1ad32c54cb51f) |
| On chain (node, via the hosted gRPC-web relay) | finalized, transfer 10000 microCCD, `4MvdME…` → `3vfVqd…`, block `86e9b8cbe59acf06320ecb5173215c84671553cbc63821dbf3ba880228bf28ca` |
| Seller HTTP answer to the buy | 402 `Payment not settled: finalization_failed: Received HTTP status code 429` (the facilitator's own finalization wait was rate-limited after it had submitted the payment) |

The payment is on chain and finalized. The seller's answer did not carry it because the facilitator reported its rate-limited wait. The seller now reads a submitted payment back from the chain and delivers when that transaction is a finalized transfer of the price from the buyer to payTo, and `GET /api/x402/delivery?tx=<hash>&payee=3vfVqd…&name=devmo` returns the delivered check for a confirmed payment. The payment is submitted once; nothing is resent.

Delivered check for run 2, from the hosted API (one delivery per payment; a repeat read returns the same recorded delivery): `GET /api/x402/delivery?tx=e0af30e1…&payee=3vfVqd…&name=devmo` → HTTP 200, `delivered: true`, verdict **MATCH**, payable true, verified name "devmo", identity kind business, evidence hash `4469f1c0…` (the same evidence hash the buyer's pre-payment check recorded). Response: [`x402-paid-check-run2-delivery-20261204.json`](x402-paid-check-run2-delivery-20261204.json).

Raw responses: [`x402-paid-check-run2-20261204.json`](x402-paid-check-run2-20261204.json) (run 2 buy response), [`x402-paid-check-20261204.json`](x402-paid-check-20261204.json) (run 1 buy response) and [`x402-paid-check-20261204-tx-status.json`](x402-paid-check-20261204-tx-status.json) (wallet-proxy status). No secrets are in these files.

Earlier paid sales of the same product: `4ab2fc1f…` (28 Nov) and `98ae8f70…` (28 Nov).
