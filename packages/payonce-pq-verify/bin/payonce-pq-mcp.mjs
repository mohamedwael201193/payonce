#!/usr/bin/env node
// payonce-pq-mcp: stdio MCP server (newline-delimited JSON-RPC 2.0) so agents verify PayOnce PQ Bridge evidence
// locally, without trusting PayOnce's server. Tools: verify_pq_receipt, verify_pq_binding, verify_pq_ledger_head, verify_pq_ledger, verify_xchain,
// and CPQR-1 (Concordium PQ Release): concordium_pq_keygen, concordium_pq_sign_register, concordium_pq_sign_release,
// concordium_pq_verify_release (v1 and v1.1), concordium_pq_vault_status, concordium_pq_get_mandate, concordium_pq_check_payment. Signing is local; no tool sends a transaction.
import { createInterface } from 'node:readline';
import { checkReceipt, checkBinding, checkHead, checkXBinding, checkLedger, DEFAULT_API } from '../src/index.mjs';
import { resolvePqReceiptTx, unknownArgs } from '../src/tool-args.mjs';
import { keygenTool, signRegisterTool, signReleaseTool, verifyReleaseTool, vaultStatusTool, getMandateTool, checkPaymentTool } from '../src/cpqr-tools.mjs';

const api = process.env.PAYONCE_API_URL || DEFAULT_API;
export const TOOLS = [
  { name: 'verify_pq_receipt', description: 'Verify a PayOnce PQ Bridge payee-proof receipt (PVOPQ2) locally: ML-DSA-65 + SLH-DSA signatures against pinned keys, the hash-chained ledger entry, and the payment and payee-binding blocks re-read from Concordium testnet. Returns per-check rows and which survive Q-day. The Ed25519 signature on the payment itself is unchanged.', inputSchema: { type: 'object', properties: { payment_tx: { type: 'string', description: '64-hex Concordium payment tx hash; omit every argument for the latest receipt' }, tx: { type: 'string', description: 'alias of payment_tx' }, tx_hash: { type: 'string', description: 'alias of payment_tx' } }, additionalProperties: false } },
  { name: 'verify_pq_binding', description: 'Verify a payee\'s PQ Bridge key binding (PVOPB1) locally: ML-DSA-65 proof of possession over the statement and its on-chain registerData anchor. Use before paying: refuse if ok is false.', inputSchema: { type: 'object', properties: { account: { type: 'string' } }, required: ['account'] } },
  { name: 'verify_pq_ledger_head', description: 'Verify the ML-DSA-65 and SLH-DSA co-signatures on PayOnce\'s verdict-ledger head and the on-chain PVOK1 key anchor.', inputSchema: { type: 'object', properties: {} } },
  { name: 'verify_pq_ledger', description: 'Verify the hash-chained verdict ledger. A prev-link break is accepted only when a later PVOR1 chain_repair carries both pinned PQ signatures and a finalized registerData PVOR1 anchor; any unexplained break fails.', inputSchema: { type: 'object', properties: {} } },
  { name: 'verify_xchain', description: 'Verify an optional PVOXB1 cross-chain payee address binding: an EVM (EIP-191) or Solana (ed25519) address bound to a Concordium payee by BOTH keys (foreign key + Concordium wallet), its statement hash anchored on Concordium. The foreign signature is checked locally. Binds two identities; moves no funds; the foreign signature is not post-quantum.', inputSchema: { type: 'object', properties: { account: { type: 'string', description: 'Concordium account of the payee' }, chain: { type: 'string', enum: ['evm', 'solana'], description: 'default evm' } }, required: ['account'] } },
  { name: 'concordium_pq_keygen', description: 'CPQR-1 (Concordium PQ Release): create a hash-based post-quantum release key (WOTS+ w=16 / SHA-256 under a Merkle tree of 2^height one-time keys). Writes the secret key file locally (mode 600, never overwrites) and returns the public key (alg, root, seed, height).', inputSchema: { type: 'object', properties: { key_file: { type: 'string', description: 'path for the secret key file (keep it out of any repo)' }, height: { type: 'integer', minimum: 1, maximum: 20, description: 'default 10 (1024 one-time keys)' } }, required: ['key_file'] } },
  { name: 'concordium_pq_sign_register', description: 'CPQR-1: build the register_pq_key parameter for a CPQR-1 vault: the public key plus a proof of possession signed with one-time key 0, bound to the vault and the owner account. Local; sends nothing.', inputSchema: { type: 'object', properties: { key_file: { type: 'string' }, vault: { type: 'string', description: '<index,subindex>; default the PayOnce testnet vault' }, owner: { type: 'string', description: 'Concordium account that will send register_pq_key' } }, required: ['key_file', 'owner'] } },
  { name: 'concordium_pq_sign_release', description: 'CPQR-1: sign a release of a vault lock with the next unused one-time key and return the ReleaseParam hex for concordium_pq_vault.release. The key file advances before the signature is returned, so a one-time key never signs two messages. For the PayOnce vault the digest is first cross-checked against the contract release_digest view. Local signing; sends nothing.', inputSchema: { type: 'object', properties: { key_file: { type: 'string' }, vault: { type: 'string' }, owner: { type: 'string', description: 'lock owner account' }, lock_id: { type: 'integer' }, seller: { type: 'string' }, payee: { type: 'string' }, amount_micro_ccd: { type: 'string' }, payable_ref: { type: 'string', description: '64 hex' }, check_api: { type: 'boolean' } }, required: ['key_file', 'owner', 'lock_id', 'seller', 'payee', 'amount_micro_ccd', 'payable_ref'] } },
  { name: 'concordium_pq_verify_release', description: 'CPQR-1 / CPQR-1.1: verify a ReleaseParam (WOTS+ one-time signature + Merkle path to the registered root) for a lock. Fully local when root, seed, height, owner, amount and payable_ref are given; pass network + contract (or version "v1.1") for a v1.1 digest. Otherwise the PayOnce API reads the on-chain key and lock and verifies.', inputSchema: { type: 'object', properties: { param_hex: { type: 'string' }, lock_id: { type: 'integer' }, vault: { type: 'string' }, owner: { type: 'string' }, root: { type: 'string' }, seed: { type: 'string' }, height: { type: 'integer' }, amount_micro_ccd: { type: 'string' }, amount_micro: { type: 'string' }, payable_ref: { type: 'string' }, network: { type: 'string', description: 'testnet genesis hash, or "testnet"/"mainnet"; enables v1.1 local verify' }, contract: { type: 'string', description: '<index,subindex> of the CPQR-1.1 module' }, version: { type: 'string', description: '"v1.1" for the live module, "v1" for history' } }, required: ['param_hex'] } },
  { name: 'concordium_pq_vault_status', description: 'CPQR-1.1: live state of the PayOnce reference vault on Concordium testnet: balance, locks, releases, refused attempts recorded on chain, the registered post-quantum root and the next unused one-time key.', inputSchema: { type: 'object', properties: {} } },
  { name: 'concordium_pq_get_mandate', description: 'CPQR-1.1: read one PQ Agent Mandate from the live contract (owner, agent, caps, allowlist, spent, nonce, epoch, active). Read-only; never pays.', inputSchema: { type: 'object', properties: { mandate_id: { type: 'integer', minimum: 0 } }, required: ['mandate_id'] } },
  { name: 'concordium_pq_check_payment', description: 'CPQR-1.1: dry-run a pay decision against a mandate. Returns green (allowed, remaining budget) or red (code + reason). Read-only: never pays and does not consume the nonce.', inputSchema: { type: 'object', properties: { mandate_id: { type: 'integer', minimum: 0 }, nonce: { type: 'integer', minimum: 0 }, rail: { type: 'string', enum: ['ccd', 'x402', 'plt'] }, seller: { type: 'string' }, payee: { type: 'string' }, amount_micro: { type: 'string' }, reference: { type: 'string' } }, required: ['mandate_id', 'seller', 'payee', 'amount_micro'] } },
];
export async function callTool(name, args = {}, opts = {}) {
  const o = { api, ...opts };
  if (name === 'verify_pq_receipt') {
    const r = resolvePqReceiptTx(args);
    if (r.error) throw new Error(r.error);
    return checkReceipt({ tx: r.tx, ...o });
  }
  const tool = TOOLS.find((t) => t.name === name);
  if (tool?.inputSchema?.additionalProperties === false) {
    const unknown = unknownArgs(args, Object.keys(tool.inputSchema.properties ?? {}));
    if (unknown.length) throw new Error(`unknown argument(s) for ${name}: ${unknown.join(', ')}`);
  }
  if (name === 'verify_pq_binding') return checkBinding({ account: String(args.account ?? ''), ...o });
  if (name === 'verify_pq_ledger_head') return checkHead(o);
  if (name === 'verify_pq_ledger') return checkLedger(o);
  if (name === 'verify_xchain') return checkXBinding({ account: String(args.account ?? ''), chain: args.chain ?? 'evm', ...o });
  if (name === 'concordium_pq_keygen') return keygenTool(args);
  if (name === 'concordium_pq_sign_register') return signRegisterTool(args);
  if (name === 'concordium_pq_sign_release') return signReleaseTool({ api: o.api, ...args }, opts);
  if (name === 'concordium_pq_verify_release') return verifyReleaseTool({ api: o.api, ...args }, opts);
  if (name === 'concordium_pq_vault_status') return vaultStatusTool({ api: o.api }, opts);
  if (name === 'concordium_pq_get_mandate') return getMandateTool({ api: o.api, ...args }, opts);
  if (name === 'concordium_pq_check_payment') return checkPaymentTool({ api: o.api, ...args }, opts);
  throw new Error(`unknown tool ${name}`);
}
export async function handle(msg, opts) {
  const { id, method, params } = msg ?? {};
  if (id === undefined || id === null) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'payonce-pq-verify', version: '0.3.2' } });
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
