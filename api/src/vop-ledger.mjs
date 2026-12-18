// Hash-chained verdict receipts with an anchored head (G16). Testnet.
//
//   entry_hash = sha256("PVOPL1|" + seq + "|" + prev_hash + "|" + canonicalJson(entry))   (prev of seq 1 = 64 zeros)
//   head anchor = registerData "PVOH1" (5 bytes) + seq (u64 big-endian, 8 bytes) + head entry_hash (32 bytes) = 45 bytes
//
// Every check_payee answer the API gives, every signed approval and every dashboard payment outcome is appended. The
// head is anchored at most every 6 h (sooner, at most every 10 min, after a signed approval), within a daily budget.
// An anchor is claimed in the store before it is sent and is never resent when its status is unknown.
// A crash after that claim and before send settles leaves state 'claimed' and tx_hash null. That row was not accepted
// on chain. verify() retires it only after a later anchor reads back finalized and equal, and only when the claim's
// own head and PVOH1 bytes match the recomputed chain. Unknown, sent, mismatched, and not-yet-final anchors stay.
//
// Append: an in-process queue plus compare-and-set on the persistent store (putIfAbsent on e:<seq>, compareAndSet
// on the head). Two API instances cannot overwrite the same seq or fork the head.
//
// Chain repair (PVOR1): a later, hash-chained entry may attest one exact prev-link break (the stored prev of
// break_seq is not the hash of break_seq-1) without rewriting any earlier entry or any PVOH1 head anchor.
// /api/vop/ledger/verify and payonce-pq-verify accept that break only when the repair carries ML-DSA-65 + SLH-DSA
// co-signatures from the pinned keys and a finalized registerData PVOR1 anchor whose bytes match the attested
// hashes. Any break without such a repair stays a verification failure.
import { canonicalJson, sha256Hex } from './vop.mjs';

export const LEDGER_NS = 'vop_ledger';
export const ZERO = '0'.repeat(64);
export const HEAD_PREFIX = Buffer.from('PVOH1');
export const REPAIR_KIND = 'chain_repair';
export const REPAIR_FORMAT = 'PVOR1';
export const REPAIR_PREFIX = Buffer.from('PVOR1');
export const KNOWN_REPAIR_BREAK_SEQ = 7714;

export const entryHash = (seq, prev, entry) => sha256Hex(`PVOPL1|${seq}|${prev}|${canonicalJson(entry)}`);
export function headBytesHex(seq, hash) {
  const s = Buffer.alloc(8); s.writeBigUInt64BE(BigInt(seq));
  return Buffer.concat([HEAD_PREFIX, s, Buffer.from(hash, 'hex')]).toString('hex');
}
export function parseHeadBytes(hex) {
  const b = Buffer.from(String(hex ?? ''), 'hex');
  if (b.length !== 45 || !b.subarray(0, 5).equals(HEAD_PREFIX)) return null;
  return { seq: Number(b.readBigUInt64BE(5)), head: b.subarray(13).toString('hex') };
}

export function repairMessage({ break_seq, left_seq, left_hash, right_seq, right_hash, right_prev }) {
  return `${REPAIR_FORMAT}|${Number(break_seq)}|${Number(left_seq)}|${String(left_hash).toLowerCase()}|${Number(right_seq)}|${String(right_hash).toLowerCase()}|${String(right_prev).toLowerCase()}`;
}
export function repairBytesHex({ break_seq, left_hash, right_hash }) {
  const s = Buffer.alloc(8); s.writeBigUInt64BE(BigInt(break_seq));
  return Buffer.concat([REPAIR_PREFIX, s, Buffer.from(String(left_hash), 'hex'), Buffer.from(String(right_hash), 'hex')]).toString('hex');
}
export function parseRepairBytes(hex) {
  const b = Buffer.from(String(hex ?? ''), 'hex');
  if (b.length !== 77 || !b.subarray(0, 5).equals(REPAIR_PREFIX)) return null;
  return { break_seq: Number(b.readBigUInt64BE(5)), left_hash: b.subarray(13, 45).toString('hex'), right_hash: b.subarray(45, 77).toString('hex') };
}

const key = (seq) => `e:${String(seq).padStart(10, '0')}`;
const anchorKey = (seq) => `anchor:${String(seq).padStart(10, '0')}`;
const sameHead = (a, b) => a && b && Number(a.seq) === Number(b.seq) && String(a.hash) === String(b.hash);

/**
 * deps: { kv: {get, put, list, putIfAbsent?, compareAndSet?}, now(), send(dataHex) -> {txHash} (throws with notSent=true when refused before acceptance),
 *         status(txHash) -> {status, dataHex}, gapMs?, urgentGapMs?, perDay?,
 *         repairCrypto?: { verify(entry, message) -> bool }  // ML-DSA + SLH-DSA against the pinned keys; fail closed if omitted }
 */
export function createLedger(deps) {
  const now = deps.now ?? Date.now;
  const gapMs = deps.gapMs ?? 6 * 3_600_000;
  const urgentGapMs = deps.urgentGapMs ?? 10 * 60_000;
  const perDay = deps.perDay ?? 12;
  let chain = Promise.resolve();
  const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };
  const putIfAbsent = deps.kv.putIfAbsent;
  const compareAndSet = deps.kv.compareAndSet;

  async function head() { return (await deps.kv.get(LEDGER_NS, 'head')) ?? { seq: 0, hash: ZERO }; }

  async function claimHead(expected, next) {
    const raw = await deps.kv.get(LEDGER_NS, 'head');
    if (raw == null) {
      if (!sameHead(expected, { seq: 0, hash: ZERO })) return false;
      if (putIfAbsent) return putIfAbsent(LEDGER_NS, 'head', next);
      await deps.kv.put(LEDGER_NS, 'head', next);
      return true;
    }
    if (!sameHead(raw, expected)) return false;
    if (compareAndSet) return compareAndSet(LEDGER_NS, 'head', raw, next);
    await deps.kv.put(LEDGER_NS, 'head', next);
    return true;
  }

  async function appendInner(entry) {
      const clean = JSON.parse(JSON.stringify(entry));
      for (let i = 0; i < 64; i += 1) {
        const h = await head();
        const seq = h.seq + 1;
        const hash = entryHash(seq, h.hash, clean);
        const rec = { seq, prev: h.hash, hash, entry: clean, at: new Date(now()).toISOString() };
        if (putIfAbsent) {
          const took = await putIfAbsent(LEDGER_NS, key(seq), rec);
          if (!took) continue;
        } else {
          await deps.kv.put(LEDGER_NS, key(seq), rec);
        }
        let swung = await claimHead(h, { seq, hash });
        if (!swung) {
          const again = await head();
          if (sameHead(again, { seq, hash })) swung = true;
          else if (sameHead(again, h)) swung = await claimHead(h, { seq, hash });
        }
        if (!swung) throw new Error(`ledger append claimed seq ${seq} but could not advance the head`);
        return { seq, entry_hash: hash, prev_hash: h.hash };
      }
      throw new Error('ledger append could not claim a sequence number');
  }
  function append(entry) { return serial(() => appendInner(entry)); }

  /** Anchor the current head if it moved and the gap passed. Returns the anchor record or { skipped }. */
  function anchorHead({ urgent = false } = {}) {
    return serial(async () => {
      const h = await head();
      if (h.seq === 0) return { skipped: 'empty' };
      const last = await deps.kv.get(LEDGER_NS, 'anchor:last');
      if (last?.seq === h.seq) return { skipped: 'head already anchored', last };
      if (last && now() - Date.parse(last.at) < (urgent ? urgentGapMs : gapMs)) return { skipped: 'not due', last, next_at: new Date(Date.parse(last.at) + (urgent ? urgentGapMs : gapMs)).toISOString() };
      const day = `anchor:day:${new Date(now()).toISOString().slice(0, 10)}`;
      const used = (await deps.kv.get(LEDGER_NS, day))?.n ?? 0;
      if (used >= perDay) return { skipped: 'daily budget used', last };
      const dataHex = headBytesHex(h.seq, h.hash);
      // Claim before send so a lost answer is not double-sent. A process death between this put and send
      // leaves state 'claimed' with no tx hash; verify() retires that row only under a later finalized anchor.
      const rec = { seq: h.seq, head: h.hash, data_hex: dataHex, at: new Date(now()).toISOString(), state: 'claimed', tx_hash: null };
      await deps.kv.put(LEDGER_NS, anchorKey(h.seq), rec);
      await deps.kv.put(LEDGER_NS, day, { n: used + 1 });
      let sent;
      try { sent = await deps.send(dataHex); } catch (e) {
        const st = e?.notSent === true ? 'failed_not_sent' : 'unknown';
        const r2 = { ...rec, state: st, note: st === 'unknown' ? 'No answer from the node: status unknown, NOT resent.' : String(e?.message ?? e).slice(0, 160) };
        await deps.kv.put(LEDGER_NS, anchorKey(h.seq), r2);
        if (st === 'unknown') await deps.kv.put(LEDGER_NS, 'anchor:last', r2);
        return r2;
      }
      const done = { ...rec, state: 'sent', tx_hash: sent.txHash };
      await deps.kv.put(LEDGER_NS, anchorKey(h.seq), done);
      await deps.kv.put(LEDGER_NS, 'anchor:last', done);
      return done;
    });
  }

  async function entries({ from = 1, limit = 100 } = {}) {
    // A short window is read by exact key (one consistent get per row): a list that lags a fresh append or the head swing
    // can otherwise return the next row instead of the one asked for, which a verifier reads as a broken link.
    const want = Math.min(Number(limit) || 100, 500);
    const start = Math.max(1, Number(from) || 1);
    if (want <= 25) {
      const head0 = await head();
      const out = [];
      for (let sq = start; sq < start + want && sq <= head0.seq; sq++) {
        const r = await deps.kv.get(LEDGER_NS, key(sq));
        if (r) out.push(r);
      }
      if (out.length || start > head0.seq) return out;
    }
    const rows = (await deps.kv.list(LEDGER_NS)).filter((r) => String(r.key).startsWith('e:')).map((r) => r.value).sort((a, b) => a.seq - b.seq);
    return rows.filter((r) => r.seq >= Number(from)).slice(0, Math.min(Number(limit) || 100, 500));
  }

  async function repairExplains(breakRow, leftRow, candidate, bySeq, onChain) {
    const e = candidate.entry;
    if (!e || e.kind !== REPAIR_KIND || e.format !== REPAIR_FORMAT) return { ok: false, reason: 'not a PVOR1 chain_repair' };
    if (Number(e.break_seq) !== Number(breakRow.seq)) return { ok: false, reason: 'break_seq does not match' };
    if (Number(e.left_seq) !== Number(leftRow.seq) || String(e.left_hash) !== String(leftRow.hash)) return { ok: false, reason: 'left hash does not match the stored predecessor' };
    if (Number(e.right_seq) !== Number(breakRow.seq) || String(e.right_hash) !== String(breakRow.hash)) return { ok: false, reason: 'right hash does not match the stored entry at the break' };
    if (String(e.right_prev) !== String(breakRow.prev)) return { ok: false, reason: 'right_prev does not match the stored prev at the break' };
    if (entryHash(candidate.seq, candidate.prev, candidate.entry) !== candidate.hash) return { ok: false, reason: 'repair entry hash does not recompute' };
    const msg = repairMessage(e);
    if (e.message && e.message !== msg) return { ok: false, reason: 'repair message does not match the attested hashes' };
    if (!deps.repairCrypto) return { ok: false, reason: 'repair signatures cannot be checked' };
    if (!(await deps.repairCrypto.verify(e, msg))) return { ok: false, reason: 'repair signatures do not verify against the pinned keys' };
    const parsed = onChain ? parseRepairBytes(onChain.dataHex ?? onChain.data_hex ?? '') : null;
    if (onChain?.status !== 'finalized' || !parsed) return { ok: false, reason: 'repair anchor is not a finalized PVOR1 registerData' };
    if (parsed.break_seq !== Number(e.break_seq) || parsed.left_hash !== String(e.left_hash) || parsed.right_hash !== String(e.right_hash)) {
      return { ok: false, reason: 'repair anchor bytes do not match the attested hashes' };
    }
    return { ok: true };
  }

  /** Load entries + head as one consistent snapshot. A torn read (list lags or leads the CAS of the head) is retried or reconciled; a lasting mismatch is still a failure. */
  async function loadVerifySnapshot() {
    let all = [];
    let rows = [];
    let h = { seq: 0, hash: ZERO };
    for (let attempt = 0; attempt < 6; attempt++) {
      all = (await deps.kv.list(LEDGER_NS)).map((r) => ({ key: String(r.key), value: r.value }));
      rows = all.filter((r) => r.key.startsWith('e:')).map((r) => r.value).sort((a, b) => a.seq - b.seq);
      h = await head();
      const last = rows.at(-1);
      if (!rows.length) return { all, rows, h, headMatches: !h?.seq };
      if (last.seq === h.seq && last.hash === h.hash) return { all, rows, h, headMatches: true };
      if (h.seq > last.seq) {
        for (let s = last.seq + 1; s <= h.seq; s++) {
          const row = await deps.kv.get(LEDGER_NS, key(s));
          if (row) rows.push(row);
        }
        rows.sort((a, b) => a.seq - b.seq);
        const last2 = rows.at(-1);
        if (last2 && last2.seq === h.seq && last2.hash === h.hash) return { all, rows, h, headMatches: true };
      } else if (h.seq && last.seq > h.seq) {
        rows = rows.filter((r) => r.seq <= h.seq);
        const last2 = rows.at(-1);
        if (last2 && last2.seq === h.seq && last2.hash === h.hash) return { all, rows, h, headMatches: true };
      }
    }
    const last = rows.at(-1);
    return { all, rows, h, headMatches: Boolean(last && last.seq === h.seq && last.hash === h.hash) };
  }

  /** Recompute the whole chain and read every anchor back from the chain. A prev-link break is accepted only with a valid PVOR1 repair. */
  const finalizedAnchors = new Map();
  const finalizedRepairAnchors = new Map();
  async function verify() {
    const { all, rows, h, headMatches } = await loadVerifySnapshot();
    const problems = [];
    const breaks = [];
    let prev = ZERO;
    const bySeq = new Map();
    rows.forEach((r, i) => {
      if (r.seq !== i + 1) problems.push(`gap at seq ${i + 1}`);
      if (r.prev !== prev) breaks.push({ row: r, left: i > 0 ? rows[i - 1] : { seq: 0, hash: ZERO } });
      if (entryHash(r.seq, r.prev, r.entry) !== r.hash) problems.push(`seq ${r.seq}: hash does not recompute`);
      prev = r.hash; bySeq.set(r.seq, r.hash);
    });
    if (rows.length && !headMatches) problems.push('stored head is not the last entry');
    const anchorRows = all.filter((r) => /^anchor:\d{10}$/.test(r.key)).map((r) => r.value).sort((x, y) => x.seq - y.seq);
    const evaluated = [];
    for (const a of anchorRows) {
      let onChain = null;
      if (a.tx_hash) {
        // A finalized anchor never changes, so it is read once and kept. A node read that fails (rate limit, dropped
        // connection) is retried with a short backoff and reported as a read error, never as a mismatch.
        const cached = finalizedAnchors.get(a.tx_hash);
        if (cached) onChain = cached;
        else {
          for (let n = 0; n < 4 && !onChain?.status; n += 1) {
            if (n) await new Promise((r) => setTimeout(r, deps.anchorRetryMs ?? 700 * n));
            try { const st = await deps.status(a.tx_hash); onChain = { status: st.status, ...(parseHeadBytes(st.dataHex) ?? {}) }; } catch (e) { onChain = { error: String(e?.message ?? e).slice(0, 160) }; }
          }
          if (onChain?.status === 'finalized' && onChain.seq === a.seq && onChain.head === bySeq.get(a.seq)) finalizedAnchors.set(a.tx_hash, onChain);
        }
      }
      const matches = onChain?.seq === a.seq && onChain?.head === bySeq.get(a.seq);
      if (onChain?.status === 'finalized' && !matches) problems.push(`anchor seq ${a.seq}: chain data does not match the ledger`);
      evaluated.push({ a, onChain, matches });
    }
    // Highest seq whose registerData is finalized and equal to the recomputed ledger. Only that prefix may retire
    // an unsent claim. A sent tx that is not finalized, or finalized bytes that disagree, is not a cover.
    const coverSeq = evaluated.reduce((max, e) => (
      e.a.tx_hash && e.onChain?.status === 'finalized' && e.matches ? Math.max(max, Number(e.a.seq)) : max
    ), 0);
    const anchors = [];
    for (const { a, onChain, matches } of evaluated) {
      if (a.state === 'superseded' && !a.tx_hash) continue;
      if (a.state === 'claimed' && !a.tx_hash && Number(a.seq) < coverSeq) {
        const ledgerHead = bySeq.get(Number(a.seq));
        const parsed = parseHeadBytes(a.data_hex);
        const intact = Boolean(ledgerHead && a.head === ledgerHead && parsed?.seq === Number(a.seq) && parsed.head === a.head);
        if (intact) {
          await deps.kv.put(LEDGER_NS, anchorKey(a.seq), {
            ...a,
            state: 'superseded',
            superseded_by: coverSeq,
            note: 'No transaction was recorded (the process ended after the claim and before send settled). A later finalized anchor covers this head, so this unsent claim is not an on-chain anchor.',
          });
          continue;
        }
        problems.push(`anchor seq ${a.seq}: unsent claim does not match the ledger`);
      }
      anchors.push({ seq: a.seq, head: a.head, tx_hash: a.tx_hash, state: a.state, on_chain: onChain, matches_ledger: a.tx_hash ? matches : null });
    }

    const repairRows = rows.filter((r) => r.entry?.kind === REPAIR_KIND);
    const repairs = [];
    for (const br of breaks) {
      const candidates = repairRows.filter((r) => Number(r.entry?.break_seq) === Number(br.row.seq));
      if (candidates.length !== 1) {
        problems.push(`seq ${br.row.seq}: prev does not link`);
        if (candidates.length > 1) problems.push(`seq ${br.row.seq}: more than one chain_repair names this break`);
        continue;
      }
      const cand = candidates[0];
      let onChain = null;
      if (cand.entry?.anchor_tx) {
        // Same rule as the head anchors: a finalized repair anchor never changes, so it is kept; a failed node read is retried.
        const cachedRepair = finalizedRepairAnchors.get(cand.entry.anchor_tx);
        if (cachedRepair) onChain = cachedRepair;
        else {
          for (let n = 0; n < 4 && !onChain?.status; n += 1) {
            if (n) await new Promise((r) => setTimeout(r, deps.anchorRetryMs ?? 700 * n));
            try { const st = await deps.status(cand.entry.anchor_tx); onChain = { status: st.status, dataHex: st.dataHex }; } catch (e) { onChain = { error: String(e?.message ?? e).slice(0, 160) }; }
          }
        }
      }
      const ex = await repairExplains(br.row, br.left, cand, bySeq, onChain);
      if (!ex.ok) {
        problems.push(`seq ${br.row.seq}: prev does not link`);
        problems.push(`seq ${br.row.seq}: chain_repair at ${cand.seq} is not accepted (${ex.reason})`);
        continue;
      }
      if (onChain?.status === 'finalized') finalizedRepairAnchors.set(cand.entry.anchor_tx, onChain);
      repairs.push({
        break_seq: br.row.seq, repair_seq: cand.seq, left_hash: cand.entry.left_hash, right_hash: cand.entry.right_hash,
        right_prev: cand.entry.right_prev, anchor_tx: cand.entry.anchor_tx, format: REPAIR_FORMAT,
      });
    }

    const rule = 'entry_hash = sha256("PVOPL1|" + seq + "|" + prev_hash + "|" + canonicalJson(entry)); anchor = registerData "PVOH1" + u64be(seq) + entry_hash; a prev-link break is accepted only by a later PVOR1 chain_repair entry, ML-DSA-65 + SLH-DSA co-signed by the pinned keys, with a finalized registerData "PVOR1" + u64be(break_seq) + left_hash + right_hash whose bytes match. Any other break fails.';
    return { ok: problems.length === 0, entries: rows.length, head: h, anchors, repairs, problems, rule };
  }

  async function status() {
    const h = await head();
    const last = await deps.kv.get(LEDGER_NS, 'anchor:last');
    const signed = last?.seq != null ? { seq: Number(last.seq), as_of: last.at ?? null, anchor_tx: last.tx_hash ?? null, entries_after: h?.seq != null ? Math.max(0, Number(h.seq) - Number(last.seq)) : null,
      label: `Signed and anchored as of entry #${last.seq}${last.at ? ` (${last.at})` : ''}. Later entries are covered by the next anchor.` } : null;
    return { head: h, signed_as_of: signed, last_anchor: last, anchor_every_hours: gapMs / 3_600_000, format: { entry: 'sha256("PVOPL1|seq|prev|canonicalJson(entry)")', anchor: 'registerData PVOH1+seq+head', repair: 'PVOR1 chain_repair, dual-signed, registerData PVOR1+break_seq+left+right' } };
  }

  /**
   * Append a PVOR1 chain_repair for an existing prev-link break and anchor it. Never rewrites earlier entries.
   * sign({message}) -> { signatures, public_key_sha256, slh_public_key_sha256, message }
   * send/status follow the head-anchor rules (claim, never resend unknown).
   */
  function repairBreak(breakSeq, { sign, send, status, waitFinalized } = {}) {
    return serial(async () => {
      const seq = Number(breakSeq);
      const rows = (await deps.kv.list(LEDGER_NS)).filter((r) => String(r.key).startsWith('e:')).map((r) => r.value).sort((a, b) => a.seq - b.seq);
      const row = rows.find((r) => r.seq === seq);
      const left = rows.find((r) => r.seq === seq - 1);
      if (!row || !left) throw new Error(`ledger repair: seq ${seq} or its predecessor is missing`);
      if (row.prev === left.hash) throw new Error(`ledger repair: seq ${seq} already links`);
      const existing = rows.find((r) => r.entry?.kind === REPAIR_KIND && Number(r.entry.break_seq) === seq);
      if (existing) return { already: true, seq: existing.seq, entry: existing.entry };
      const body = {
        kind: REPAIR_KIND, format: REPAIR_FORMAT,
        break_seq: seq, left_seq: left.seq, left_hash: left.hash,
        right_seq: row.seq, right_hash: row.hash, right_prev: row.prev,
      };
      const message = repairMessage(body);
      const signed = await sign({ message });
      const dataHex = repairBytesHex({ break_seq: seq, left_hash: left.hash, right_hash: row.hash });
      const claimKey = `repair:${String(seq).padStart(10, '0')}`;
      const prior = await deps.kv.get(LEDGER_NS, claimKey);
      let txHash = prior?.tx_hash ?? null;
      let state = prior?.state ?? null;
      if (state === 'unknown') {
        return { ...prior, note: 'A previous repair anchor has unknown status; it is not resent.' };
      }
      if (!txHash) {
        const claimed = { break_seq: seq, data_hex: dataHex, at: new Date(now()).toISOString(), state: 'claimed', tx_hash: null };
        const took = putIfAbsent ? await putIfAbsent(LEDGER_NS, claimKey, claimed) : (await deps.kv.put(LEDGER_NS, claimKey, claimed), true);
        const current = took ? claimed : await deps.kv.get(LEDGER_NS, claimKey);
        if (current?.tx_hash) txHash = current.tx_hash;
        else {
          const sender = send ?? deps.send;
          try {
            const sent = await sender(dataHex);
            txHash = sent.txHash;
            await deps.kv.put(LEDGER_NS, claimKey, { ...claimed, state: 'sent', tx_hash: txHash });
          } catch (e) {
            const st = e?.notSent === true ? 'failed_not_sent' : 'unknown';
            const rec = { ...claimed, state: st, note: st === 'unknown' ? 'No answer from the node: status unknown, NOT resent.' : String(e?.message ?? e).slice(0, 160) };
            await deps.kv.put(LEDGER_NS, claimKey, rec);
            return rec;
          }
        }
      }
      if (waitFinalized) await waitFinalized(txHash);
      const entry = {
        ...body, message,
        signatures: signed.signatures,
        public_key_sha256: signed.public_key_sha256 ?? null,
        slh_public_key_sha256: signed.slh_public_key_sha256 ?? null,
        anchor_tx: txHash,
      };
      const appended = await appendInner(entry);
      await deps.kv.put(LEDGER_NS, claimKey, { break_seq: seq, data_hex: dataHex, at: new Date(now()).toISOString(), state: 'appended', tx_hash: txHash, repair_seq: appended.seq });
      return { already: false, ...appended, anchor_tx: txHash, message };
    });
  }

  return { append, anchorHead, entries, verify, status, head, repairBreak };
}
