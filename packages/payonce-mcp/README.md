# payonce-mcp

Stdio **MCP server** for PayOnce's **Verification of Payee** and **CPQR-1.1 mandate reads** on Concordium **testnet**. Add it to Claude Desktop, Cursor or any MCP client.
It is a zero-dependency bridge to the hosted endpoint `https://payonce-api-n98a.onrender.com/mcp`. **Read-only: it never pays.**

## Install

```sh
claude mcp add payonce -- npx -y payonce-mcp                                        # Claude Code, local stdio
claude mcp add --transport http payonce https://payonce-api-n98a.onrender.com/mcp   # Claude Code, hosted, no install
```

Cursor (`.cursor/mcp.json`) and Claude Desktop (`claude_desktop_config.json`):

```json
{ "mcpServers": { "payonce": { "command": "npx", "args": ["-y", "payonce-mcp"] } } }
```

Any MCP client that takes a URL can use the hosted server directly: `https://payonce-api-n98a.onrender.com/mcp` (Streamable HTTP).

Tools: `check_payee` (MATCH / CLOSE_MATCH / NO_MATCH / UNVERIFIED; pass `network: "mainnet"` for a read-only identity check), `check_x402_seller` (reads a seller's 402 for free and checks its payTo),
`get_payee_card`, `check_agent_badge` (Concordium Badge of another agent; `network`: testnet or mainnet, detected from the id when omitted), plus `list_payables`, `check_payable`, `receipt`, and CPQR-1.1 `concordium_pq_get_mandate`, `concordium_pq_check_payment`, `concordium_pq_verify_release`.

Rule for the agent: pay only on MATCH. "Not possible" (UNVERIFIED) is refused, with nothing offered to sign. A person decides on CLOSE_MATCH. Never pay on NO_MATCH.
The zero-knowledge name proof is checked by a keyless verifier anyone can re-run. A company Match uses a business identity (testnet: Test IDP (Business)).

Env: `PAYONCE_MCP_URL` to point at another deployment. Source: github.com/mohamedwael201193/payonce/tree/main/packages/payonce-mcp. Apache-2.0.

## Official MCP Registry

Listed as [`io.github.mohamedwael201193/payonce-check-payee`](https://registry.modelcontextprotocol.io/?q=io.github.mohamedwael201193%2Fpayonce-check-payee) (v0.2.2). Hosted MCP at `https://payonce-api-n98a.onrender.com/mcp`, or local stdio via `npx -y payonce-mcp`.


## 0.2.2

- `check_agent_badge` takes `network` (`testnet` | `mainnet`); when omitted it is detected from the badge token address or owner account.
- The hosted server reports `serverInfo.version` 0.2.2 on `initialize`.

## 0.2.1

- `verify_pq_receipt` accepts `tx` and `tx_hash` as aliases of `payment_tx`.
- An argument a tool does not know returns an error (`bad_argument`) instead of being ignored, so a call never answers about a different receipt.
- The hosted server reports `serverInfo.version` 0.2.1 on `initialize`.
