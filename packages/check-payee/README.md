# payonce-check-payee

**Verification of Payee for AI agents on Concordium.** Before an agent pays an account, ask who the account really is.
Zero dependencies. It never signs and never pays.

> Install: `npx payonce-check-payee …` or `npm i payonce-check-payee`. MCP: `npx -y payonce-mcp`.
> Concordium **testnet**. The zero-knowledge name proof is checked by a keyless verifier anyone can re-run. A company Match uses a business identity (testnet: Test IDP (Business)).

## One line before any payment: `guard()` and `protect(fn, {payee, name})`

```js
import { guard, protect } from 'payonce-check-payee';

await guard(account, 'Acme ApS');                         // runs the live payee check; throws PayeeRefused unless Match
await pay(account, amount);                               // only reached after a Match

const safePay = protect(pay, { payee: account, name: 'Acme ApS' });   // the same gate around any payment function
await safePay(account, amount);

// Close match: only with explicit human approval
await guard(account, 'Acme ApS', { approve: async (r) => askPerson(r.reasons) });   // or { approve: true }
```

| Live result | `guard` does |
|---|---|
| Match | returns, your payment code runs |
| Close match | throws `PayeeRefused`, unless `approve` is `true` or resolves `true` |
| No match | throws `PayeeRefused` |
| Verification not possible | throws `PayeeRefused` (also on a timeout or any error) |

The payment function is never called when `guard` throws; `error.paid` is `false` and `error.result` holds the check. Options: `network` (`testnet` default, or `mainnet`), `country`, `api`. From 0.4.0.

## One line in front of any x402 client: `protect()`

```js
import { protect } from 'payonce-check-payee';
const pay = protect(x402Fetch, { network: 'testnet', name: 'Acme ApS', maxAmount: 100000n });
const res = await pay('https://seller.example/paid');   // pays only when every check passes
console.log(res.payonce.checks);                       // network, pay_to, cap, agent, payee
```

Before your x402 client can pay, `protect()` reads the seller's 402 (nothing is paid) and runs, in order:

| Check | Passes when |
|---|---|
| `network` | the 402 offers the Concordium network you named (`network` is required) |
| `pay_to` | the payTo is a Concordium account |
| `cap` | the price is within `maxAmount` (base units), when given |
| `agent` | the payTo is the payment wallet of an Active agent on the official registry, card hash = chain (`requireAgent`, on by default) |
| `payee` | `check_payee` answers MATCH for the name you meant to pay |

Fail-closed: any failed check, timeout or error throws `PaymentRefused` with `checks[]` and `paid: false`; your client is never called.
The same gate runs as a GitHub Action (`packages/check-payee-action`, `require-agent: "true"`).

## Four outcomes

| Verdict | Outcome | What the agent does | Exit code |
|---|---|---|---|
| `MATCH` | match | pay once, to this account only | 0 |
| `CLOSE_MATCH` | close match | stop, a person decides | 2 |
| `NO_MATCH` | no match | pay nothing | 3 |
| `UNVERIFIED` | verification not possible | stop, a person decides (this is not a match) | 4 |

An agent pays only the account whose proven name matches the name it was told to pay.

## CLI

```sh
# one line: an account and the name on the invoice
npx payonce-check-payee 42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB "PayOnce Labs"

# an x402 seller: read its 402 for free, then check its payTo (nothing is paid)
npx payonce-check-payee x402 https://web-gilt-phi-11.vercel.app/api/packs/rehearsal-btc-150k --name "Oracle Scout"

# the public payee card (the /p/<account> link)
npx payonce-check-payee card 3okVZTaSqFtzNMZfbst1pyweWMQZBkgTWSp5fqnJTkDtxRLMYJ
```

`--network mainnet` (or `CHECK_PAYEE_NETWORK=mainnet`) runs the identity check of a mainnet account: it names the identity provider and returns `payable: false` (mainnet payment goes through the mainnet payee book `<10115,0>`). Default is `testnet` (full check).
`--json` prints the full result. `--api <url>` or `CHECK_PAYEE_API` points at another API (default: the hosted PayOnce API).
The name can also be passed with `--name "..."`.
The CLI prints one coloured verdict line (green Match, amber Close match, red No match, purple Verification not possible), the names compared and the reasons. Colours are on in a terminal; `NO_COLOR` turns them off, `FORCE_COLOR` or `--color` turns them on.
Exit codes: 0 match, 2 close match, 3 no match, 4 verification not possible, 64 usage, 70 error (from 0.3.0).

## Library

```js
import { checkPayee, probeX402 } from 'payonce-check-payee';
const r = await checkPayee({ payee: account, name: 'Acme ApS' });          // { network: 'mainnet' } for the mainnet identity check
if (r.action === 'pay') { /* MATCH: pay once */ } else if (r.action === 'ask_human') { /* ask a person */ } else { /* refuse */ }
```

## Buy the check over x402 (testnet)

PayOnce sells the same check as a paid x402 resource: `GET https://payonce-api-n98a.onrender.com/api/x402/check-payee?payee=<account>&name=<name>`
answers `402` (0.01 CCD, native, fee sponsored by PayOnce), then returns the verdict once the payment settles. The free path above is the same check.

## MCP

Listed on the [official MCP Registry](https://registry.modelcontextprotocol.io/?q=io.github.mohamedwael201193%2Fpayonce-check-payee) as `io.github.mohamedwael201193/payonce-check-payee` (v0.1.2).


Local stdio: `npx -y payonce-mcp` (a bridge to the hosted server, read-only).

The hosted MCP server (Streamable HTTP, read-only) at `https://payonce-api-n98a.onrender.com/mcp` lists `check_payee`,
`check_x402_seller` and `get_payee_card` next to the invoice tools. Add it to any MCP client by URL.

## GitHub Action

One line from the repo root, passes only on Match:

```yaml
- uses: mohamedwael201193/payonce@main
  with:
    account: 42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB
    name: PayOnce Labs
```

The x402-seller Action with `require-agent`:

```yaml
- uses: mohamedwael201193/payonce/packages/check-payee-action@main
  with:
    url: https://web-gilt-phi-11.vercel.app/api/packs/rehearsal-btc-150k   # or: payee: <account>
    name: Oracle Scout
    fail-on: no_match            # default fails on anything that is not a match
```

Outputs: `verdict`, `outcome`, `action`, `pay-to`, `price-ccd`.

## What it does not do

It does not hold keys and does not pay. An outside seller whose account has no name proof comes back `UNVERIFIED`, which is
honest: verification is not possible, so a person decides.
