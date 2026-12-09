# Sponsor and seller separation

A sponsor pays transaction energy on behalf of a buyer. A seller receives money for an invoice. In PayOnce these are two different accounts with two different jobs, and the live system shows it. As of 9 Dec 2026, 09:30 Cairo.

## 1. Roles

| Role | Job | Money it receives | Money it spends |
| --- | --- | --- | --- |
| Seller | Registers invoices, is paid by buyers, is the `payTo` of the x402 route | Invoice amounts | Energy for `register_payable` |
| Sponsor (relayer) | Co-signs a buyer's whitelisted transaction and pays its energy | none | Energy only; never an invoice amount |
| Fee payer for x402 | Settles the x402 payment transaction; the same account as the sponsor | none | Energy only |
| Buyer / payer | Sends the invoice amount to the payee | none | Invoice amount only (sponsored energy) |
| Owner | Owns the registry agents and the verdict ledger | none | Anchor energy |

## 2. What the live system reports

| Reading | Value on 9 Dec 2026 | Source |
| --- | --- | --- |
| Sponsor account (dedicated, testnet) | `3Fue7Dp3…ZVHzvc` | `GET /api/relay/config` field `sponsor`; `GET /api/sponsor` |
| x402 fee payer | `3Fue7Dp3…ZVHzvc` | `extra.feePayer` in the `payment-required` header of `GET /api/x402/check-payee` |
| x402 `payTo` and seller "PayOnce Seller" (#1476) | `42jaZZgd…LqVzmRjNB` | the same header; `GET /api/config` `sellers[0]` |
| Sponsor funding | 20,000 CCD from the free testnet faucet | `GET /api/sponsor` field `balance` |
| Sponsor safeguards | allow-list of 13 entrypoints on the v3 book, EUDemo only for tokens, one transfer per transaction, energy cap 30,000, expiry 30 to 600 s, 6 per minute per sender, balance floor 1,000 CCD, would-reject dry run before co-signing | `GET /api/relay/config`; `api/src/relayer.mjs` |
| Health of sponsor and payer | `ok` | `GET /api/health` |

The sponsor co-signed a real x402 sale on testnet after the change: tx [`22a77f99…`](https://ccdexplorer.io/testnet/transaction/22a77f99a20ac0cb642413c0f0497b4a2027d94be7a118109912770cee843988), payer `4MvdMEGC…`, paid to the seller, energy paid by the sponsor.

## 3. How it is set

1. A new testnet account holds the sponsor role and is funded from the free faucet.
2. A dedicated sponsor account is configured for the service through its host configuration. Its public address is the only thing published; no signing material is part of the repository, a page or a log.
3. The relayer (both books), the x402 facilitator and the x402 `feePayer` use that account; `payTo` stays the seller.
4. Runway at production volume is 23.6 CCD per sponsored payment (about EUR 0.05), so 1,000 payments need about 23,600 CCD.
5. `GET /api/sponsor` publishes roles, balance and safeguards only.

## 4. Exit test

Anyone can run this and read `true`:

```bash
A=https://payonce-api-n98a.onrender.com
S=$(curl -s $A/api/relay/config | jq -r .sponsor)
curl -s $A/api/config | jq --arg s "$S" '[.sellers[].seller] | index($s) == null'
```

Reading on 9 Dec 2026: `true`. `GET /api/sponsor` also reports `separate_from_sellers_and_payer: true`, which compares the sponsor with the seller, second seller, payer and business payee accounts.

## 5. Why it matters

- A seller that is also the sponsor can pay its own energy out of the money it is paid; separate accounts make every sponsored fee visible as a cost line of its own ([business model](BUSINESS_MODEL.md)).
- The relayer allow-list refuses anything that is not a PayOnce call, so the sponsor account only ever carries energy spend.
- Concordium's custody guidance recommends separating the payment wallet from the owner account; the same reasoning applies to the sponsor.
