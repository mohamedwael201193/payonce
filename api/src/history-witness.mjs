// PayOnce History Witness (PVOHR1): post-quantum signed Merkle roots over the whole PayOnce ledger. Testnet.
//
//   leaves     every hash-chained ledger entry (check_payee answers, approvals, pay-time PQ records PVOPQ2, ...),
//              leaf i = RFC 6962 leaf hash of ledger entry_hash of seq i+1
//   root n     statement "PVOHR1|testnet|n|tree_size|merkle_root|prev_root_sha256|block_height|block_hash|issued_at"
//              - prev_root_sha256 = sha256(statement of root n-1): the roots form a chain
//              - block_height/block_hash = the last finalized Concordium block read from a node at issue time
//              signed with ML-DSA-65 (FIPS 204) and SLH-DSA-SHA2-192s (FIPS 205), both NIST category 3; fingerprints are
//              pinned in the verifier package and the repo, and bound on chain by the agent owners (PVOK2)
//   anchor     registerData "PVOHR1" | u32 n | u64 tree_size | merkle_root | sha256(statement)  (82 bytes)
//              claimed in the store before it is sent; an anchor whose send status is unknown is never resent
//   issued     a root is cut after each PQ-signed payment record, at most one per minute (60 s debounce), and every hour.
//              Reading never issues anything.
//
// It is a second, application-level witness to the blocks our agents relied on, post-quantum signed with two signature
// families. It is complementary to Concordium's planned PQC Attestation Layer (January 2027) and does not replace
// consensus; Concordium accounts still sign with Ed25519.
import { createHash } from 'node:crypto';
import {
  leafHash, treeRoot, inclusionPath, consistencyProof, verifyInclusion, verifyConsistency,
  rootStatement, rootAnchorHex, ZERO64, ROOT_FORMAT,
} from './history-merkle.mjs';

export const NS = 'history_root';
export const HOUR_MS = 3_600_000;
export const PAY_DAILY_CAP = 288;
export const ROOT_POLICY = 'a root is cut after each PQ-signed payment record, at most one per minute, and every hour';
const sha = (s) => createHash('sha256').update(s).digest('hex');
const HEX64 = /^[0-9a-f]{64}$/;
const rkey = (n) => `r:${String(n).padStart(8, '0')}`;

export class HistoryError extends Error { constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra; } }

/** Summary row of a root (no signatures): enough to re-check the chain of statements. */
export function summarize(r) {
  if (!r) return null;
  return {
    n: r.n, trigger: r.trigger, issued_at: r.issued_at, tree_size: r.tree_size, merkle_root: r.merkle_root,
    prev_root_sha256: r.prev_root_sha256, checkpoint: r.checkpoint, statement: r.statement, statement_sha256: r.statement_sha256,
    anchor: r.anchor ? { state: r.anchor.state, tx_hash: r.anchor.tx_hash ?? null, data_hex: r.anchor.data_hex, block_hash: r.anchor.block_hash ?? null } : null,
    // Flat copies of the anchor, so a reader looking for "anchor_tx" finds the same hash as anchor.tx_hash.
    anchor_tx: r.anchor?.tx_hash ?? null,
    anchor_state: r.anchor?.state ?? null,
  };
}

/** Full root document plus the flat anchor copies (outside the signed statement, which is built from its own fields). */
export function withAnchorFlat(r) {
  if (!r) return r;
  return { ...r, anchor_tx: r.anchor?.tx_hash ?? null, anchor_state: r.anchor?.state ?? null };
}

/**
 * deps: {
 *   kv: { get, put, putIfAbsent },
 *   leafRows(afterSeq) -> [{ seq, hash, kind?, payment_tx?, record_sha256?, payee? }] ascending (ledger rows after afterSeq),
 *   ledgerRow(seq) -> { seq, prev, hash, entry, at } | null,
 *   rootSigner() -> { sign(statement) -> [ML-DSA-65, SLH-DSA-SHA2-192s], publicKeys() } | null  (keys never leave it)
 *   checkpoint() -> { height: string, block_hash: hex }, // last finalized block, from a node
 *   send(dataHex) -> { txHash }   (throws; e.notSent=true when refused before acceptance),
 *   txStatus(hash) -> { status, blockHashes?, registeredData? } | null,
 *   now?(), network?, payDailyCap?, payDebounceMs?
 * }
 */
export function createHistoryWitness(deps) {
  const now = deps.now ?? Date.now;
  const network = deps.network ?? 'testnet';
  // ---- leaf cache (ledger entries are immutable once written) ----
  const leaves = []; // Buffer leaf hashes, index = seq - 1
  const entryHashes = [];
  const bySha = new Map(); // record_sha256 | entry_hash | payment_tx -> seq
  const byPayee = new Map(); // payee -> latest pq_attest seq
  let latestPq = null; // newest pq_attest ledger entry { seq, payment_tx }
  let loading = null;
  function refresh() {
    loading ??= (async () => {
      const rows = await deps.leafRows(leaves.length);
      for (const r of rows) {
        const seq = Number(r.seq);
        if (seq !== leaves.length + 1) break; // stop at a gap: the tree covers a contiguous prefix only
        const h = String(r.hash).toLowerCase();
        if (!HEX64.test(h)) break;
        leaves.push(leafHash(h)); entryHashes.push(h);
        bySha.set(h, seq);
        if (r.record_sha256) bySha.set(String(r.record_sha256).toLowerCase(), seq);
        if (r.payment_tx) bySha.set(String(r.payment_tx).toLowerCase(), seq);
        if (r.kind === 'pq_attest' && r.payee) byPayee.set(String(r.payee), seq);
        if (r.kind === 'pq_attest') latestPq = { seq, payment_tx: r.payment_tx ?? null };
      }
      return leaves.length;
    })().finally(() => { loading = null; });
    return loading;
  }

  async function head() { return (await deps.kv.get(NS, 'head').catch(() => null)) ?? null; }
  async function root(n) { return deps.kv.get(NS, rkey(n)); }
  async function latest() { const h = await head(); return h ? root(h.n) : null; }

  // ---- issuing (serialised in-process; putIfAbsent on r:<n> stops a second instance) ----
  let chain = Promise.resolve();
  const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

  function issue(trigger = 'hourly') {
    return serial(async () => {
      const signer = await deps.rootSigner();
      if (!signer) return { skipped: 'pq signer unavailable' };
      const size = await refresh();
      if (size === 0) return { skipped: 'empty ledger' };
      const prev = await latest();
      if (trigger === 'pay' && prev && prev.tree_size === size) return { skipped: 'no new ledger entries since root ' + prev.n };
      const merkle_root = treeRoot(leaves, size);
      const cp = await deps.checkpoint();
      if (!cp?.block_hash || !HEX64.test(String(cp.block_hash).toLowerCase()) || !/^\d+$/.test(String(cp.height))) throw new HistoryError(503, 'no_checkpoint', 'Could not read the last finalized Concordium block; no root issued.');
      const n = (prev?.n ?? 0) + 1;
      const issued_at = new Date(now()).toISOString();
      const fields = { network, n, tree_size: size, merkle_root, prev_root_sha256: prev?.statement_sha256 ?? ZERO64, checkpoint: { height: String(cp.height), block_hash: String(cp.block_hash).toLowerCase() }, issued_at };
      const statement = rootStatement(fields);
      const statement_sha256 = sha(statement);
      const signatures = signer.sign(statement);
      const data_hex = rootAnchorHex({ n, tree_size: size, merkle_root, statement_sha256 });
      const rec = { format: ROOT_FORMAT, ...fields, checkpoint: { ...fields.checkpoint, read_from: cp.read_from ?? 'Concordium node (getConsensusStatus)', confirmed_by: cp.confirmed_by ?? null }, trigger, statement, statement_sha256, signatures, anchor: { data_hex, state: 'claimed', tx_hash: null } };
      if (!(await deps.kv.putIfAbsent(NS, rkey(n), rec))) return { skipped: `root ${n} already claimed` };
      await deps.kv.put(NS, 'head', { n, tree_size: size, statement_sha256, issued_at });
      try {
        const s = await deps.send(data_hex);
        rec.anchor = { ...rec.anchor, state: 'sent', tx_hash: String(s.txHash).toLowerCase(), sent_at: new Date(now()).toISOString() };
      } catch (e) {
        const st = e?.notSent === true ? 'failed_not_sent' : 'unknown';
        rec.anchor = { ...rec.anchor, state: st, note: st === 'unknown' ? 'No answer from the node: status unknown, NOT resent.' : String(e?.message ?? e).slice(0, 160) };
      }
      await deps.kv.put(NS, rkey(n), rec);
      return summarize(rec);
    });
  }

  /** Mark sent anchors finalized (chain read; runs from the background loop, never from a GET). */
  async function reconcile(limit = 6) {
    const h = await head(); if (!h) return 0;
    let changed = 0;
    for (let n = h.n; n > Math.max(0, h.n - limit); n--) {
      const r = await root(n);
      if (!r || r.anchor?.state !== 'sent' || !r.anchor.tx_hash) continue;
      const s = await deps.txStatus(r.anchor.tx_hash).catch(() => null);
      if (s?.status === 'finalized') {
        const ok = s.outcome ? s.outcome === 'success' : true;
        r.anchor = { ...r.anchor, state: ok ? 'finalized' : 'rejected', block_hash: s.blockHashes?.[0] ?? null };
        await deps.kv.put(NS, rkey(n), r); changed++;
      }
    }
    return changed;
  }

  // ---- pay-time trigger (debounced, capped per day) ----
  let payTimer = null; let payDay = ''; let payCount = 0;
  function onPayRecord() {
    const day = new Date(now()).toISOString().slice(0, 10);
    if (day !== payDay) { payDay = day; payCount = 0; }
    if (payTimer || payCount >= (deps.payDailyCap ?? PAY_DAILY_CAP)) return false;
    payTimer = setTimeout(() => { payTimer = null; payCount++; issue('pay').then(() => reconcileLater()).catch((e) => console.error(`[history] pay root not issued: ${String(e?.message ?? e).slice(0, 160)}`)); }, deps.payDebounceMs ?? 60_000);
    payTimer.unref?.();
    return true;
  }
  const reconcileLater = () => { const t = setTimeout(() => { reconcile().catch(() => {}); }, 45_000); t.unref?.(); };

  /** Hourly loop: issue a root when the last one is an hour old; reconcile anchors. */
  async function tick() {
    const h = await head();
    const due = !h || now() - Date.parse(h.issued_at) >= HOUR_MS - 60_000;
    let out = null;
    if (due) { out = await issue('hourly'); reconcileLater(); }
    else {
      // Catch-up: a record that is still outside every root (a timer lost on restart, a record written by another
      // path) schedules the same debounced pay root.
      const lr = await latestRecord(h).catch(() => null);
      if (lr?.state === 'pending_root') onPayRecord();
    }
    await reconcile().catch(() => 0);
    return out;
  }

  // ---- reads (pure: no chain writes, no PQ records) ----
  /** Where the newest PQ-signed payment record stands: inside root n (with its anchor), or pending root. */
  async function latestRecord(h) {
    try { await refresh(); } catch { /* the cached leaves still answer */ }
    if (!latestPq) return null;
    if (h && latestPq.seq <= h.tree_size) {
      let n = h.n; let r = await root(n);
      while (n > 1) { const p = await root(n - 1); if (!p || p.tree_size < latestPq.seq) break; n -= 1; r = p; }
      return { seq: latestPq.seq, payment_tx: latestPq.payment_tx, state: 'in_root', root: r.n, anchor_tx: r.anchor?.tx_hash ?? null, anchor_state: r.anchor?.state ?? null,
        line: `newest record is inside root ${r.n}${r.anchor?.tx_hash ? `, anchored tx ${r.anchor.tx_hash}` : ''}` };
    }
    return { seq: latestPq.seq, payment_tx: latestPq.payment_tx, state: 'pending_root', root: null, anchor_tx: null, next_root_scheduled: !!payTimer,
      line: `newest record (seq ${latestPq.seq}) is pending root: ${ROOT_POLICY}` };
  }

  async function list({ limit = 200 } = {}) {
    const h = await head();
    if (!h) return { format: ROOT_FORMAT, network, count: 0, roots: [] };
    const out = [];
    for (let n = h.n; n >= 1 && out.length < Math.min(Number(limit) || 200, 500); n--) { const r = await root(n); if (r) out.push(summarize(r)); }
    return { format: ROOT_FORMAT, network, count: h.n, head: { n: h.n, tree_size: h.tree_size, issued_at: h.issued_at }, policy: ROOT_POLICY, latest_record: await latestRecord(h), roots: out };
  }

  async function full(nRaw) {
    const h = await head();
    const n = nRaw === 'latest' ? h?.n : Number(nRaw);
    if (!Number.isInteger(n) || n < 1) throw new HistoryError(400, 'bad_root', 'Root number must be a positive integer or "latest".');
    const r = await root(n);
    if (!r) throw new HistoryError(404, 'no_root', `No history root ${n}.`);
    const signer = await deps.rootSigner();
    return { ...withAnchorFlat(r), public_keys: signer ? signer.publicKeys() : null };
  }

  /** Resolve a record id: ledger seq, ledger entry hash, PQ record_sha256, or payment tx. */
  async function resolveSeq(idRaw) {
    const id = String(idRaw ?? '').trim().toLowerCase();
    await refresh();
    if (/^\d{1,10}$/.test(id)) return Number(id);
    if (HEX64.test(id)) { const s = bySha.get(id); if (s) return s; }
    throw new HistoryError(404, 'unknown_record', 'No ledger entry with that seq, entry hash, record hash or payment tx.');
  }

  async function rootFor(seq, nRaw) {
    if (nRaw != null && nRaw !== '') {
      const r = await root(Number(nRaw));
      if (!r) throw new HistoryError(404, 'no_root', `No history root ${nRaw}.`);
      if (r.tree_size < seq) throw new HistoryError(409, 'not_in_root', `Root ${r.n} covers ${r.tree_size} entries; seq ${seq} came later.`);
      return r;
    }
    const r = await latest();
    if (!r) throw new HistoryError(404, 'no_root', 'No history root has been issued yet.');
    if (r.tree_size < seq) throw new HistoryError(409, 'not_in_root_yet', `Entry ${seq} is newer than the latest root (${r.n}, ${r.tree_size} entries). It is pending root: the next root covers it (a root is cut after each PQ-signed payment record, at most one per minute, and every hour).`, { latest_root: r.n });
    return r;
  }

  async function inclusion(idRaw, { root: nRaw } = {}) {
    const seq = await resolveSeq(idRaw);
    if (seq > leaves.length) throw new HistoryError(404, 'unknown_record', `Ledger entry ${seq} is not loaded yet.`);
    const r = await rootFor(seq, nRaw);
    const index = seq - 1;
    const path = inclusionPath(leaves, index, r.tree_size);
    const leaf = leaves[index].toString('hex');
    const row = await deps.ledgerRow(seq);
    return {
      record_id: String(idRaw), seq, leaf_index: index,
      leaf: { entry_hash: entryHashes[index], leaf_hash: leaf, rule: 'leaf_hash = sha256(0x00 || entry_hash); entry_hash = sha256("PVOPL1|seq|prev|canonicalJson(entry)")' },
      ledger_row: row ? { seq: row.seq, prev: row.prev, hash: row.hash, entry: row.entry, at: row.at } : null,
      root: summarize(r),
      proof: { tree_size: r.tree_size, path, verifies: verifyInclusion({ leaf, index, size: r.tree_size, path, root: r.merkle_root }) },
      verify: `npx payonce-pq-verify history --record ${seq} --root ${r.n}`,
    };
  }

  async function consistency({ from, to }) {
    const h = await head();
    const a = Number(from); const b = to == null || to === '' ? h?.n : Number(to);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a) throw new HistoryError(400, 'bad_range', 'Use ?from=<root n>&to=<root n> with from <= to.');
    const [ra, rb] = [await root(a), await root(b)];
    if (!ra || !rb) throw new HistoryError(404, 'no_root', 'Unknown root number.');
    await refresh();
    if (rb.tree_size > leaves.length) throw new HistoryError(503, 'loading', 'Ledger cache is still loading; try again.');
    const proof = ra.tree_size === rb.tree_size ? [] : consistencyProof(leaves, ra.tree_size, rb.tree_size);
    return {
      from: summarize(ra), to: summarize(rb), proof,
      verifies: verifyConsistency({ m: ra.tree_size, n: rb.tree_size, rootM: ra.merkle_root, rootN: rb.merkle_root, proof }),
      meaning: `Root ${b} extends root ${a}: the first ${ra.tree_size} ledger entries were only appended to, never removed, inserted or reordered.`,
    };
  }

  /** Latest PQ record (pq_attest ledger entry) that names this payee, if any. */
  async function latestPqSeqFor(payee) { await refresh(); return byPayee.get(String(payee)) ?? null; }

  return { refresh, issue, tick, reconcile, onPayRecord, list, full, inclusion, consistency, latest, latestPqSeqFor, resolveSeq, _leaves: leaves };
}
