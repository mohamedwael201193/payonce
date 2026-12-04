#!/usr/bin/env node
// payonce-pq-mcp: stdio MCP server (newline-delimited JSON-RPC 2.0) so agents verify PayOnce PQ Bridge evidence
// locally, without trusting PayOnce's server. Tools: verify_pq_receipt, verify_pq_binding, verify_pq_ledger_head, verify_pq_ledger, verify_xchain.
import { createInterface } from 'node:readline';
import { checkReceipt, checkBinding, checkHead, checkXBinding, checkLedger, DEFAULT_API } from '../src/index.mjs';

const api = process.env.PAYONCE_API_URL || DEFAULT_API;
export const TOOLS = [
  { name: 'verify_pq_receipt', description: 'Verify a PayOnce PQ Bridge payee-proof receipt (PVOPQ2) locally: ML-DSA-65 + SLH-DSA signatures against pinned keys, the hash-chained ledger entry, and the payment and payee-binding blocks re-read from Concordium testnet. Returns per-check rows and which survive Q-day. Does not make the Ed25519 payment itself quantum-safe.', inputSchema: { type: 'object', properties: { payment_tx: { type: 'string', description: '64-hex Concordium payment tx hash; omit for the latest receipt' } } } },
  { name: 'verify_pq_binding', description: 'Verify a payee\'s PQ Bridge key binding (PVOPB1) locally: ML-DSA-65 proof of possession over the statement and its on-chain registerData anchor. Use before paying: refuse if ok is false.', inputSchema: { type: 'object', properties: { account: { type: 'string' } }, required: ['account'] } },
  { name: 'verify_pq_ledger_head', description: 'Verify the ML-DSA-65 and SLH-DSA co-signatures on PayOnce\'s verdict-ledger head and the on-chain PVOK1 key anchor.', inputSchema: { type: 'object', properties: {} } },
  { name: 'verify_pq_ledger', description: 'Verify the hash-chained verdict ledger. A prev-link break is accepted only when a later PVOR1 chain_repair carries both pinned PQ signatures and a finalized registerData PVOR1 anchor; any unexplained break fails.', inputSchema: { type: 'object', properties: {} } },
  { name: 'verify_xchain', description: 'Verify an optional PVOXB1 cross-chain payee address binding: an EVM (EIP-191) or Solana (ed25519) address bound to a Concordium payee by BOTH keys (foreign key + Concordium wallet), its statement hash anchored on Concordium. The foreign signature is checked locally. Binds two identities; moves no funds; the foreign signature is not post-quantum.', inputSchema: { type: 'object', properties: { account: { type: 'string', description: 'Concordium account of the payee' }, chain: { type: 'string', enum: ['evm', 'solana'], description: 'default evm' } }, required: ['account'] } },
];
export async function callTool(name, args = {}, opts = {}) {
  const o = { api, ...opts };
  if (name === 'verify_pq_receipt') { if (args.payment_tx && !/^[0-9a-f]{64}$/i.test(args.payment_tx)) throw new Error('payment_tx must be 64 hex'); return checkReceipt({ tx: args.payment_tx ?? null, ...o }); }
  if (name === 'verify_pq_binding') return checkBinding({ account: String(args.account ?? ''), ...o });
  if (name === 'verify_pq_ledger_head') return checkHead(o);
  if (name === 'verify_pq_ledger') return checkLedger(o);
  if (name === 'verify_xchain') return checkXBinding({ account: String(args.account ?? ''), chain: args.chain ?? 'evm', ...o });
  throw new Error(`unknown tool ${name}`);
}
export async function handle(msg, opts) {
  const { id, method, params } = msg ?? {};
  if (id === undefined || id === null) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'payonce-pq-verify', version: '0.1.1' } });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') {
    try { const r = await callTool(params?.name, params?.arguments ?? {}, opts); return ok({ content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r, isError: false }); }
    catch (e) { return ok({ content: [{ type: 'text', text: String(e?.message ?? e) }], isError: true }); }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('payonce-pq-mcp')) {
  const rl = createInterface({ input: process.stdin });
  rl.on('line', async (line) => { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'); return; } const r = await handle(m); if (r) process.stdout.write(JSON.stringify(r) + '\n'); });
}
