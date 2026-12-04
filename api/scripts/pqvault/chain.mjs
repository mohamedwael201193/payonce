// CPQR-1 operator helpers (testnet only). Node reads/sends go through the PayOnce gRPC-web relay
// (or PAYONCE_GRPC_HOST for a direct node). The signing key is read in-process from the env file
// named by PAYONCE_KEY_ENV_FILE (or CONCORDIUM_WALLET_PRIVATE_KEY) and never printed.
// Every submitted tx hash is appended to a journal BEFORE waiting, and a tx that is not finalized
// stops the run: it is never resubmitted.
import { ConcordiumGRPCWebClient } from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient } from '@concordium/web-sdk/nodejs';
import { AccountAddress, Transaction, TransactionExpiry, buildBasicAccountSigner, TransactionHash } from '@concordium/web-sdk';
import { credentials } from '@grpc/grpc-js';
import fs from 'node:fs';

export const J = (o) => JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
export const hex = (b) => Buffer.from(b).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Reads are retried on rate limiting (the public node rate-limits shared egress IPs). sendTransaction is
// never retried: its outcome is handled once by send() below.
const RETRYABLE = /RESOURCE_EXHAUSTED|Too Many|UNAVAILABLE|502|503|ECONNRESET|fetch failed/i;
function withReadRetry(c) {
  return new Proxy(c, { get(t, k) {
    const v = t[k];
    if (typeof v !== 'function' || k === 'sendTransaction' || k === 'sendBlockItem' || k === 'sendRawAccountTransaction') return typeof v === 'function' ? v.bind(t) : v;
    return async (...a) => { for (let i = 0; ; i++) { try { return await v.apply(t, a); } catch (e) { if (i >= 8 || !RETRYABLE.test(`${e?.code} ${e?.message}`)) throw e; await sleep(1500 * (i + 1)); } } };
  } });
}
export function client() {
  if (process.env.PAYONCE_GRPC_HOST) return withReadRetry(new ConcordiumGRPCNodeClient(process.env.PAYONCE_GRPC_HOST, Number(process.env.PAYONCE_GRPC_PORT ?? 20000), credentials.createSsl()));
  const relay = new URL(process.env.PAYONCE_NODE_RELAY ?? 'https://payonce-api-n98a.onrender.com');
  return withReadRetry(new ConcordiumGRPCWebClient(`${relay.protocol}//${relay.hostname}`, Number(relay.port || 443), { timeout: 60000 }));
}

function readEnvFile(p) {
  const out = {};
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
  }
  return out;
}

/** Operator account: { address, signer }. Never returns or prints the key itself. */
export function operator() {
  let key = process.env.CONCORDIUM_WALLET_PRIVATE_KEY ?? '';
  let address = process.env.PAYONCE_OPERATOR_ADDRESS ?? '';
  if (process.env.PAYONCE_KEY_ENV_FILE) {
    const e = readEnvFile(process.env.PAYONCE_KEY_ENV_FILE);
    key ||= e.private_key ?? e.CONCORDIUM_WALLET_PRIVATE_KEY ?? '';
    address ||= e.address_wallet ?? '';
  }
  key = key.replace(/^0x/, '').trim();
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw new Error('operator key missing or malformed (nothing printed)');
  return { address: AccountAddress.fromBase58(address), signer: buildBasicAccountSigner(key) };
}

export function operatorAddress() {
  if (process.env.PAYONCE_OPERATOR_ADDRESS) return process.env.PAYONCE_OPERATOR_ADDRESS;
  return readEnvFile(process.env.PAYONCE_KEY_ENV_FILE).address_wallet;
}

const JOURNAL = process.env.PQV_JOURNAL ?? new URL('../../../docs/proof/cpqr-vault-journal.jsonl', import.meta.url);

/** Sign, send once, journal, wait for finalization. Exits(2) on an unknown outcome (never resends).
 *  `make(header)` returns the built (unsigned) transaction for this header. */
export async function send(c, op, make, label) {
  // next nonce including pending txs (the operator account may be used by other PayOnce jobs)
  const nonce = (await c.getNextAccountNonce(op.address)).nonce;
  const header = { sender: op.address, nonce, expiry: TransactionExpiry.fromDate(new Date(Date.now() + 10 * 60 * 1000)) };
  const fin = await Transaction.signAndFinalize(make(header), op.signer);
  let h;
  try { h = await c.sendTransaction(fin); }
  catch (e) {
    fs.appendFileSync(JOURNAL, J({ at: new Date().toISOString(), label, nonce: String(nonce.value ?? nonce), state: 'send_error_unknown', error: String(e?.message ?? e).slice(0, 200) }) + '\n');
    console.log(`[${label}] send error, outcome UNKNOWN (nonce ${String(nonce.value ?? nonce)}) - STOP, do not resubmit`); process.exit(2);
  }
  const hashHex = hex(h.buffer);
  fs.appendFileSync(JOURNAL, J({ at: new Date().toISOString(), label, tx: hashHex, state: 'submitted' }) + '\n');
  console.log(`[${label}] sent ${hashHex}`);
  let status = null;
  for (let i = 0; i < 120; i++) {
    await sleep(2500);
    try { status = await c.getBlockItemStatus(h); } catch { continue; }
    if (status.status === 'finalized') break;
  }
  const s = JSON.parse(J(status ?? {}));
  if (s.status !== 'finalized') {
    fs.appendFileSync(JOURNAL, J({ at: new Date().toISOString(), label, tx: hashHex, state: `unknown:${s.status}` }) + '\n');
    console.log(`[${label}] NOT finalized (${s.status}) - STOP, do not resubmit; check ${hashHex}`); process.exit(2);
  }
  const sum = s.outcome?.summary ?? {};
  const ok = !sum.rejectReason && sum.transactionType !== 'failed';
  fs.appendFileSync(JOURNAL, J({ at: new Date().toISOString(), label, tx: hashHex, state: 'finalized', ok, energy: sum.energyCost, cost: sum.cost, block: s.outcome?.blockHash }) + '\n');
  console.log(`[${label}] finalized ${hashHex} ok=${ok} energy=${sum.energyCost?.value ?? sum.energyCost} cost=${(Number(sum.cost ?? 0) / 1e6).toFixed(6)} CCD`);
  return { hash: hashHex, s, sum, ok };
}

export async function txStatus(c, h) { return JSON.parse(J(await c.getBlockItemStatus(TransactionHash.fromHexString(h)))); }
