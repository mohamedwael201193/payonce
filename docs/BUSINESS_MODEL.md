# PayOnce business model

How a PayOnce deployment earns its keep, using only prices and costs that can be read from the live system. As of 9 Dec 2026, 09:05 Cairo.

PayOnce makes no revenue, customer, pilot, audit or endorsement claim. Everything below is either a live testnet price, a measured network cost, or a pricing rule.

## 1. Who pays for what

| Stream | Who pays | Status | Where to read it |
| --- | --- | --- | --- |
| Open payee check (reads only) | nobody | Live | `GET /api/vop/check`; node reads and dry runs cost 0 energy (`/api/fees`, last row) |
| Metered check for agents over x402 | the calling agent, per call | Live on testnet at **0.01 CCD per call** (10,000 micro-CCD, asset CCD) | `GET /api/x402/check-payee` answers 402 with `accepts[0].amount = "10000"` |
| Agents-only check (verified buyer with a signed mandate required) | the calling agent | Live on testnet, same price point, buyer gate `required` | `GET /api/x402/agent-check-payee` |
| Sponsored payment (buyer sends only the invoice amount) | the operator pays the energy; recovers it through a per-payment service fee | Sponsor cost live, fee schedule is an operator choice | `/api/fees`: `pay_ccd` 2,518 NRG |
| Compliance export (Art. 12 fields, signed records) | the deployer that needs the records | Export live; a paid plan is a design | `GET /api/vop/ledger/export` |
| B2B accounts-payable agent that checks every supplier before paying | the company running the agent | Design (a pilot type, not a customer) | `GET /api/mainnet` `pilot` |

## 2. Unit economics (measured, mainnet column of `/api/fees`, 9 Dec 2026)

Concordium fixes the EUR price of energy on chain (1 NRG = EUR 0.00002), so costs in EUR stay steady while the CCD amount follows the CCD/EUR rate (about 468.5 CCD per EUR today).

| Step | Paid by | NRG | CCD | EUR |
| --- | --- | --- | --- | --- |
| Seller registers an invoice (`register_payable`) | seller | 2,210 | 20.71 | 0.0442 |
| Sponsored payment (`pay_ccd`) | sponsor | 2,518 | 23.59 | 0.0504 |
| Payee binding, once per payee: propose + sponsored accept | seller, sponsor | 2,227 + 1,650 | 20.87 + 15.46 | 0.0445 + 0.0330 |
| Buyer acknowledgment, once per buyer per payee version | sponsor | 1,585 | 14.85 | 0.0317 |
| Receipt-head anchor, one per 6 hours | operator | 508 | 4.76 | 0.0102 (at most EUR 0.041 per day) |
| Check, dry run, 40-attack catalogue | nobody | 0 | 0 | 0 |

Per paid invoice: **4,728 NRG, about EUR 0.0946**, of which the sponsor pays EUR 0.0504. Arithmetic for volume (not a price list):

| Paid invoices per month | Total network cost | Sponsor share |
| --- | --- | --- |
| 1,000 | about EUR 94.6 | about EUR 50.4 |
| 10,000 | about EUR 946 | about EUR 504 |
| 100,000 | about EUR 9,460 | about EUR 5,040 |

Add the anchor (about EUR 1.23 per month at most) and hosting (Render list prices: Starter USD 7 per month, Standard USD 25 per month, plus a Postgres plan; render.com/pricing, read 9 Dec 2026).

## 3. Pricing rules

1. **Price at or above cost.** A metered call is priced at the fee payer's cost for the transaction that settles it, plus the operator's margin. One transaction costs about EUR 0.01 on the fee peg (`/api/config` `fee_peg`), so the 0.01 CCD testnet price is a demonstration price point; a mainnet price is set from the table above before the route goes live.
2. **Checks that only read the chain stay free.** The open check and the attack catalogue cost no energy, so charging for them is a choice, not a cost recovery.
3. **The sponsor never runs at a loss.** A sponsored payment carries a service fee of at least EUR 0.0504 (the sponsor's energy), and the relayer pauses when the sponsor balance is under its floor of 1,000 CCD.
4. **Contracts never hold funds.** Revenue is service fees paid in the same transactions as the service, never a balance kept in a contract.

## 4. Roles that keep the model clean

- The seller is the payee of invoices.
- The sponsor pays energy for buyers. It is a dedicated account, separate from every seller, and publishes its roles and balance at `GET /api/sponsor` ([roles](SPONSOR_SEPARATION.md)).
- The operator holds no customer funds at any time ([compliance pack](COMPLIANCE.md), non-custodial statement).
