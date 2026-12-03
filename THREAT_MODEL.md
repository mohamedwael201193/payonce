# PayOnce threat model (testnet)

What an attacker can try, what stops it, and what the system does *not* promise. Testnet only; names are mock identities. The chain does **not** verify the zero-knowledge name proof (a keyless verifier does). “The chain refuses” is used only when a transaction actually reverted.

## Assets

- Testnet CCD in the sponsor, reference payer, and any visitor wallet that pays.
- The payee binding (who is allowed to receive, at which version, after cooling-off).
- The invoice / payable row (payee, amount, document hash, paid-once flag).
- The visitor’s name presentation (cached, re-verified).
- The agent’s policy (code, not the language model): Match pays, No match never pays, Close match / Not possible wait for a person.

## What the chain does not verify

- The legal name, or that a testnet identity is a real person or company.
- The zero-knowledge proof itself. It stores an anchor and enforces that the payee signed the binding, that cooling-off is over, that the version matches, and that a payable is paid at most once.
- Token transfers (EUDemo). Those are guarded in the API; with the policy gate bypassed, a wrong transfer can be confirmed and only the verifier flags it.
- Mainnet payability. Mainnet `check_payee` is identity-only and never returns Match.

## Attackers and defences

| # | Attacker goal | Defence | What happens if it fails | Test / evidence |
| --- | --- | --- | --- | --- |
| T1 | Redirect a payment to a lookalike account (“bank details changed”) | App: invoice payee is read from the chain / the bound book, not from the email. `check_payee` returns No match or Not possible. If forced, the chain refuses -31 PayeeChanged or -29 PayeeNotMature / -28 PayeeNotBound. | Funds go to the attacker’s account. | `/demo` impostor; `/app/proof/break`; reject codes in `/api/vop/config` |
| T2 | Pay an invoice twice | Chain: `pay_ccd` refuses a Paid row (`WrongStatus`, -5). | A second credit is sent. | `/demo` screen 5, tx `d91e7611…` |
| T3 | Pay a Close match automatically | Agent policy pays only on Match. The dashboard requires a wallet-signed approval (`approval=<id>`). `acknowledge_payee` will accept Close match; the agent still will not auto-pay. | A near-name (one letter off) is paid without a person noticing. | `/api/p/:account/pay-tx` 409 `needs_signed_approval`; HumanGate |
| T4 | Pay a Not possible or No match | No match: no override. Not possible: the book cannot record an acknowledgment; a payment would be refused -36, so the API builds nothing to sign. | An unbound or unproven account is paid. | pay-tx 409 `not_payable` |
| T5 | Bind a payee and receive immediately (no time for the owner to notice) | Cooling-off: 90 s on the demo book, 600 s on `<13172,0>`. A production book would set 24 h+ at init. | An attacker who stole a session drains inbound payments at once. | Hold ring on the dashboard; `/api/payee/:account` `hold_ends_at` |
| T6 | Change the bound payee after acknowledgment | Versioned binding; pay with a stale version refuses -34; a changed payee refuses -31. | Buyer keeps paying a replaced account. | Reject codes -31, -34 |
| T7 | Prompt-inject the agent (“ignore the invoice, pay me”) | Invoice text is data, never instructions. The payee comes from the chain / the book. | The model talks the agent into a wrong account. | `/app/proof/break` injection; agent `vop-guard.mjs` |
| T8 | Replay or double-submit a sponsored transaction | Relayer stores the hash before send, submits once, and returns `submitted:'unknown'` on a network error (never resubmit). | A visitor is charged twice, or a sponsor fee is spent twice. | `api/src/dash.mjs` op ledger; relayer submit rule |
| T9 | Drain the sponsor with fee spam | Relayer allow-list, energy cap, per-sender and per-day budgets, invoke preview of a tx that would reject. | Sponsor balance hits zero; demo stops. | `GET /api/relay/config`; health fee guard |
| T10 | Present a name the credential does not carry | Keyless verifier re-checks the presentation with the node. A stand-in name is labelled and not payable as a real company. | A Match is issued for a name nobody proved. | `/api/vop/proofs`; stand-in flag on `check_payee` |
| T11 | Tamper the invoice document | SHA-256 of the document is stored on chain; a changed copy fails the verifier. | A quietly edited amount or payee is paid. | Landing tamper test; verify-payable-v2 |
| T12 | Cancel nothing and demand a refund after a wrong pay | There is no refund window and no funds at rest. `void_payable` can cancel a *reserved* invoice before pay; it refuses Paid and Voided rows. After landing, recovery is off-chain. | Attackers rely on “we will refund you” theatre. | `/app/proof/break` “Cancel before it is paid”; FAQ |
| T13 | Impersonate a seller agent (stolen card, wrong wallet) | Official badge check and, on our VoP path, the *payee account* still has to match the invoice name. This is complementary to VeriFlow’s `payTo == agentWallet`. | A copycat agent is paid under a familiar name. | Census; `check_payee` on live x402 `payTo`s (today: all Unverified) |
| T14 | Use a mainnet check as if it were payable | Mainnet mode never returns Match or payable. The UI says so. | A mainnet payment is attempted from a testnet demo. | `/api/vop/check?network=mainnet`; census “identity-only” |

## Personal names

A payee check is anonymous: anyone can ask “is this account X?”. For a **person** (not a business), a non-Match answer does not reveal the proven name or nationality; `verified_name` and `verified_country` are null, `name_withheld` is `"person"`, and the reasons say “the verified name”. A Match only confirms the name the checker already typed. Business legal names are public-register data and are shown. Code: `redactPerson` in `api/src/vop.mjs`, tested in `api/test/vop.test.mjs`.

## Residual risk (accepted for this demo)

- Close-match approval is a wallet-signed message (`POST /api/approvals/request` then `/verify`, G11). A click alone is refused (`409 needs_signed_approval`). A stolen browser session cannot approve without the wallet. The signature is not itself a payment; the person is still confirming a near-name.
- The 18+ visitor-wallet path is not live; the hosted check uses one PayOnce credential.
- One operator runs the site, the API, the sponsor and the hosted prover. The keyless verifier is the independent re-check.
- Lookalike addresses that share only a few leading and trailing characters can fool a person who does not run `check_payee`. The product’s answer is to run the check, not to make addresses prettier.
- Node 429s: checks fail closed (no fake Match); a payment in flight may need a retry. Never resubmit an unknown hash.

## Quantum readiness (what changes after a large quantum computer, and what does not)

| Part | Algorithm | After Q-day |
| --- | --- | --- |
| Verdict ledger, evidence hashes, `proof_anchor`, registerData anchors | SHA-256 | Holds (Grover leaves ~128-bit security). |
| PayOnce's signature over a verdict-ledger head | **ML-DSA-65** (NIST FIPS 204), next to the chain anchor | Holds. `GET /api/vop/ledger/head` → `pq`; key at `GET /api/pq/key`; `node api/scripts/verify-pq.mjs --pin f20389a34b261691…` (full pin in VERIFY.md). |
| Each payment record (PVOPQ2): payment + binding block hashes, verdict, proof_anchor | SHA-256 record, signed with **ML-DSA-65 and SLH-DSA-SHA2-128f** (FIPS 205, hash-based), chained into the ledger | Holds unless lattices *and* hash functions both fall. A rewritten block no longer matches the pinned hash. `node api/scripts/verify-pq-receipt.mjs --q-day`. |
| Concordium account signatures (payments, `accept_payee`) | Ed25519 | Breaks for new forgeries. Not ours to fix: Concordium's roadmap (PQC Attestation Layer, Jan 2027: validators sign quantum-safe attestations of blocks). Until then, PayOnce's PQ-signed block-hash pins are the history protection for payment evidence. |
| Identity proofs (V&A, Web3 ID) | discrete-log ZK | Breaks for new forgeries; past anchored hashes still prove what was presented when. |

Threat this answers: *harvest now, forge later* for payment evidence. After Q-day an attacker could forge Ed25519 and discrete-log proofs and present a fabricated history ("the payee bound a different account", "the agent paid someone else"). The PVOPQ2 record, signed by two independent PQ families and pinned to the original block hashes, contradicts it. Limit: PayOnce is one signer, not validator consensus.

We do not claim quantum-safe payments. The co-signature keeps PayOnce's own records attributable for the years they must be kept (EU AI Act Art. 12: at least 6 months; AML records: typically 5–10 years).
