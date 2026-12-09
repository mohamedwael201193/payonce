// Wiring for the History Witness (PVOHR1), owner-bound PQ keys (PVOK2), PQ readiness and their HTTP routes.
//   GET /api/history/roots                      signed roots, newest first (no signatures; statements included)
//   GET /api/history/root/:n|latest             one root with both signatures and the public keys
//   GET /api/history/inclusion/:recordId[?root] RFC 6962 inclusion proof (recordId = ledger seq, entry hash, PQ record hash or payment tx)
//   GET /api/history/consistency?from=&to=      RFC 6962 consistency proof between two roots
//   GET /api/pq/agent-keys  (+ /.well-known/agent-keys.json)   agent-keys/v1 with PVOK2 owner bindings
//   GET /api/pq/readiness?account=|agent_id=|url=&network=testnet   check_pq_readiness (read-only)
import { createHash } from 'node:crypto';
import { createHistoryWitness, HistoryError, HOUR_MS } from './history-witness.mjs';
import { cosignHooks } from './cosign.mjs';
import { verifyInclusion } from './history-merkle.mjs';
import { slh192KeysFrom, publicInfo, sign2, verify2, ML_ALG, SLH192_ALG } from './history-keys.mjs';
import { kvGet, kvPut, kvPutIfAbsent, kvList } from './store.mjs';
import { isPostgres, getPool } from './db.mjs';
import { sendRegisterData } from './vop-anchor-wiring.mjs';
import { vClient } from './consent.mjs';
import { retryingReads } from './node-retry.mjs';
import { pq, pqAttest, pqBind } from './vop-routes.mjs';
import { verifyReceipt as verifyPqReceipt } from './pq-verify.mjs';

const WALLET_PROXY = 'https://wallet-proxy.testnet.concordium.com';
const CCDSCAN = 'https://api-ccdscan.testnet.concordium.com/api/graphql';
const sha = (s) => createHash('sha256').update(s).digest('hex');
const pad = (n) => String(n).padStart(10, '0');
const ACCOUNT = /^[1-9A-HJ-NP-Za-km-z]{50}$/;

// ---- root signer: ML-DSA-65 (the PayOnce record key) + SLH-DSA-SHA2-192s ----
let signerCache;
export async function rootSigner() {
  if (signerCache !== undefined) return signerCache;
  const p = await pq();
  let slh = null;
  try { slh = slh192KeysFrom({ seedHex: process.env.PQ_SEED_HEX, secret: process.env.CONCORDIUM_WALLET_PRIVATE_KEY }); } catch { slh = null; }
  signerCache = p?.keys && slh ? {
    sign: (msg) => sign2(p.keys, slh, msg),
    publicKeys: () => ({ ml_dsa_65: publicInfo(ML_ALG, p.keys.publicKey), slh_dsa_sha2_192s: publicInfo(SLH192_ALG, slh.publicKey) }),
  } : null;
  return signerCache;
}

async function wpStatus(h) {
  const r = await fetch(`${WALLET_PROXY}/v0/submissionStatus/${h}`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`wallet-proxy ${r.status}`);
  return r.json();
}
async function ccdscanBlock(hash) {
  const r = await fetch(CCDSCAN, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: `{ blockByBlockHash(blockHash:"${hash}"){ blockHeight finalized } }` }), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`ccdscan ${r.status}`);
  return (await r.json())?.data?.blockByBlockHash ?? null;
}
const hexOf = (h) => (typeof h === 'string' ? h : (h?.toJSON?.() ?? Buffer.from(h?.buffer ?? h ?? []).toString('hex')));

/** Last finalized block from a node, confirmed by a second, independent source (the CCDScan indexer). */
async function checkpoint() {
  const c = retryingReads(vClient());
  const cs = await c.getConsensusStatus();
  let height = String(cs.lastFinalizedBlockHeight);
  let block_hash = String(hexOf(cs.lastFinalizedBlock)).toLowerCase();
  let read_from = 'Concordium testnet node (getConsensusStatus, last finalized block)';
  const confirm = async (tries) => {
    for (let i = 0; i < tries; i++) {
      const b = await ccdscanBlock(block_hash).catch(() => null);
      if (b && String(b.blockHeight) === height && b.finalized) return { source: 'CCDScan indexer (api-ccdscan.testnet.concordium.com)', height, finalized: true };
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 5000));
    }
    return null;
  };
  let confirmed_by = await confirm(4);
  if (!confirmed_by) {
    // The indexer trails the node by a few blocks: take a finalized block 30 heights back and confirm that one.
    const h2 = BigInt(cs.lastFinalizedBlockHeight) - 30n;
    const hs = await c.getBlocksAtHeight(h2).catch(() => []);
    if (hs?.[0]) { height = String(h2); block_hash = String(hexOf(hs[0])).toLowerCase(); read_from = 'Concordium testnet node (getBlocksAtHeight, 30 below the last finalized block)'; confirmed_by = await confirm(3); }
  }
  return { height, block_hash, read_from, confirmed_by };
}

async function leafRows(after) {
  if (isPostgres()) {
    const r = await getPool().query(
      `SELECT payload->>'seq' AS seq, payload->>'hash' AS hash, payload->'entry'->>'kind' AS kind, payload->'entry'->>'payment_tx' AS payment_tx,
              payload->'entry'->>'record_sha256' AS record_sha256, payload->'entry'->>'payee' AS payee
         FROM payonce_kv WHERE ns = 'vop_ledger' AND key LIKE 'e:%' AND key > $1 ORDER BY key`, [`e:${pad(after)}`]);
    return r.rows;
  }
  return (await kvList('vop_ledger')).filter((x) => String(x.key).startsWith('e:') && x.value.seq > after).map((x) => x.value)
    .sort((a, b) => a.seq - b.seq).map((v) => ({ seq: v.seq, hash: v.hash, kind: v.entry?.kind, payment_tx: v.entry?.payment_tx, record_sha256: v.entry?.record_sha256, payee: v.entry?.payee }));
}

export const history = createHistoryWitness({
  kv: { get: kvGet, put: kvPut, putIfAbsent: kvPutIfAbsent },
  leafRows,
  ledgerRow: (seq) => kvGet('vop_ledger', `e:${pad(seq)}`),
  rootSigner,
  checkpoint,
  send: sendRegisterData,
  txStatus: wpStatus,
});

// Pay-time trigger: a NEW PVOPQ2 record (higher ledger seq than any seen) schedules a debounced root.
let lastPqSeq = 0;
const origAttest = pqAttest.attest.bind(pqAttest);
pqAttest.attest = async (...a) => {
  const r = await origAttest(...a);
  const s = Number(r?.ledger?.seq ?? 0);
  // A record built by this call (not an existing one handed back) is new by definition, also the first one after a
  // restart. (The old check read r.issued_at, which a PVOPQ2 receipt does not carry, so the first record after every
  // restart never scheduled a root.)
  if (s > lastPqSeq) { lastPqSeq = s; if (!r?.existing) history.onPayRecord(); }
  return r;
};

// A co-signer approval is a ledger leaf too: it schedules the same debounced root, so the newest approval is covered within a minute.
cosignHooks.onLedger = () => history.onPayRecord();

let loop = null;
export function startHistoryLoop() {
  if (loop || process.env.PAYONCE_HISTORY_OFF === '1') return;
  const run = () => history.tick().catch((e) => console.error(`[history] tick: ${String(e?.message ?? e).slice(0, 200)}`));
  setTimeout(run, 60_000).unref?.();
  loop = setInterval(run, 2 * 60_000); loop.unref?.();
}

// ---- PVOK2: owner-bound PQ keys ----
export const REGISTRY = '<12802,0>';
export const PVOK2_AGENTS = [
  { agent_id: 1488, role: 'buyer agent', owner: '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs' },
  { agent_id: 1714, role: 'business-owned agent (devmo, Test IDP Business)', owner: '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue' },
];
/** registerData "PVOK2" + sha256(statement), each sent once by the agent's registry owner account. */
export const PVOK2_ANCHORS = { 1488: '08c43dc37827478333b37039ab506224aadee912d586bb6b7cffa3048ea2b2ca', 1714: '048177060a4c9f71dc36b25e4513b6290de5fd71b921225b4f84e734a4fd1658' };

export function pvok2Statement({ agent_id, owner, fp }) {
  return `PVOK2|testnet|registry:${REGISTRY}|agent:${agent_id}|owner:${owner}|ML-DSA-65:${fp.ml}|SLH-DSA-SHA2-128f:${fp.slh128}|SLH-DSA-SHA2-192s:${fp.slh192}`;
}
export const pvok2AnchorHex = (statement) => Buffer.concat([Buffer.from('PVOK2'), Buffer.from(sha(statement), 'hex')]).toString('hex');

let keysDocP = null;
export function agentKeys() {
  keysDocP ??= (async () => {
    const p = await pq(); const s = await rootSigner();
    if (!p?.keys || !p?.slh || !s) throw new HistoryError(503, 'pq_unavailable', 'PQ signer not available.');
    const ml = p.m.publicKeyInfo(p.keys); const s128 = p.m.slhPublicKeyInfo(p.slh); const s192 = s.publicKeys().slh_dsa_sha2_192s;
    const fp = { ml: ml.public_key_sha256, slh128: s128.public_key_sha256, slh192: s192.public_key_sha256 };
    const bindings = [];
    for (const a of PVOK2_AGENTS) {
      const statement = pvok2Statement({ ...a, fp });
      const k = `pvok2:${a.agent_id}:${sha(statement).slice(0, 16)}`;
      let poss = await kvGet('agent_keys', k).catch(() => null);
      if (!poss) { poss = { possession: s.sign(statement) }; await kvPutIfAbsent('agent_keys', k, poss); poss = (await kvGet('agent_keys', k)) ?? poss; }
      bindings.push({ format: 'PVOK2', network: 'testnet', registry: REGISTRY, agent_id: a.agent_id, role: a.role, owner: a.owner, statement, statement_sha256: sha(statement),
        possession: poss.possession, anchor: { data_hex: pvok2AnchorHex(statement), tx_hash: PVOK2_ANCHORS[a.agent_id] ?? null, sent_by: a.owner } });
    }
    return {
      format: 'agent-keys/v1', issuer: 'PayOnce', network: 'testnet',
      keys: [
        { use: 'PVOPQ2 payment records, PVOHR1 history roots', ...ml },
        { use: 'PVOPQ2 payment records', ...s128 },
        { use: 'PVOHR1 history roots, PVOK2 possession', ...s192 },
      ],
      fingerprints: { 'ML-DSA-65': fp.ml, 'SLH-DSA-SHA2-128f': fp.slh128, 'SLH-DSA-SHA2-192s': fp.slh192 },
      key_anchor: { format: 'PVOK1', tx_hash: '498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984' },
      bindings,
      history: { roots: '/api/history/roots', spec: 'https://github.com/mohamedwael201193/payonce/blob/main/PQ_SPEC.md' },
      note: 'Post-quantum signed. Each PVOK2 statement is signed by the PQ keys (possession) and its SHA-256 is anchored on Concordium testnet by the registry owner account of the agent.',
    };
  })().catch((e) => { keysDocP = null; throw e; });
  return keysDocP;
}

/** Verify an agent-keys/v1 document: possession signatures, fingerprints, and (optionally) the on-chain owner anchors. */
export async function verifyAgentKeysDoc(doc, { chain = wpStatus } = {}) {
  const checks = [];
  const keyBy = Object.fromEntries((doc?.keys ?? []).map((k) => [k.alg, k]));
  for (const k of doc?.keys ?? []) checks.push({ id: `fp:${k.alg}`, ok: sha(Buffer.from(k.public_key_b64 ?? '', 'base64')) === k.public_key_sha256, label: `${k.alg} public key matches its fingerprint` });
  for (const b of doc?.bindings ?? []) {
    const ml = keyBy[ML_ALG]; const s192 = keyBy[SLH192_ALG];
    const sigs = b.possession ?? [];
    const okPos = !!ml && !!s192 && sigs.length === 2 && verify2(sigs.find((x) => x.alg === ML_ALG), b.statement, ml.public_key_b64) && verify2(sigs.find((x) => x.alg === SLH192_ALG), b.statement, s192.public_key_b64);
    checks.push({ id: `possession:${b.agent_id}`, ok: okPos, label: `Agent #${b.agent_id}: both PQ keys signed the PVOK2 statement (possession)` });
    const names = String(b.statement).includes(`owner:${b.owner}`) && Object.values(doc.fingerprints ?? {}).every((f) => String(b.statement).includes(f));
    checks.push({ id: `statement:${b.agent_id}`, ok: names, label: `Agent #${b.agent_id}: the statement names the owner and every key fingerprint` });
    if (chain) {
      const st = b.anchor?.tx_hash ? await chain(b.anchor.tx_hash).catch(() => null) : null;
      checks.push({ id: `anchor:${b.agent_id}`, ok: st?.status === 'finalized' && st?.outcome === 'success' && st?.sender === b.owner && String(st?.registeredData ?? '').toLowerCase() === pvok2AnchorHex(b.statement),
        label: `Agent #${b.agent_id}: its registry owner anchored sha256(statement) on chain`, tx: b.anchor?.tx_hash ?? null });
    }
  }
  return { ok: checks.length > 0 && checks.every((c) => c.ok), checks };
}

async function assertPublic(u) {
  const { assertPublicUrl } = await import('./x402-client.mjs');
  return assertPublicUrl(u);
}

/** check_pq_readiness: is this counterparty ready to be paid under require_pq_record? Read-only. */
export async function pqReadiness({ account, agent_id, url, network = 'testnet' } = {}) {
  if (String(network) !== 'testnet') throw new HistoryError(400, 'testnet_only', 'PQ readiness is published for Concordium testnet only; pass network=testnet.');
  if (url) {
    const u = new URL(String(url));
    const target = new URL('/.well-known/agent-keys.json', u.origin).toString();
    await assertPublic(target);
    const r = await fetch(target, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
    if (!r.ok) return { network, url: target, ready: false, checks: [{ id: 'agent-keys', ok: false, label: `No agent-keys.json (HTTP ${r.status})` }] };
    const text = await r.text(); if (text.length > 256 * 1024) throw new HistoryError(400, 'too_large', 'agent-keys.json is too large.');
    const doc = JSON.parse(text);
    const v = await verifyAgentKeysDoc(doc);
    return { network, url: target, format: doc.format ?? null, ready: v.ok, checks: v.checks };
  }
  let acct = account ? String(account).trim() : null;
  const agent = agent_id != null ? PVOK2_AGENTS.find((a) => a.agent_id === Number(agent_id)) : PVOK2_AGENTS.find((a) => a.owner === acct);
  if (!acct && agent) acct = agent.owner;
  if (!acct || !ACCOUNT.test(acct)) throw new HistoryError(400, 'bad_account', 'Pass account (a Concordium address), agent_id (one with a published PVOK2 binding) or url.');
  const checks = [];
  // 1. a post-quantum key is bound to this account: PVOPB1 payee binding, or a PVOK2 owner binding anchored by it
  const pb = await pqBind.status(acct).catch(() => ({ bound: false }));
  let ownerBound = false;
  if (agent && PVOK2_ANCHORS[agent.agent_id]) {
    const doc = await agentKeys(); const b = doc.bindings.find((x) => x.agent_id === agent.agent_id);
    const st = await wpStatus(PVOK2_ANCHORS[agent.agent_id]).catch(() => null);
    ownerBound = st?.status === 'finalized' && st?.sender === acct && String(st?.registeredData ?? '').toLowerCase() === b.anchor.data_hex;
  }
  checks.push({ id: 'pq_key_bound', ok: !!pb.bound || ownerBound, label: pb.bound ? 'The payee bound a post-quantum key (PVOPB1, wallet co-signed, anchored)' : ownerBound ? 'The registry owner bound PayOnce PQ keys (PVOK2, anchored by the owner)' : 'No post-quantum key binding for this account' });
  // 2. the newest PVOPQ2 record that names this payee verifies (ML-DSA-65 + SLH-DSA)
  const seq = await history.latestPqSeqFor(acct);
  let rec = null; let recOk = false;
  if (seq) {
    const row = await kvGet('vop_ledger', `e:${pad(seq)}`).catch(() => null);
    rec = row?.entry?.payment_tx ? await pqAttest.get(row.entry.payment_tx, { seq }).catch(() => null) : null;
    if (rec) { const p = await pq(); const v = await verifyPqReceipt(rec, { ml_b64: p.m.publicKeyInfo(p.keys).public_key_b64, slh_b64: p.m.slhPublicKeyInfo(p.slh).public_key_b64 }, { ledgerEntry: row }); recOk = !!v.ok; }
  }
  checks.push({ id: 'pq_record_verifies', ok: recOk, label: seq ? (recOk ? `Its latest post-quantum signed payment record verifies (ledger seq ${seq})` : `Its latest PQ record (seq ${seq}) does not verify`) : 'No post-quantum signed payment record names this payee' });
  // 3. that record is inside the latest signed history root
  let inc = null;
  if (seq) inc = await history.inclusion(String(seq)).catch((e) => ({ error: e.message }));
  const incOk = !!inc?.proof && verifyInclusion({ leaf: inc.leaf.leaf_hash, index: inc.leaf_index, size: inc.proof.tree_size, path: inc.proof.path, root: inc.root.merkle_root });
  checks.push({ id: 'in_signed_root', ok: incOk, label: incOk ? `The record is included in signed history root ${inc.root.n} (RFC 6962 proof)` : (inc?.error ? `Not in a signed history root yet: ${inc.error}` : 'Not in a signed history root') });
  return { network, account: acct, agent_id: agent?.agent_id ?? null, ready: checks.every((c) => c.ok), checks,
    record: seq ? { seq, payment_tx: rec?.record?.payment?.tx ?? null } : null, root: incOk ? inc.root.n : null,
    rule: 'require_pq_record: refuse to pay unless all three checks pass. Buyer-agent (signer) policy, optional and off by default.' };
}

// ---- routes ----
export function historyRoutes({ sendJson, apiError }) {
  const wrap = (fn) => async (req, res, m) => {
    try { return sendJson(res, 200, await fn(req, res, m)); }
    catch (e) {
      if (e instanceof HistoryError) return apiError(res, e.status, e.code, 'app', e.message, e.extra);
      return apiError(res, 502, 'history_upstream', 'node', String(e?.message ?? e).slice(0, 200), { retryable: true });
    }
  };
  const qs = (req) => Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  return [
    ['GET', /^\/api\/(?:pq\/)?history(?:\/roots)?$/, wrap(async (req) => history.list({ limit: qs(req).limit }))],
    ['GET', /^\/api\/(?:pq\/)?history\/latest$/, wrap(async () => history.full('latest'))],
    ['GET', /^\/api\/(?:pq\/)?history\/root\/(latest|\d{1,8})$/, wrap(async (req, res, m) => history.full(m[1]))],
    ['GET', /^\/api\/(?:pq\/)?history\/inclusion\/([0-9a-fA-F]{64}|\d{1,10})$/, wrap(async (req, res, m) => history.inclusion(m[1], { root: qs(req).root }))],
    ['GET', /^\/api\/(?:pq\/)?history\/proof\/([0-9a-fA-F]{64}|\d{1,10})$/, wrap(async (req, res, m) => history.inclusion(m[1], { root: qs(req).root }))],
    ['GET', /^\/api\/(?:pq\/)?history\/consistency$/, wrap(async (req) => { const q = qs(req); return history.consistency({ from: q.from, to: q.to }); })],
    ['GET', /^\/api\/pq\/agent-keys$/, wrap(async () => agentKeys())],
    ['GET', /^\/\.well-known\/agent-keys\.json$/, wrap(async () => agentKeys())],
    ['GET', /^\/api\/pq\/readiness$/, wrap(async (req) => { const q = qs(req); return pqReadiness({ account: q.account, agent_id: q.agent_id, url: q.url, network: q.network ?? 'testnet' }); })],
  ];
}
export { HOUR_MS };
