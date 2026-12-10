# Re-run it yourself

Back to the [README](../README.md).


No account, no keys. Node 20+.

```sh
# 1. The whole story: each payment re-derives to the receipt hash its anchor carries
npx payonce-pq-verify all          # everything below in one run; every row prints its source; one block hash cross-checked
npx payonce-pq-verify demo
npx payonce-pq-verify attacks      # every scoreboard row on a Concordium node, badge-only baseline per row
npx payonce-pq-verify reconcile    # walks the receipt anchors from the newest back to the first

# 2. Post-quantum, both networks
npx payonce-pq-verify history
npx payonce-pq-verify history --network mainnet   # the root written on Concordium mainnet
npx payonce-pq-verify receipt --tx c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab

# 3. A live payee check (devmo, a Test IDP (Business) payee): MATCH, payable
curl -s "https://payonce-api-n98a.onrender.com/api/vop/check?seller=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo"

# 4. The mainnet book, read live from Concordium mainnet
curl -s https://payonce-api-n98a.onrender.com/api/mainnet/book | jq '.live | {payee_binding: .payee_binding.value.status, payable_1: .payable_1.value.status.tag, agent: .seller_agent.value.status}'

# 5. Concordium's own badge check for the four service agents (expect "badge_valid":true four times)
for t in JyP9XawpXHMjTN5ocrA5a JyP9Y9nGU4KaM7DBDXRgm JyP9Xp5bhbLsQrw7yTyph JyP9UE8M6sTcxSaorAr8W; do
  curl -s "https://agent-registry-mcp.concordium.com/v1/check-badge/$t?network=testnet" | grep -o '"badge_valid":[a-z]*'
done

# 6. From source: a v2 payment, re-verified (ALL CHECKS PASS 10/10)
git clone https://github.com/mohamedwael201193/payonce && cd payonce
(cd backend && npm ci) && (cd api && npm ci)
cd api && node src/verify-payable-v2.mjs 10 7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197 --doc ../backend/test/invoices/invoice-010-v2-ccd.txt
```

From 0.5.1, when the native gRPC port 20000 does not answer within 5 s, the verifier reads the chain through the PayOnce gRPC-web relay (https://payonce-api-n98a.onrender.com) automatically; from 0.5.2, `demo` and `reconcile` continue through Concordium's public HTTPS endpoints (wallet-proxy and the CCDScan indexer) if the relay does not complete either. `--grpc-web <url>` still selects a relay explicitly.

**Use `check_payee` in your agent:**

```sh
npx payonce-check-payee <account> "<name>"                 # exit 0 match, 2 close match, 3 no match, 4 not possible
npx payonce-check-payee x402 <seller url> --name "Seller"  # read a seller's 402 for free, check its payTo
claude mcp add --transport http payonce https://payonce-api-n98a.onrender.com/mcp   # hosted MCP
claude mcp add payonce -- npx -y payonce-mcp                                        # local stdio bridge
```

```json
{ "mcpServers": { "payonce": { "command": "npx", "args": ["-y", "payonce-mcp"] } } }
```

```yaml
- uses: mohamedwael201193/payonce-check-payee-action@v1   # fails the step unless the payee matches
  with: { url: https://seller.example/api/paid, name: "Seller Name" }
```

More: [VERIFY.md](../VERIFY.md) · [JUDGES.md](../JUDGES.md) · [docs/DETAILS.md](DETAILS.md).
