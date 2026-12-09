// Chain-only re-runs (Concordium testnet). Everything here reads a Concordium node and nothing else:
//   demo       every published payment re-derives (PCR1) to the receipt hash its anchor carries; contracts kept nothing
//   attacks    the attack set's hash is on chain (PAS1, sent before the run); every row is re-run on the node and the
//              badge-only checker runs on the same row; the fresh rows root is compared with the anchored run (PAR1)
//   reconcile  walk the PCR1 anchors from the head back to the first: each names its payment and the anchor before it
// The published files (proof/*.json) only say WHERE to look; every verdict comes from the node.
import { readFileSync } from 'node:fs';
import { AccountAddress, ContractAddress, ReceiveName, Parameter, CcdAmount, TransactionHash, ConcordiumGRPCWebClient } from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient } from '@concordium/web-sdk/nodejs';
import { credentials } from '@grpc/grpc-js';
import { fromNode, receiptHash, canonicalJson, sha256Hex, pasBytes, parBytes, decodeAnchor, rowHash, rowsRoot } from './chain-receipt.mjs';
import { badgeOnly } from './badge-only.mjs';

export const DEFAULT_NODE = 'grpc.testnet.concordium.com:20000';
export const DEFAULT_GRPC_WEB = 'https://payonce-api-n98a.onrender.com';
export const NATIVE_PROBE_MS = 5000;
const rowStart = (c) => c?.rowStart?.();
const rowSource = (c) => c?.rowSources?.() ?? 'derived from chain';
const J = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const loadProof = (f, dir) => JSON.parse(readFileSync(dir ? `${dir}/${f}` : new URL(`../proof/${f}`, import.meta.url), 'utf8'));

/** A node client: native gRPC (default), or gRPC-web when the network blocks the native port. Reads retried on 429/UNAVAILABLE. */
export function nodeClient({ node = DEFAULT_NODE, grpcWeb = null } = {}) {
  let c;
  if (grpcWeb) c = new ConcordiumGRPCWebClient(grpcWeb.replace(/:\d+$/, ''), Number((grpcWeb.match(/:(\d+)$/) ?? [])[1] ?? 443), { timeout: 30000 });
  else { const [h, p] = node.split(':'); c = new ConcordiumGRPCNodeClient(h, Number(p ?? 20000), credentials.createSsl(), { timeout: 30000 }); }
  return new Proxy(c, { get(t, p) { const v = t[p]; if (typeof v !== 'function') return v; return async (...a) => {
    for (let i = 0; ; i++) { try { return await v.apply(t, a); } catch (e) { if (i >= 7 || !/429|Too Many|RESOURCE_EXHAUSTED|UNAVAILABLE|ECONNRESET|DEADLINE|Bad Gateway/i.test(String(e?.message ?? e))) throw e; await sleep(Math.min(15000, 800 * 2 ** i)); } }
  }; } });
}

async function txStatus(c, tx) { return J(await c.getBlockItemStatus(TransactionHash.fromHexString(tx))); }
function registered(s) { return s?.status === 'finalized' ? (s.outcome?.summary?.dataRegistered?.data ?? null) : null; }

/** demo: each published payment -> PCR1 from the node -> equals the hash its anchor carries. */
export async function demo(c, { dir } = {}) {
  const f = loadProof('chain-receipts.json', dir);
  const rows = [];
  for (const r of f.receipts) {
    rowStart(c);
    const ps = await txStatus(c, r.payment_tx);
    const rc = fromNode(ps, r.payment_tx);
    const h = rc ? receiptHash(rc) : null;
    const as = await txStatus(c, r.anchor_tx);
    const d = decodeAnchor(registered(as));
    const sender = as.outcome?.summary?.sender ?? null;
    const checks = {
      payment_final: !!rc, receipt_rederived: !!h && h === d?.receipt_hash, anchor_names_payment: d?.payment_tx === r.payment_tx,
      anchor_by_publisher: sender === f.anchor_account, prev_link: (d?.prev_anchor_tx ?? null) === (r.prev_anchor_tx ?? null),
      contract_kept_nothing: rc ? rc.held_micro === '0' : false,
    };
    rows.push({ id: r.payment_tx.slice(0, 10), ok: Object.values(checks).every(Boolean), checks, receipt_hash: h, anchor_tx: r.anchor_tx, sponsor: rc?.sponsor ?? null, fee_paid_by: rc?.sponsor ? 'sponsor' : 'sender', source: rowSource(c) });
  }
  return { ok: rows.every((r) => r.ok), passed: rows.filter((r) => r.ok).length, total: rows.length, rows };
}

/** reconcile: walk PCR1 anchors from head to the first; every anchor's payment re-derives to its receipt hash. */
export async function reconcile(c, { dir, head } = {}) {
  const f = loadProof('chain-receipts.json', dir);
  let cur = head ?? f.head; const rows = []; const seen = new Set();
  while (cur && !seen.has(cur) && rows.length < 500) {
    seen.add(cur);
    rowStart(c);
    const as = await txStatus(c, cur);
    const d = decodeAnchor(registered(as));
    const sender = as.outcome?.summary?.sender ?? null;
    if (!d || d.tag !== 'PCR1') { rows.push({ anchor_tx: cur, ok: false, why: 'not a PCR1 anchor' }); break; }
    const rc = fromNode(await txStatus(c, d.payment_tx), d.payment_tx);
    const ok = !!rc && receiptHash(rc) === d.receipt_hash && sender === f.anchor_account && rc.held_micro === '0';
    rows.push({ anchor_tx: cur, payment_tx: d.payment_tx, receipt_hash: d.receipt_hash, ok, payer: rc?.sender ?? null, paid: rc?.payouts ?? [], sponsor: rc?.sponsor ?? null, source: rowSource(c) });
    cur = d.prev_anchor_tx;
  }
  const reachedFirst = cur == null;
  const listed = new Set(f.receipts.map((r) => r.payment_tx));
  const walked = new Set(rows.map((r) => r.payment_tx));
  const missing = [...listed].filter((t) => !walked.has(t));
  return { ok: reachedFirst && rows.every((r) => r.ok) && missing.length === 0, reached_first_anchor: reachedFirst, missing_from_walk: missing, passed: rows.filter((r) => r.ok).length, total: rows.length, rows };
}

/** attacks: the set is anchored (PAS1) before the anchored run (PAR1); every row re-runs on the node, badge-only on the same row. */
export async function attacks(c, { dir } = {}) {
  const set = loadProof('attack-set.json', dir);
  const run = loadProof('attack-run.json', dir);
  const setHash = sha256Hex(canonicalJson(set));
  const pas = await txStatus(c, run.set_anchor_tx);
  const par = await txStatus(c, run.run_anchor_tx);
  const pasOk = registered(pas) === pasBytes(setHash);
  const parOk = registered(par) === parBytes(setHash, run.rows_root);
  const order = pas.outcome && par.outcome ? await blockOrder(c, pas.outcome.blockHash, par.outcome.blockHash) : null;
  const rows = [];
  for (const a of set.attacks) {
    rowStart(c);
    let got, refused;
    if (a.kind === 'recorded') {
      const s = await txStatus(c, a.tx); const rr = s.outcome?.summary?.rejectReason; const code = rr?.rejectReason ?? rr?.contents?.rejectReason;
      refused = !!rr; got = code != null ? Number(code) : (refused ? rr.tag : 'accepted');
    } else {
      const i = a.invoke; const [ix, sx] = i.contract.slice(1, -1).split(',');
      const r = await c.invokeContract({ invoker: AccountAddress.fromBase58(i.invoker), contract: ContractAddress.create(BigInt(ix), BigInt(sx)), method: ReceiveName.fromString(i.entrypoint), parameter: Parameter.fromHexString(i.parameter_hex), amount: CcdAmount.fromMicroCcd(BigInt(i.amount_micro)) });
      if (r.tag === 'success') { refused = false; got = 'accepted'; } else { refused = true; const code = r.reason?.rejectReason ?? r.reason?.contents?.rejectReason; got = code != null ? Number(code) : r.reason?.tag ?? 'rejected'; }
    }
    const pass = a.expect.includes('accepted') ? got === 'accepted' : refused && a.expect.includes(got);
    const b = await badgeOnly(c, a.badge_subject);
    const row = { id: a.id, title: a.title, source: 'derived from chain', expected: a.expect, got, refused, pass, badge_only: b.decision, badge_detail: b.detail };
    row.row_hash = rowHash(setHash, row);
    if (c?.layered) row.read_via = rowSource(c);
    rows.push(row);
  }
  const freshRoot = rowsRoot(rows.map((r) => r.row_hash));
  const attackRows = rows.filter((r) => !r.expected.includes('accepted'));
  return {
    ok: pasOk && parOk && rows.every((r) => r.pass) && order !== false,
    set_sha256: setHash, set_anchor_tx: run.set_anchor_tx, set_anchor_ok: pasOk, run_anchor_tx: run.run_anchor_tx, run_anchor_ok: parOk, set_anchored_before_run: order,
    fresh_rows_root: freshRoot, matches_anchored_run: freshRoot === run.rows_root,
    refused: attackRows.filter((r) => r.refused).length, refused_with_expected_code: attackRows.filter((r) => r.pass).length, attacks: attackRows.length, badge_only_stops: attackRows.filter((r) => r.badge_only === 'stops').length,
    passed: rows.filter((r) => r.pass).length, total: rows.length, rows,
  };
}

async function blockOrder(c, a, b) {
  try {
    const { BlockHash } = await import('@concordium/web-sdk');
    const ha = J(await c.getBlockInfo(BlockHash.fromHexString(a))).blockHeight; const hb = J(await c.getBlockInfo(BlockHash.fromHexString(b))).blockHeight;
    return BigInt(ha) <= BigInt(hb);
  } catch { return null; }
}

/** True when the native gRPC node answers within ms (TLS connect + one consensus read). */
export async function nativeNodeReachable(node = DEFAULT_NODE, ms = NATIVE_PROBE_MS) {
  const [h, p] = node.split(':');
  let c;
  try { c = new ConcordiumGRPCNodeClient(h, Number(p ?? 20000), credentials.createSsl(), { timeout: ms }); } catch { return false; }
  let timer;
  try {
    await Promise.race([
      c.getConsensusStatus(),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('probe timeout')), ms); }),
    ]);
    return true;
  } catch { return false; } finally { clearTimeout(timer); try { c.close?.(); } catch {} }
}

/**
 * Pick the chain transport. An explicit --grpc-web / --node is honoured as given. Otherwise the native node is probed
 * (about 5 s); when it is unreachable the PayOnce gRPC-web relay is used instead. `switched` says the relay was chosen
 * automatically, so the CLI prints one neutral line.
 */
export async function autoNodeClient({ node = DEFAULT_NODE, grpcWeb = null, explicitNode = false, probe = nativeNodeReachable } = {}) {
  if (grpcWeb) return { client: nodeClient({ grpcWeb }), via: `gRPC-web ${grpcWeb}`, switched: false, mode: 'grpc-web' };
  if (!explicitNode && !(await probe(node))) return { client: nodeClient({ grpcWeb: DEFAULT_GRPC_WEB }), via: `gRPC-web relay ${DEFAULT_GRPC_WEB}`, switched: true, mode: 'grpc-web' };
  return { client: nodeClient({ node }), via: `node ${node}`, switched: false, mode: 'native' };
}
