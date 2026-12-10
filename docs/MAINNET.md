# Mainnet and testnet: where each part lives

**Live on Concordium mainnet and testnet.** PayOnce has a live agent, a live payee book, a live co-signer check and an anchored post-quantum history root on Concordium mainnet, a test payment from a separate account that paid invoice #2 on the mainnet book, and the full payment flow on Concordium testnet. One switch (site header, app sidebar, `?network=` on every API route) changes the network; every mainnet artefact is labelled mainnet. As of 9 Dec 2026, 20:30 Cairo.

**Fees, measured.** One pay-once cycle on `<10115,0>` cost 86.546638 CCD (about €0.172) over four finalized transactions, and the receipt anchors are registry-sponsored (sender cost 0 CCD). Which account pays each row, and the transactions used, are in §5 and §6. Sections 4 to 8 were read from the chain and the live API on 10 Dec 2026.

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
| 9 | Post-quantum history | Root 34 anchored on mainnet; it contains the post-quantum signed record of the mainnet test payment (PVOPQ2, network `mainnet`, ledger seq 30,694); earlier roots 31, 20 and 14 stay listed: [`0dba82f0…`](https://ccdexplorer.io/mainnet/transaction/0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d), `payonce.pq_history_root` on agent #5729; `npx payonce-pq-verify history --network mainnet` 8/8 | signed roots, each anchored on testnet; `npx payonce-pq-verify history` |
| 10 | Business identity providers | configured `[3]` (Global FinReg); PayOnce's own payee account was issued by id 2, Digital Trust Solutions (§4) | configured `[2, 4]` (Test IDP (Business), Global FinReg Testnet); the demo payee uses id 0, Test IDP (Personal) |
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

## 4. Identity providers, by id and name

Read from each network's own wallet-proxy (`/v2/ip_info`) on 10 Dec 2026 03:25 UTC. The id is what a payee record and a contract call carry; the name is what a customer has to sign up with.

| Network | Id | Name | What it is used for here |
| --- | --- | --- | --- |
| mainnet | 2 | Digital Trust Solutions | Issued the identity of PayOnce's own mainnet payee account `3zs9ScKa…b9jo`: the account's credential reports `ipIdentity` 2 when read from the mainnet node |
| mainnet | 3 | Global FinReg | The business provider the app lists for mainnet (`GET /api/network` → `business_idps: [3]`) |
| mainnet | 1 | Notabene | Listed on mainnet; no PayOnce account uses it |
| testnet | 2 | Test IDP (Business) | `devmo` `3vfVqd…` (the business payee in the testnet flows) reports `ipIdentity` 2 |
| testnet | 4 | Global FinReg Testnet | Second business provider listed for testnet (`business_idps: [2, 4]`) |
| testnet | 0 | Test IDP (Personal) | The demo payee `42jaZZ…` and the demo buyer agent. This is why the demo run's own impostor check answers "backed by a personal identity (provider 0)" |

What this means for a real business:

- The identity provider, not PayOnce, is the entity that has checked the company. A business that wants a payee name to stand behind a legal entity needs a Concordium account issued by a business provider on the network it pays on: on mainnet, Global FinReg (id 3) or Digital Trust Solutions (id 2); on testnet, the two test providers, which prove nothing about a real company.
- The payee record binds that identity proof. `legalName` and `legalCountry` are revealed attributes and the binding commits to the proof hash (mainnet payee record, sha256 `b617e0a8…`), so PayOnce cannot invent a name: it re-checks the presentation against a node.
- A personal identity can still bind a payee name, but the check answers "Verification not possible" for a business name. That is the verdict the demo's own lookalike account gets, and it is the difference between a test name and a company.

## 5. Who pays the fees, measured from the chain

Two testnet accounts pay fees for other people's transactions today, and the mainnet receipt anchors are paid by the registry operator:

| Account | Role | Read on 10 Dec 2026 03:23 UTC |
| --- | --- | --- |
| `3Fue7Dp3…zVHzvc` (testnet) | the dedicated sponsor the API names in `GET /api/sponsor`; co-signs whitelisted buyer calls and pays their energy | balance 19,782.47 CCD |
| `42jaZZ…zmRjNB` (testnet) | the seller / payee account, which also sponsors in practice | balance 86,137.80 CCD |
| `3z9dkoTnLi…QtZiFa` (mainnet) | owner of the official registry `<10082,0>` and `<10081,0>`; sponsors the `registerData` anchors sent by PayOnce's account | it is the `sponsor` field on those transactions |
| `3zs9ScKa…b9jo` (mainnet) | PayOnce's own mainnet account (payee book owner, agent #5729 owner) | balance 14.55 CCD, nonce 21 |

The last 42 `pay_ccd` transactions listed at `GET /api/pq/receipts` were read back from the testnet node on 10 Dec 2026. Of those 42:

- 34 had their energy paid by `42jaZZ…zmRjNB` (the seller account),
- 6 by `3Fue7Dp3…zVHzvc` (the dedicated sponsor),
- 2 were paid by the paying account itself (no sponsor field): ledger seq 30,436 paid 28.726444 CCD and seq 29,401 paid 28.371506 CCD,
- median sponsored payment fee 27.566 CCD (n = 40, min 22.725, max 30.428).

So the honest statement today is: on testnet the buyer agent pays 0 CCD of fees on a sponsored payment, but two accounts do the sponsoring and 2 of the last 42 payments were not sponsored at all. On mainnet there is no sponsored payment yet: the one mainnet test payment (`d6055022…`) was paid by the paying account, and only the `registerData` anchors were sponsored.

## 6. What one pay-once cycle costs, measured

Mainnet, one complete cycle on the live payee book `<10115,0>`: payee re-bound, invoice registered, buyer acknowledged, paid. Every row is a finalized mainnet transaction, read from `grpc.mainnet.concordium.software` on 10 Dec 2026.

| Step | Transaction | Block | Finalized (UTC) | NRG | CCD | Paid by |
| --- | --- | --- | --- | --- | --- | --- |
| `propose_payee` (v2, re-bind) | [`a6b746f6…`](https://ccdexplorer.io/mainnet/transaction/a6b746f649224bb1e0534d94c146f15c57b9d50764ca5829f3817745d27838f1) | 55,370,309 | 2026-12-09 19:19:19 | 2,410 | 24.409026 | seller `3zs9ScKa…` |
| `register_payable` #2 (0.01 CCD) | [`96c5855d…`](https://ccdexplorer.io/mainnet/transaction/96c5855ddefe75286258b2db0d9052ecd132d0f93b50c56e88ef90e815e2e0f2) | 55,370,316 | 2026-12-09 19:19:34 | 2,208 | 22.363125 | seller `3zs9ScKa…` |
| `acknowledge_payee` | [`cbb9ff9e…`](https://ccdexplorer.io/mainnet/transaction/cbb9ff9e667e8a33f5dd8a250a995030223031ed945a357eb41e1681bad09e60) | 55,372,587 | 2026-12-09 20:37:35 | 1,460 | 14.855654 | payer `2wkGgsDmdm…` |
| `pay_ccd`, 0.01 CCD | [`d6055022…`](https://ccdexplorer.io/mainnet/transaction/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3) | 55,372,632 | 2026-12-09 20:39:08 | 2,449 | 24.918833 | payer `2wkGgsDmdm…` |
| **Cycle total** | | | | **8,527** | **86.546638** | **€0.172** |

One-time, before the first cycle on a book of your own: `deploy_module` [`a450ab3a…`](https://ccdexplorer.io/mainnet/transaction/a450ab3a27769ece52fa81a3fd4f4fd2dcdbef7024a53f73b81912cbd5172751) 113,262 NRG, 1,128.161378 CCD (€2.24), and `init_contract` [`843b40ae…`](https://ccdexplorer.io/mainnet/transaction/843b40ae2aa3432d3bf63cbdc7ca8676b4cd75890dfaaeb3dd42bf5352686ade) 1,141 NRG, 11.365084 CCD (€0.023).

Per receipt anchor: `registerData` [`0dba82f0…`](https://ccdexplorer.io/mainnet/transaction/0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d) 3,045 NRG, 30.904046 CCD (€0.061), sender cost 0 CCD because `3z9dkoTnLi…` sponsored it. Anchors are batched (one head covers every receipt in between), so this is not paid per payment in normal operation.

Testnet, the same five steps, each on a real finalized transaction on `<13172,0>` (28 Nov 2026). These five are not all from one invoice: they are the per-step costs, so the total is the cost of one cycle assembled from measured steps.

| Step | Transaction | Block | Finalized (UTC) | NRG | CCD | Paid by |
| --- | --- | --- | --- | --- | --- | --- |
| `propose_payee` | [`a048180b…`](https://ccdexplorer.io/testnet/transaction/a048180b55c5f48f2b9503328a109e652a5433d7a7837f676334a13e71ce621b) | 51,398,890 | 2026-11-28 09:00:31 | 2,225 | 17.794198 | sender `42jaZZ…` |
| `accept_payee` | [`af505045…`](https://ccdexplorer.io/testnet/transaction/af5050451edd9a9893c816cddbe9a76c8e03a7c6c51f6b7a0b71710f4c2753c4) | 51,398,887 | 2026-11-28 09:00:25 | 1,650 | 13.195698 | sponsor `42jaZZ…` |
| `acknowledge_payee` | [`629bec43…`](https://ccdexplorer.io/testnet/transaction/629bec439faf9533eee649cede4898e73cfba49b6765d0fd010a3c73498b6f94) | 51,396,027 | 2026-11-28 07:25:05 | 1,585 | 12.678368 | sponsor `42jaZZ…` |
| `register_payable` | [`c8a84777…`](https://ccdexplorer.io/testnet/transaction/c8a8477785186cf3dff32d40e0d225ad3dd2e57ebbf2cd2f1af368010f04cf9d) | 51,398,705 | 2026-11-28 08:54:21 | 2,302 | 18.409998 | sender `42jaZZ…` |
| `pay_ccd` | [`3882844c…`](https://ccdexplorer.io/testnet/transaction/3882844ce22699dbc7ff2aed319388b372fc7c066bf0e17acd3e6ec9dcaa9979) | 51,398,688 | 2026-11-28 08:53:47 | 2,830 | 22.632621 | sponsor `42jaZZ…` |
| **Cycle total** | | | | **10,592** | **84.710883** | **€0.168** |
| a second payment the chain refused | [`50f94790…`](https://ccdexplorer.io/testnet/transaction/50f94790879aa1b00da2fe83f67f11bbc4643bdd5fbfe0eb26e29d617ebad614) | 51,398,708 | 2026-11-28 08:54:27 | 1,397 | 11.172358 | sender `3ARQvcVD…` |

One whole `/demo` run (the 90 s demo book `<13173,0>`, run of 10 Dec 2026 03:00:28 UTC, the seven transactions in `GET /api/demo/run`): 139.371239 CCD, about €0.277. The sponsor account pays 45.053055 of that (the payment and the impostor's binding); the rest is sent by the two test accounts. One judge clicking the demo therefore costs about €0.28 of testnet fees.

**Method, so anyone can redo it:** each row is one finalized transaction, and NRG and CCD are the `energyCost.value` and `cost` (or `sponsor.cost`) fields of the node's `GetBlockItemStatus` summary for that hash, read on `grpc.mainnet.concordium.software:20000` or `grpc.testnet.concordium.com:20000`; EUR is CCD divided by CCD-per-EUR, with CCD-per-EUR taken from the same network's `euroPerEnergy` (1/50,000 EUR per NRG) and `microCCDPerEuro` in `wallet-proxy /v0/chainParameters` (mainnet 502.99, testnet 503.84 on 10 Dec 2026 03:25 UTC). One hash, one command, run from `api/`:

```bash
node --input-type=module -e 'const {ConcordiumGRPCNodeClient}=await import("@concordium/web-sdk/nodejs");const {TransactionHash}=await import("@concordium/web-sdk");const {credentials}=await import("@grpc/grpc-js");const c=new ConcordiumGRPCNodeClient(process.argv[2],20000,credentials.createSsl());const s=(await c.getBlockItemStatus(TransactionHash.fromHexString(process.argv[1]))).outcome.summary;console.log(JSON.stringify({energy:s.energyCost.value,cost:s.cost,sponsor:s.sponsor,sender:s.sender},(k,v)=>typeof v==="bigint"?v.toString():v))' d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3 grpc.mainnet.concordium.software
```

Fees are charged on energy used, not on the max energy a transaction allows, so a refused call costs less than a successful one; the refused rows above are that evidence.

## 7. What a customer does to go live, in order

1. **Get a business identity on the network you will be paid on.** Mainnet: an account issued by Global FinReg (id 3) or Digital Trust Solutions (id 2), with the company's legal name and country as revealed attributes. Cost: set by the identity provider, not by PayOnce, and not measured here. The chain charges nothing for the identity itself.
2. **Fund the account with CCD for fees.** The cycle in step 3 to 6 needs about 87 CCD on mainnet at today's peg. Cost: the CCD itself.
3. **Bind the payee** (the name invoices will carry): `propose_payee`, and `accept_payee` when the payee is a different account than the seller. Measured: 24.409026 CCD (€0.049) for the propose, 13.195698 CCD (€0.026) for the accept. Once per payee, not per invoice.
4. **Register the invoice**: `register_payable`. Measured: 22.363125 CCD (€0.044) on mainnet, 18.409998 CCD (€0.037) on testnet. Per invoice.
5. **Have the paying agent acknowledge the payee**: `acknowledge_payee`, once per buyer per payee version. Measured: 14.855654 CCD (€0.030) on mainnet, sponsored on testnet.
6. **Pay**: `pay_ccd` forwards the amount to the bound payee in the same transaction and refuses a second payment. Measured: 24.918833 CCD (€0.050) on mainnet, 22.632621 CCD sponsored on testnet. The buyer sends the invoice amount and, when a sponsor co-signs, no fee.
7. **Anchor the receipt** (optional, on by default): one `registerData` head every 6 hours covers every verdict in between. Measured: 30.904046 CCD (€0.061) per anchor, sponsored today by the registry operator.
8. **Only if you run your own book**: deploy the verified module (1,128.161378 CCD, €2.24) and initialise it (11.365084 CCD, €0.023), once. Using the existing `<10115,0>` book costs nothing.

Total to a first paid invoice on the existing mainnet book, steps 3 to 6: **86.546638 CCD, about €0.172**, of which the seller pays 46.772151 CCD and the payer 39.774487 CCD at today's peg.

## 8. Who has paid so far

Measured from `GET /api/stats` on 10 Dec 2026 03:22 UTC, and each account is listed there with the transactions that prove it is not a team account:

- **One outside person** (`4YxsSQCc…w8QZk`, first used 2026-12-03): claimed a payee name at `/claim` and signed `accept_payee` from their own wallet ([`8d863161…`](https://ccdexplorer.io/testnet/transaction/8d863161daa763f3e14840729a9e9502119c2d4bab9d1bec98f871ee2d4976b5)), received 1 CCD as a bound payee ([`2c70c7e9…`](https://ccdexplorer.io/testnet/transaction/2c70c7e96b563cad528bd1d8e565e84f901ad4260b4454754d5c393fe47cfdcc)) and paid 1 CCD from their own wallet ([`99336fc9…`](https://ccdexplorer.io/testnet/transaction/99336fc96b934983abf98de70795652802447ccdc384b4e83395846a22e29b21)).
- **One outside agent** (`46FcpKjf…iMCXZ`, first used 2026-12-04): a fresh account funded by an account the team does not control, which paid the seller 0.01 CCD from its own wallet ([`837c6e49…`](https://ccdexplorer.io/testnet/transaction/837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4)).
- **No business has paid yet.** Every other payable on the books is a team test run: `/api/stats` reports 487 test-run payables against 15 invoices made through the app and the demo. There is no revenue, and this page does not claim any.
