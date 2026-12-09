// payonce-pq-verify history: verify PayOnce History Witness roots (PVOHR1) yourself.
// Checks: pinned key fingerprints, both post-quantum signatures (ML-DSA-65 + SLH-DSA-SHA2-192s), the chain of roots,
// the 82-byte registerData anchor on a public endpoint, the embedded Concordium block against a public indexer,
// RFC 6962 inclusion of one record (recomputed from the ledger row) and RFC 6962 consistency between two roots.
// All crypto runs locally; the API only serves bytes.
import { createHash } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_192s } from '@noble/post-quantum/slh-dsa.js';
import { leafHash, verifyInclusion, verifyConsistency, rootStatement, rootAnchorHex, ZERO64 } from './history-merkle.mjs';

export * from './history-merkle.mjs';
export const HISTORY_PINS = Object.freeze({
  ml_dsa_65: 'f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985',
  slh_dsa_sha2_192s: '89065c0fcb6464e3e5a29a95f0401aed7410b6a62b969a8dcde9adc8c4dfb128',
  anchor_account: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB',
});
const WALLET_PROXY = 'https://wallet-proxy.testnet.concordium.com';
const CCDSCAN = 'https://api-ccdscan.testnet.concordium.com/api/graphql';
const sha = (d) => createHash('sha256').update(d).digest('hex');
const SAFE = new Set(['sha256', 'ml-dsa', 'slh-dsa']);
const enc = (s) => new TextEncoder().encode(s);
const b64 = (s) => new Uint8Array(Buffer.from(String(s ?? ''), 'base64'));

export function canonicalJson(value) {
  const norm = (v) => {
    if (typeof v === 'bigint') return v.toString();
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm(v[k])]));
    return v;
  };
  return JSON.stringify(norm(value));
}
export const entryHash = (seq, prev, entry) => sha(`PVOPL1|${seq}|${prev}|${canonicalJson(entry)}`);

export function verifyRootSig(sig, message, publicKeyB64) {
  try {
    const impl = sig?.alg === 'ML-DSA-65' ? ml_dsa65 : sig?.alg === 'SLH-DSA-SHA2-192s' ? slh_dsa_sha2_192s : null;
    return !!impl && impl.verify(b64(sig.signature_b64), enc(message), b64(publicKeyB64));
  } catch { return false; }
}

/** Recompute a root's statement from its fields. */
export const statementOf = (r) => rootStatement({ network: r.network ?? 'testnet', n: r.n, tree_size: r.tree_size, merkle_root: r.merkle_root, prev_root_sha256: r.prev_root_sha256, checkpoint: r.checkpoint, issued_at: r.issued_at });

/** Newest receipt (by ledger seq) whose seq is within the root's tree; falls back to the newest receipt. */
export function newestCoveredRecord(items, treeSize) {
  const size = Number(treeSize);
  const list = (items ?? []).filter((i) => i && i.tx).sort((a, b) => Number(b.seq) - Number(a.seq));
  return ((Number.isFinite(size) ? list.find((i) => Number(i.seq) <= size) : null) ?? list[0])?.tx ?? null;
}

const getJson = async (u, f = fetch, init) => { const r = await f(u, { signal: AbortSignal.timeout(60_000), ...init }); if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(`${u.split('?')[0]} -> HTTP ${r.status} ${t.slice(0, 160)}`); } return r.json(); };

export async function checkHistory({ api, root: rootArg = null, record = null, from = null, tamper = false, latest = false, pins = HISTORY_PINS, fetchImpl = fetch } = {}) {
  const rows = [];
  const row = (ok, label, rests_on, detail = '') => rows.push({ ok: !!ok, label, rests_on, detail: String(detail ?? ''), survives_q_day: rests_on.every((x) => SAFE.has(x)) });
  const list = await getJson(`${api}/api/history/roots?limit=500`, fetchImpl);
  const asc = [...(list.roots ?? [])].sort((a, b) => a.n - b.n);
  if (!asc.length) throw new Error('No history roots yet.');
  // chain of roots
  let chainOk = asc[0].n !== 1 || asc[0].prev_root_sha256 === ZERO64; let firstBad = '';
  for (let i = 0; i < asc.length; i++) {
    const r = asc[i];
    if (statementOf(r) !== r.statement || sha(r.statement) !== r.statement_sha256) { chainOk = false; firstBad ||= `root ${r.n} statement`; }
    if (i > 0 && asc[i - 1].n === r.n - 1 && r.prev_root_sha256 !== asc[i - 1].statement_sha256) { chainOk = false; firstBad ||= `root ${r.n} prev link`; }
  }
  row(chainOk, `All ${asc.length} roots form a hash chain (each statement embeds the previous root's SHA-256)`, ['sha256'], firstBad);
  const pick = rootArg != null ? Number(rootArg) : ([...asc].reverse().find((r) => r.anchor?.state === 'finalized') ?? asc[asc.length - 1]).n;
  const full = await getJson(`${api}/api/history/root/${pick}`, fetchImpl);
  const ml = full.public_keys?.ml_dsa_65; const slh = full.public_keys?.slh_dsa_sha2_192s;
  row(!!ml && sha(Buffer.from(ml.public_key_b64, 'base64')) === pins.ml_dsa_65, 'ML-DSA-65 public key equals the fingerprint pinned in this package', ['sha256'], pins.ml_dsa_65.slice(0, 16));
  row(!!slh && sha(Buffer.from(slh.public_key_b64, 'base64')) === pins.slh_dsa_sha2_192s, 'SLH-DSA-SHA2-192s public key equals the fingerprint pinned in this package', ['sha256'], String(pins.slh_dsa_sha2_192s).slice(0, 16));
  const st = statementOf(full);
  row(st === full.statement && sha(st) === full.statement_sha256, `Root ${pick}: the statement recomputes from its fields`, ['sha256'], st.slice(0, 48));
  row(verifyRootSig(full.signatures?.find((s) => s.alg === 'ML-DSA-65'), st, ml?.public_key_b64), `Root ${pick}: ML-DSA-65 signature verifies (FIPS 204, category 3)`, ['ml-dsa']);
  row(verifyRootSig(full.signatures?.find((s) => s.alg === 'SLH-DSA-SHA2-192s'), st, slh?.public_key_b64), `Root ${pick}: SLH-DSA-SHA2-192s signature verifies (FIPS 205, category 3)`, ['slh-dsa']);
  // anchor
  const want = rootAnchorHex({ n: full.n, tree_size: full.tree_size, merkle_root: full.merkle_root, statement_sha256: sha(st) });
  const tx = full.anchor?.tx_hash;
  const s = tx ? await getJson(`${WALLET_PROXY}/v0/submissionStatus/${tx}`, fetchImpl).catch(() => null) : null;
  row(s?.status === 'finalized' && s?.outcome === 'success' && String(s?.registeredData ?? '').toLowerCase() === want && s?.sender === pins.anchor_account,
    `Root ${pick}: anchored on Concordium testnet (registerData PVOHR1, 82 bytes, sent by the PayOnce account)`, ['sha256', 'concordium-history'], tx ? tx.slice(0, 16) : `anchor ${full.anchor?.state ?? 'missing'}`);
  // every root's anchor, re-read from the public wallet proxy (the list rows carry each root's anchor tx and 82-byte data)
  const anchorChecks = await Promise.all(asc.map(async (r) => {
    const atx = r.anchor?.tx_hash ?? r.anchor_tx ?? null;
    if (!atx) return { n: r.n, ok: false, why: `anchor ${r.anchor?.state ?? 'missing'}` };
    const st = await getJson(`${WALLET_PROXY}/v0/submissionStatus/${atx}`, fetchImpl).catch(() => null);
    const wantHex = rootAnchorHex({ n: r.n, tree_size: r.tree_size, merkle_root: r.merkle_root, statement_sha256: r.statement_sha256 });
    const ok = st?.status === 'finalized' && st?.outcome === 'success' && String(st?.registeredData ?? '').toLowerCase() === wantHex && st?.sender === pins.anchor_account;
    return { n: r.n, ok, tx: atx, why: ok ? 'finalized' : (st?.status ? `${st.status}/${st.outcome ?? '-'}` : 'no answer') };
  }));
  const anchoredOk = anchorChecks.filter((a) => a.ok).length;
  row(anchoredOk === anchorChecks.length, `All ${anchorChecks.length} roots: each anchor transaction is finalized on Concordium testnet with that root's 82-byte PVOHR1 fingerprint, sent by the PayOnce account`, ['sha256', 'concordium-history'],
    anchorChecks.filter((a) => !a.ok).map((a) => `root ${a.n}: ${a.why}`).join('; ') || anchorChecks.map((a) => `${a.n}:${a.tx.slice(0, 8)}`).join(' '));
  // embedded block vs a public indexer
  const q = { query: `{ blockByBlockHash(blockHash:"${full.checkpoint?.block_hash}"){ blockHeight finalized } }` };
  const b = await getJson(CCDSCAN, fetchImpl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q) }).catch(() => null);
  const blk = b?.data?.blockByBlockHash;
  row(!!blk && String(blk.blockHeight) === String(full.checkpoint?.height) && blk.finalized === true, `Root ${pick}: the signed block ${full.checkpoint?.height} has the same hash on a public Concordium indexer today`, ['concordium-history'], String(full.checkpoint?.block_hash ?? '').slice(0, 16));
  // inclusion of one record
  let id = record;
  // Default: the newest post-quantum signed payment record that the checked root covers (ledger seq <= tree_size).
  // A record issued after the latest root is covered by the next root (hourly, or after the next payment).
  let pending = null;
  if (!id) {
    const rc = await getJson(`${api}/api/pq/receipts`, fetchImpl).catch(() => null);
    id = newestCoveredRecord(rc?.items, full.tree_size) ?? '1';
    if (latest) {
      // --latest: the newest post-quantum signed payment record overall. Inside the root -> its inclusion is checked;
      // issued after the root -> reported as "pending root" (a root is cut after each PQ-signed payment record, at most one per minute).
      const newest = [...(rc?.items ?? [])].filter((i) => i && i.tx).sort((a, b) => Number(b.seq) - Number(a.seq))[0];
      if (newest && Number(newest.seq) <= Number(full.tree_size)) { id = newest.tx; row(true, `Newest PQ-signed record (seq ${newest.seq}) is covered by root ${pick} (seq 1-${full.tree_size})`, ['sha256'], newest.tx.slice(0, 16)); }
      else if (!newest) row(true, `No PQ-signed record yet: root ${pick} covers seq 1-${full.tree_size}`, ['sha256']);
      else {
        pending = { seq: Number(newest.seq), tx: newest.tx };
        row(true, `Newest PQ-signed record (seq ${newest.seq}) is pending root: root ${pick} covers seq 1-${full.tree_size}; a root is cut after each PQ-signed payment record, at most one per minute`, ['sha256'], newest.tx.slice(0, 16));
      }
    }
  }
  let incSeq = null;
  try {
    const inc = await getJson(`${api}/api/history/inclusion/${id}?root=${pick}`, fetchImpl);
    const lr = structuredClone(inc.ledger_row);
    if (tamper && lr?.entry) { const k = lr.entry.record_sha256 ? 'record_sha256' : Object.keys(lr.entry)[0]; const v = String(lr.entry[k]); lr.entry[k] = (v[0] === '0' ? '1' : '0') + v.slice(1); }
    const eh = lr ? entryHash(lr.seq, lr.prev, lr.entry) : null;
    incSeq = inc.seq;
    row(eh === lr?.hash, `Record ${inc.seq}${lr?.entry?.kind === 'pq_attest' ? ' (post-quantum signed payment record)' : ''}: the ledger row recomputes to its entry hash`, ['sha256'], tamper ? 'one byte edited' : String(eh).slice(0, 16));
    const ok = !!eh && verifyInclusion({ leaf: leafHash(eh).toString('hex'), index: inc.seq - 1, size: full.tree_size, path: inc.proof?.path, root: full.merkle_root });
    row(ok, `Record ${inc.seq} is inside signed root ${pick} (RFC 6962 inclusion, ${inc.proof?.path?.length ?? 0} hashes, tree of ${full.tree_size})`, ['sha256']);
  } catch (e) { row(false, `Inclusion proof for ${id}`, ['sha256'], String(e?.message ?? e).slice(0, 120)); }
  // consistency
  const a = Number(from ?? asc[0].n);
  if (a < pick) {
    const ra = asc.find((r) => r.n === a);
    try {
      const c = await getJson(`${api}/api/history/consistency?from=${a}&to=${pick}`, fetchImpl);
      row(!!ra && verifyConsistency({ m: ra.tree_size, n: full.tree_size, rootM: ra.merkle_root, rootN: full.merkle_root, proof: c.proof }), `Root ${pick} only appends to root ${a} (RFC 6962 consistency, ${ra?.tree_size} -> ${full.tree_size} entries)`, ['sha256']);
    } catch (e) { row(false, `Consistency ${a} -> ${pick}`, ['sha256'], String(e?.message ?? e).slice(0, 120)); }
  }
  const passed = rows.filter((r) => r.ok).length;
  return { ok: passed === rows.length, passed, total: rows.length, rows, root: pick, record: incSeq, roots: asc.length, anchor_tx: full.anchor?.tx_hash ?? null, pending_root: pending };
}
