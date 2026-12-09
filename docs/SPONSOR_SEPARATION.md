# Sponsor and seller separation

A sponsor pays transaction energy on behalf of a buyer. A seller receives money for an invoice. In production these are two different accounts with two different jobs. This page lists the roles, shows what the live system reports today, and gives the one-step change plus the test that proves it. As of 9 Dec 2026, 09:05 Cairo.

## 1. Roles

| Role | Job | Money it receives | Money it spends |
| --- | --- | --- | --- |
| Seller | Registers invoices, is paid by buyers, is the `payTo` of the x402 route | Invoice amounts | Energy for `register_payable` |
| Sponsor (relayer) | Co-signs a buyer's whitelisted transaction and pays its energy | none | Energy only; never an invoice amount |
| Fee payer for x402 | Settles the x402 payment transaction | none | Energy only |
| Buyer / payer | Sends the invoice amount to the payee | none | Invoice amount only (sponsored energy) |
| Owner | Owns the registry agents and the verdict ledger | none | Anchor energy |

## 2. What the live system reports

| Reading | Value on 9 Dec 2026 | Source |
| --- | --- | --- |
| Sponsor account | `42jaZZgd…LqVzmRjNB` | `GET /api/relay/config` field `sponsor` |
| x402 `payTo` and fee payer | `42jaZZgd…LqVzmRjNB` | `payment-required` header of `GET /api/x402/check-payee` |
| Seller "PayOnce Seller" (#1476) | `42jaZZgd…LqVzmRjNB` | `GET /api/config` `sellers[0]` |
| Sponsor safeguards | allow-list of 13 entrypoints on the v3 book, EUDemo only for tokens, one transfer per transaction, energy cap 30,000, expiry 30 to 600 s, 6 per minute per sender, balance floor 1,000 CCD, would-reject dry run before co-signing | `GET /api/relay/config`; `api/src/relayer.mjs` |
| Health of sponsor and payer | `ok` | `GET /api/health` |

On testnet the sponsor, the fee payer and the lab seller are one account. The separation below is a configuration change and is not applied yet. Until `/api/relay/config` shows a different sponsor, no page says that the sponsor is not the seller.

## 3. The change (testnet first)

1. Create a new testnet account and fund it from the free faucet.
2. Point the relayer's sponsor setting (host configuration) at the new account; leave the seller accounts as they are.
3. Update the x402 `feePayer` to the new account; `payTo` stays the seller.
4. Fund the sponsor to cover the expected volume: 23.6 CCD per sponsored payment (about EUR 0.05), so 1,000 payments need about 23,600 CCD.
5. Publish roles and balances only. No signing material appears in the frontend, the repository or a log.

## 4. Exit test

Anyone can run this and read `true`:

```bash
A=https://payonce-api-n98a.onrender.com
S=$(curl -s $A/api/relay/config | jq -r .sponsor)
curl -s $A/api/config | jq --arg s "$S" '[.sellers[].seller] | index($s) == null'
```

Today it prints `false`, which is the accurate reading for the lab setup. After step 2 it prints `true`, and the same one-line check can join `check-live` to keep it true.

## 5. Why it matters

- A seller that is also the sponsor can pay its own energy out of the money it is paid; separate accounts make every sponsored fee visible as a cost line of its own ([business model](BUSINESS_MODEL.md)).
- The relayer allow-list already refuses anything that is not a PayOnce call, so the sponsor account only ever carries energy spend.
- Concordium's custody guidance recommends separating the payment wallet from the owner account; the same reasoning applies to the sponsor.
