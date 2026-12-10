# Architecture

Back to the [README](../README.md).


```mermaid
flowchart TB
    subgraph Users["Who uses it"]
      H["People: site + app<br/>(Vercel)"]
      AG["AI agents: MCP · A2A · x402 · npm"]
      J["Anyone: npx payonce-pq-verify"]
    end
    subgraph API["PayOnce API (Render, Frankfurt)"]
      VOP["check_payee · preview<br/>verdict ledger"]
      X4["x402 seller + facilitator<br/>sponsor (fee payer)"]
      MCP["Hosted MCP (15 tools) · A2A"]
      PQB["PQ Bridge: PVOPQ2 records<br/>PVOHR1 history roots"]
      AUD["audit · controls · accountability<br/>census · status"]
    end
    subgraph Chain["Concordium"]
      BOOK["Payee books v3 13173,0 and 13172,0<br/>v2 13150,0"]
      CPQR["CPQR-1.1 vault 13231,0"]
      REG["CIS-8004 registry 12802,0<br/>mainnet 10082,0"]
      IDP["Concordium ID · Verify and Access"]
      RD["registerData anchors<br/>PVOH1 · PVOK1/2 · PVOPB1 · PVOHR1 · PCR1"]
      PLT["EUDemo PLT"]
    end
    H --> API
    AG --> API
    J --> Chain
    J --> API
    VOP --> BOOK
    VOP --> REG
    VOP --> IDP
    X4 --> BOOK
    X4 --> PLT
    PQB --> RD
    AUD --> REG
    H -. wallet signs .-> BOOK
    H -. wallet signs .-> CPQR
```

The agent (`agent/`) plans with NEAR AI but cannot override the guard: the payment rule lives outside the model and inside the contract.
