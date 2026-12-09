import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { leafHash, nodeHash, treeRoot, inclusionPath, consistencyProof, verifyInclusion, verifyConsistency, rootStatement, rootAnchorHex, parseRootAnchor, ZERO64 } from '../src/history-merkle.mjs';
import { createHistoryWitness } from '../src/history-witness.mjs';
import { slh192KeysFrom, sign2, verify2, publicInfo } from '../src/history-keys.mjs';
import { pqKeysFrom } from '../src/pq-receipt.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const H = (i) => sha(`entry-${i}`);
// Reference: naive RFC 6962 MTH
function ref(ls) { if (ls.length === 1) return ls[0]; let k = 1; while (k * 2 < ls.length) k *= 2; return nodeHash(ref(ls.slice(0, k)), ref(ls.slice(k))); }

test('RFC 6962: roots, inclusion and consistency for sizes 1..40', () => {
  const leaves = Array.from({ length: 40 }, (_, i) => leafHash(H(i)));
  assert.equal(leafHash(H(0)).toString('hex'), sha(Buffer.concat([Buffer.from([0]), Buffer.from(H(0), 'hex')])));
  for (let n = 1; n <= 40; n++) {
    const root = treeRoot(leaves, n);
    assert.equal(root, ref(leaves.slice(0, n)).toString('hex'));
    for (let m = 0; m < n; m++) {
      const path = inclusionPath(leaves, m, n);
      assert.ok(verifyInclusion({ leaf: leaves[m].toString('hex'), index: m, size: n, path, root }), `incl ${m}/${n}`);
      if (n > 1) assert.ok(!verifyInclusion({ leaf: leaves[(m + 1) % n].toString('hex'), index: m, size: n, path, root }));
    }
    for (let m = 1; m <= n; m++) {
      const proof = m === n ? [] : consistencyProof(leaves, m, n);
      assert.ok(verifyConsistency({ m, n, rootM: treeRoot(leaves, m), rootN: root, proof }), `cons ${m}->${n}`);
      if (m < n) assert.ok(!verifyConsistency({ m, n, rootM: treeRoot(leaves, m), rootN: treeRoot(leaves, n - 1 || 1) === root ? sha('x') : sha('y'), proof }));
    }
  }
});

test('PVOHR1 statement and 82-byte anchor round-trip', () => {
  const st = rootStatement({ n: 3, tree_size: 10, merkle_root: 'a'.repeat(64), prev_root_sha256: 'b'.repeat(64), checkpoint: { height: '51870042', block_hash: 'c'.repeat(64) }, issued_at: '2026-12-09T08:00:00.000Z' });
  assert.equal(st, `PVOHR1|testnet|3|10|${'a'.repeat(64)}|${'b'.repeat(64)}|51870042|${'c'.repeat(64)}|2026-12-09T08:00:00.000Z`);
  const hx = rootAnchorHex({ n: 3, tree_size: 10, merkle_root: 'a'.repeat(64), statement_sha256: sha(st) });
  assert.equal(hx.length, 164);
  assert.deepEqual(parseRootAnchor(hx), { n: 3, tree_size: 10, merkle_root: 'a'.repeat(64), statement_sha256: sha(st) });
});

function fakeKv() {
  const m = new Map(); const k = (ns, key) => `${ns}/${key}`;
  return { get: async (ns, key) => structuredClone(m.get(k(ns, key)) ?? null), put: async (ns, key, v) => { m.set(k(ns, key), structuredClone(v)); }, putIfAbsent: async (ns, key, v) => { if (m.has(k(ns, key))) return false; m.set(k(ns, key), structuredClone(v)); return true; } };
}

test('witness: chained dual-signed roots, inclusion, consistency, never resends an unknown anchor', async () => {
  const ml = pqKeysFrom({ seedHex: '11'.repeat(32) }); const slh = slh192KeysFrom({ seedHex: '11'.repeat(32) });
  const rows = Array.from({ length: 9 }, (_, i) => ({ seq: i + 1, hash: H(i), kind: i === 4 ? 'pq_attest' : 'check', payment_tx: i === 4 ? 'd'.repeat(64) : undefined, payee: i === 4 ? 'P' : undefined }));
  let sends = 0; let fail = null;
  const w = createHistoryWitness({
    kv: fakeKv(), leafRows: async (after) => rows.filter((r) => r.seq > after), ledgerRow: async (s) => ({ seq: s, prev: s > 1 ? H(s - 2) : ZERO64, hash: H(s - 1), entry: { i: s } }),
    rootSigner: async () => ({ sign: (m) => sign2(ml, slh, m), publicKeys: () => ({ ml_dsa_65: publicInfo('ML-DSA-65', ml.publicKey), slh_dsa_sha2_192s: publicInfo('SLH-DSA-SHA2-192s', slh.publicKey) }) }),
    checkpoint: async () => ({ height: '100', block_hash: 'e'.repeat(64) }),
    send: async () => { sends++; if (fail) throw fail; return { txHash: 'f'.repeat(64) }; }, txStatus: async () => null,
  });
  const r1 = await w.issue('hourly');
  assert.equal(r1.n, 1); assert.equal(r1.tree_size, 9); assert.equal(r1.prev_root_sha256, ZERO64); assert.equal(r1.anchor.state, 'sent');
  const f1 = await w.full(1);
  assert.equal(sha(f1.statement), f1.statement_sha256);
  assert.ok(verify2(f1.signatures[0], f1.statement, f1.public_keys.ml_dsa_65.public_key_b64));
  assert.ok(verify2(f1.signatures[1], f1.statement, f1.public_keys.slh_dsa_sha2_192s.public_key_b64));
  assert.equal(f1.signatures[1].alg, 'SLH-DSA-SHA2-192s');
  assert.deepEqual((await w.issue('pay')).skipped.startsWith('no new'), true);
  rows.push({ seq: 10, hash: H(9) }, { seq: 11, hash: H(10) });
  fail = new Error('timeout');
  const r2 = await w.issue('pay');
  assert.equal(r2.n, 2); assert.equal(r2.prev_root_sha256, f1.statement_sha256); assert.equal(r2.anchor.state, 'unknown');
  assert.equal(sends, 2);
  const inc = await w.inclusion('d'.repeat(64));
  assert.equal(inc.seq, 5); assert.equal(inc.root.n, 2); assert.ok(inc.proof.verifies);
  const inc1 = await w.inclusion('5', { root: 1 }); assert.ok(inc1.proof.verifies);
  const c = await w.consistency({ from: 1, to: 2 }); assert.ok(c.verifies);
  assert.equal(await w.latestPqSeqFor('P'), 5);
  const l = await w.list(); assert.equal(l.count, 2); assert.equal(l.roots[0].n, 2);
  // Flat anchor copies mirror anchor.tx_hash / anchor.state on the list, the full root and the inclusion response.
  const s1 = l.roots.find((r) => r.n === 1);
  assert.equal(s1.anchor_tx, 'f'.repeat(64)); assert.equal(s1.anchor_tx, s1.anchor.tx_hash); assert.equal(s1.anchor_state, s1.anchor.state);
  assert.equal(f1.anchor_tx, 'f'.repeat(64)); assert.equal(f1.anchor_state, f1.anchor.state);
  assert.equal(inc1.root.anchor_tx, inc1.root.anchor.tx_hash);
  assert.equal(l.latest_record.state, 'in_root'); assert.equal(l.latest_record.root, 1); assert.equal(l.latest_record.seq, 5); assert.match(l.policy, /at most one per minute/);
  rows.push({ seq: 12, hash: H(11), kind: 'pq_attest', payment_tx: 'a'.repeat(64), payee: 'P' });
  const lp = await w.list(); assert.equal(lp.latest_record.state, 'pending_root'); assert.equal(lp.latest_record.seq, 12); assert.match(lp.latest_record.line, /pending root/);
  rows.pop();
  await assert.rejects(() => w.inclusion('99'), /newer|not loaded/);
});
