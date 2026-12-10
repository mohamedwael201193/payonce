# How PayOnce works

The problem, the four answers and the full payment sequence. Back to the [README](../README.md).


An AI agent that pays invoices has one question it cannot answer on its own: **does this account really belong to the company named on the invoice?** A changed bank detail, a lookalike address, a second agent that copies a known name, or an invoice that is simply paid twice all look normal to a model.

Concordium frames agent trust as three separate controls: who owns the agent's identity, who controls its signing key, and who receives its payments ([@Concordium, 2 Dec 2026](https://x.com/i/status/2128120025957740802): *"On Concordium, these don't have to be the same party"*). The Agent Registry and the account answer the first two. **PayOnce is the third control.** It gives every agent the check European banks run before a transfer (Verification of Payee, Regulation (EU) 2024/886), with the same four answers:

| Answer | API | What the agent does |
| --- | --- | --- |
| ✅ **Match** | `MATCH` | Pays once. The contract refuses any second payment. |
| 🟠 **Close match** | `CLOSE_MATCH` | Asks a person; the payer's wallet signs an approval bound to the exact terms. |
| ⛔ **No match** | `NO_MATCH` | Does not pay. |
| ⚪ **Not possible** | `UNVERIFIED` | Does not pay; the payee has no name proof on chain. |

The rule is enforced in the contract, not only in the agent: `pay_ccd` pays only a payee that **bound itself by its own signature** over its identity proof, **waited out a cooling-off** set on chain, and was **acknowledged** by the buyer with a payable verdict. PayOnce's payment contracts never hold funds: `pay_ccd` forwards the amount in the same transaction.

## How it works

```mermaid
sequenceDiagram
    autonumber
    actor Payee as Payee (company wallet)
    participant ID as Concordium ID<br/>(Verify and Access)
    participant Book as PayOnce payee book v3<br/>(contract)
    participant Agent as Buyer AI agent
    participant PO as PayOnce check_payee<br/>(API · MCP · x402)
    participant Reg as CIS-8004 Agent Registry
    participant PQ as PayOnce PQ Bridge

    Payee->>ID: Prove legalName + legalCountry (key stays in the wallet)
    Payee->>Book: propose / accept_payee (signs its own binding over the proof anchor)
    Note over Book: cooling-off enforced on chain
    Agent->>Reg: Seller agent badge, owner, agentWallet
    Agent->>PO: check_payee(account, "name on the invoice")
    PO->>Book: binding, version, maturity (last finalized block)
    PO-->>Agent: MATCH · CLOSE_MATCH · NO_MATCH · UNVERIFIED (+ preview dry runs)
    Agent->>Book: acknowledge_payee(verdict) · pay_ccd(invoice)
    Book-->>Payee: Amount forwarded in the same transaction, paid once
    Book--xAgent: Second payment refused (-5) · impostor refused (-28 / -29)
    PO->>PQ: PVOPQ2 record pinned to the payment and binding blocks
    PQ->>PQ: ML-DSA-65 + SLH-DSA signatures · ledger leaf · signed RFC 6962 root
    PQ->>Book: registerData anchors (hashes only)
```

<details>
<summary><b>The three controls, per agent</b> (who owns, who signs, who gets paid)</summary>

```mermaid
flowchart LR
    subgraph Concordium["Concordium (official)"]
      R["CIS-8004 Agent Registry<br/>owner of the agent identity"]
      K["CIS-8 key registry<br/>owner_of_key: who signs"]
      W["agentWallet<br/>where payments go"]
    end
    subgraph PayOnce["PayOnce (the third control)"]
      B["Payee book v3<br/>payee bound by its own signature"]
      V["check_payee<br/>name on the invoice ↔ account"]
    end
    R --> V
    K --> V
    W --> V
    B --> V
    V -->|"MATCH only"| P["pay_ccd: paid once"]
```

Live for every PayOnce agent at [/controls](https://payonce-tau.vercel.app/controls) and [`/api/controls?network=testnet`](https://payonce-api-n98a.onrender.com/api/controls?network=testnet). Agent #1714 uses a separate payment wallet ([`setAgentWallet 4daf02e9…`](https://ccdexplorer.io/testnet/transaction/4daf02e9013f01fa73c99f6244d03b06daac97186ef59f42a2d88c7cb67ddd64)) and a CIS-8 external key ([`1caf96cf…`](https://ccdexplorer.io/testnet/transaction/1caf96cfff94626cc59d41a24ef22cfc4b997b134ddaa8e6c0e295739f9beae5)).
</details>
