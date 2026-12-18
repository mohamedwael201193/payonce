// G16 hash-chained ledger with an anchored head; G11 wallet-signed approvals (real ed25519 signatures).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { AccountAddress, buildBasicAccountSigner, signMessage } from '@concordium/web-sdk';
import * as ed from '@noble/ed25519';
import { createLedger, entryHash, headBytesHex, parseHeadBytes, ZERO, repairMessage, repairBytesHex, parseRepairBytes, REPAIR_KIND } from '../src/vop-ledger.mjs';
import { pqKeysFrom, slhKeysFrom, dualSign, verifyOne, publicKeyInfo, slhPublicKeyInfo, PQ_ALG, SLH_ALG } from '../src/pq-receipt.mjs';
import { createApprovals } from '../src/approvals.mjs';

const PAYER = '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr';
const PAYEE = '4MDjZpfasyxR8sJDnyXewHU13QzxpNmhn3xUmeBxcui8mUS7Ns';
const SELLER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
function memKv() {
  const m = new Map();
  const id = (ns, k) => `${ns}|${k}`;
  return {
    m,
    get: async (ns, k) => structuredClone(m.get(id(ns, k)) ?? null),
    put: async (ns, k, v) => { m.set(id(ns, k), structuredClone(v)); },
    putIfAbsent: async (ns, k, v) => { if (m.has(id(ns, k))) return false; m.set(id(ns, k), structuredClone(v)); return true; },
    compareAndSet: async (ns, k, expected, next) => {
      const cur = m.get(id(ns, k));
      if (cur === undefined || JSON.stringify(cur) !== JSON.stringify(expected)) return false;
      m.set(id(ns, k), structuredClone(next));
      return true;
    },
    list: async (ns) => [...m.entries()].filter(([k]) => k.startsWith(`${ns}|`)).map(([k, v]) => ({ key: k.slice(ns.length + 1), value: structuredClone(v) })),
  };
}

test('ledger: entries link by hash; verify recomputes; tampering is caught', async () => {
  const kv = memKv(); const L = createLedger({ kv, send: async () => ({ txHash: 'a'.repeat(64) }), status: async () => ({}) });
  const a = await L.append({ kind: 'check', verdict: 'MATCH', evidence_hash: '1'.repeat(64) });
  const b = await L.append({ kind: 'check', verdict: 'NO_MATCH', evidence_hash: '2'.repeat(64) });
  assert.equal(a.seq, 1); assert.equal(a.prev_hash, ZERO); assert.equal(b.prev_hash, a.entry_hash);
  assert.equal(a.entry_hash, entryHash(1, ZERO, { kind: 'check', verdict: 'MATCH', evidence_hash: '1'.repeat(64) }));
  assert.equal((await L.verify()).ok, true);
  const k = 'vop_ledger|e:0000000001'; const row = kv.m.get(k); row.entry.verdict = 'NO_MATCH'; kv.m.set(k, row);
  const v = await L.verify(); assert.equal(v.ok, false); assert.ok(v.problems.some((p) => /does not recompute/.test(p)));
});

test('ledger: concurrent appends stay a single chain', async () => {
  const L = createLedger({ kv: memKv(), send: async () => ({ txHash: 'a'.repeat(64) }), status: async () => ({}) });
  await Promise.all([...Array(20)].map((_, i) => L.append({ i })));
  const v = await L.verify(); assert.equal(v.ok, true); assert.equal(v.entries, 20);
});

test('ledger head anchor: 45-byte PVOH1 payload, gap respected, unknown status never resent, read-back matches', async () => {
  let t = Date.parse('2026-11-28T08:00:00Z'); const sent = [];
  let fail = null;
  const kv = memKv();
  const L = createLedger({ kv, now: () => t, send: async (hex) => { if (fail) { const e = fail; fail = null; throw e; } sent.push(hex); return { txHash: String(sent.length).padStart(64, '0') }; },
    status: async (h) => ({ status: 'finalized', dataHex: sent[Number(h) - 1] }) });
  assert.equal((await L.anchorHead()).skipped, 'empty');
  await L.append({ x: 1 });
  const a1 = await L.anchorHead();
  assert.equal(a1.state, 'sent'); assert.equal(Buffer.from(a1.data_hex, 'hex').length, 45);
  assert.deepEqual(parseHeadBytes(a1.data_hex), { seq: 1, head: (await L.head()).hash });
  assert.equal((await L.anchorHead()).skipped, 'head already anchored');
  await L.append({ x: 2 });
  assert.equal((await L.anchorHead()).skipped, 'not due');
  t += 11 * 60_000;
  fail = new Error('socket hang up'); // status unknown
  const a2 = await L.anchorHead({ urgent: true });
  assert.equal(a2.state, 'unknown'); assert.equal(sent.length, 1);
  assert.equal((await L.anchorHead({ urgent: true })).skipped, 'head already anchored', 'an unknown-status anchor is not resent');
  const v = await L.verify(); assert.equal(v.ok, true); assert.equal(v.anchors[0].matches_ledger, true);
  assert.equal(headBytesHex(1, 'f'.repeat(64)).length, 90);
});

test('approval: real wallet signature verifies against the account keys; wrong key, wrong message, expiry refused; ledger + anchor', async () => {
  const sk = randomBytes(32); const pk = Buffer.from(await ed.getPublicKeyAsync(sk)).toString('hex');
  const signer = buildBasicAccountSigner(sk.toString('hex'));
  const info = { accountAddress: AccountAddress.fromBase58(PAYER), accountThreshold: 1, accountCredentials: { 0: { value: { contents: { credentialPublicKeys: { threshold: 1, keys: { 0: { schemeId: 'Ed25519', verifyKey: pk } } } } } } } };
  let t = Date.now(); const kv = memKv();
  const ledger = createLedger({ kv, now: () => t, send: async () => ({ txHash: 'b'.repeat(64) }), status: async () => ({}) });
  const vop = { check: async ({ payee }) => ({ verdict: payee === PAYEE ? 'CLOSE_MATCH' : 'NO_MATCH', evidence_hash: 'e'.repeat(64), payable: false }) };
  const ap = createApprovals({ kv, vop, seller: SELLER, accountInfo: async () => info, ledger, hitWindow: async () => ({ allowed: true }), now: () => t });
  await assert.rejects(ap.request({ payer: PAYER, payee: SELLER, name: 'X', amount_micro: '1000' }, 'ip'), (e) => e.code === 'no_match');
  const r = await ap.request({ payer: PAYER, payee: PAYEE, name: 'Ada Lovelace Ltd', amount_micro: '1000000' }, 'ip');
  assert.match(r.message, /I approve paying 1 CCD to account 4MDjZp/); assert.match(r.message, /CLOSE_MATCH \(evidence e{64}\)/);
  const good = await signMessage(AccountAddress.fromBase58(PAYER), r.message, signer);
  const otherSigner = buildBasicAccountSigner(randomBytes(32).toString('hex'));
  await assert.rejects(ap.verify(r.approval_id, { signature: await signMessage(AccountAddress.fromBase58(PAYER), r.message, otherSigner) }), (e) => e.code === 'bad_signature');
  await assert.rejects(ap.verify(r.approval_id, { signature: await signMessage(AccountAddress.fromBase58(PAYER), `${r.message} tampered`, signer) }), (e) => e.code === 'bad_signature');
  const v = await ap.verify(r.approval_id, { signature: JSON.stringify(good) });
  assert.equal(v.approved, true); assert.match(v.approval_hash, /^[0-9a-f]{64}$/); assert.equal(v.ledger.seq, 1); assert.equal(v.anchor.tx_hash, 'b'.repeat(64));
  assert.equal((await ap.valid(r.approval_id, { payer: PAYER, payee: PAYEE, amount_micro: '1000000' })).approved, true);
  await assert.rejects(ap.valid(r.approval_id, { payer: PAYER, payee: PAYEE, amount_micro: '2000000' }), (e) => e.code === 'approval_mismatch');
  t += 31 * 60_000;
  await assert.rejects(ap.valid(r.approval_id, { payer: PAYER, payee: PAYEE, amount_micro: '1000000' }), (e) => e.code === 'expired');
  const r2 = await ap.request({ payer: PAYER, payee: PAYEE, name: 'Ada Lovelace Ltd', amount_micro: '1000' }, 'ip');
  t += 11 * 60_000;
  await assert.rejects(ap.verify(r2.approval_id, { signature: good }), (e) => e.code === 'expired');
});

function testRepairCrypto(secret = 'test-only') {
  const keys = pqKeysFrom({ secret });
  const slh = slhKeysFrom({ secret });
  const mlPk = publicKeyInfo(keys);
  const slhPk = slhPublicKeyInfo(slh);
  return {
    keys, slh, mlPk, slhPk,
    sign: ({ message }) => ({
      signatures: dualSign(keys, slh, message),
      public_key_sha256: mlPk.public_key_sha256,
      slh_public_key_sha256: slhPk.public_key_sha256,
      message,
    }),
    verify: (entry, message) => {
      if (entry.public_key_sha256 !== mlPk.public_key_sha256 || entry.slh_public_key_sha256 !== slhPk.public_key_sha256) return false;
      const ml = (entry.signatures ?? []).find((x) => x.alg === PQ_ALG);
      const sh = (entry.signatures ?? []).find((x) => x.alg === SLH_ALG);
      return !!(ml && sh && verifyOne(ml, message, mlPk.public_key_b64) && verifyOne(sh, message, slhPk.public_key_b64));
    },
  };
}

test('ledger: two instances sharing a store cannot fork; the chain stays one after many concurrent appends', async () => {
  const kv = memKv();
  const mk = () => createLedger({ kv, send: async () => ({ txHash: 'a'.repeat(64) }), status: async () => ({}) });
  const A = mk(); const B = mk();
  const jobs = [];
  for (let i = 0; i < 40; i += 1) jobs.push(A.append({ n: i, src: 'A' }));
  for (let i = 0; i < 40; i += 1) jobs.push(B.append({ n: i, src: 'B' }));
  const results = await Promise.all(jobs);
  const seqs = results.map((r) => r.seq).sort((a, b) => a - b);
  assert.deepEqual(seqs, [...Array(80)].map((_, i) => i + 1));
  const v = await A.verify();
  assert.equal(v.ok, true);
  assert.equal(v.entries, 80);
  assert.equal(v.problems.length, 0);
  assert.equal((await B.head()).hash, (await A.head()).hash);
});

test('ledger: a prev-link break fails verify until a dual-signed, anchored PVOR1 repair is accepted; unexplained breaks still fail', async () => {
  const kv = memKv();
  const crypto = testRepairCrypto();
  const sent = [];
  const L = createLedger({
    kv,
    send: async (hex) => { sent.push(hex); return { txHash: String(sent.length).padStart(64, '0') }; },
    status: async (h) => ({ status: 'finalized', dataHex: sent[Number(h) - 1] }),
    repairCrypto: { verify: crypto.verify },
  });
  await L.append({ kind: 'check', n: 1 });
  await L.append({ kind: 'check', n: 2 });
  const h2 = await L.head();
  const brokenPrev = 'ab'.repeat(32);
  const entry = { kind: 'check', n: 3 };
  const rec = { seq: 3, prev: brokenPrev, hash: entryHash(3, brokenPrev, entry), entry, at: '2026-12-04T01:35:17.080Z' };
  kv.m.set('vop_ledger|e:0000000003', rec);
  kv.m.set('vop_ledger|head', { seq: 3, hash: rec.hash });
  let v = await L.verify();
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p === 'seq 3: prev does not link'));

  const repaired = await L.repairBreak(3, { sign: crypto.sign, waitFinalized: async () => {} });
  assert.equal(repaired.already, false);
  assert.equal(repaired.seq, 4);
  assert.equal(parseRepairBytes(sent[0]).break_seq, 3);
  assert.equal(parseRepairBytes(sent[0]).right_hash, rec.hash);
  v = await L.verify();
  assert.equal(v.ok, true, v.problems.join('; '));
  assert.equal(v.repairs.length, 1);
  assert.equal(v.repairs[0].break_seq, 3);
  assert.equal(v.repairs[0].repair_seq, 4);

  // A second, unsigned break at a new seq is still a failure.
  const entry5 = { kind: 'check', n: 5 };
  const rec5 = { seq: 5, prev: 'cd'.repeat(32), hash: entryHash(5, 'cd'.repeat(32), entry5), entry: entry5, at: '2026-12-04T02:00:00.000Z' };
  const head4 = await L.head();
  kv.m.set('vop_ledger|e:0000000005', rec5);
  kv.m.set('vop_ledger|head', { seq: 5, hash: rec5.hash });
  v = await L.verify();
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p === 'seq 5: prev does not link'));
  assert.equal((v.repairs ?? []).filter((r) => r.break_seq === 3).length, 1);
});

test('ledger: a chain_repair with the wrong signature does not explain the break', async () => {
  const kv = memKv();
  const good = testRepairCrypto('good');
  const evil = testRepairCrypto('evil');
  const sent = [];
  const L = createLedger({
    kv,
    send: async (hex) => { sent.push(hex); return { txHash: String(sent.length).padStart(64, '0') }; },
    status: async (h) => ({ status: 'finalized', dataHex: sent[Number(h) - 1] }),
    repairCrypto: { verify: good.verify },
  });
  await L.append({ kind: 'check', n: 1 });
  const entry = { kind: 'check', n: 2 };
  const brokenPrev = 'ef'.repeat(32);
  const rec = { seq: 2, prev: brokenPrev, hash: entryHash(2, brokenPrev, entry), entry, at: '2026-12-04T01:35:17.080Z' };
  kv.m.set('vop_ledger|e:0000000002', rec);
  kv.m.set('vop_ledger|head', { seq: 2, hash: rec.hash });
  await L.repairBreak(2, { sign: evil.sign, waitFinalized: async () => {} });
  const v = await L.verify();
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p === 'seq 2: prev does not link'));
  assert.ok(v.problems.some((p) => /not accepted/.test(p)));
});

test('PVOR1 message and registerData bytes round-trip', () => {
  const body = { break_seq: 7714, left_seq: 7713, left_hash: 'aa'.repeat(32), right_seq: 7714, right_hash: 'bb'.repeat(32), right_prev: 'cc'.repeat(32) };
  assert.match(repairMessage(body), /^PVOR1\|7714\|7713\|aa+.*\|7714\|bb+.*\|cc+/);
  assert.deepEqual(parseRepairBytes(repairBytesHex(body)), { break_seq: 7714, left_hash: body.left_hash, right_hash: body.right_hash });
});

// Same predicate as claim L17 in tools/census/check-live.mjs.
const l17Pass = (body) => body?.ok === true && body.entries > 0 && (body.anchors ?? []).length > 0 && body.anchors.every((a) => a.matches_ledger === true && a.on_chain?.status === 'finalized');
const anchorKey = (seq) => `anchor:${String(seq).padStart(10, '0')}`;
const GAP = 6 * 3_600_000 + 60_000;

/** In-memory ledger whose anchor claim can be killed after the put and before send, the same residue a process restart leaves. */
function crashableLedger(statusFor) {
  let t = Date.parse('2026-12-01T00:00:00.000Z');
  const sent = [];
  const kv = memKv();
  let armed = false;
  let fail = null;
  const realPut = kv.put.bind(kv);
  kv.put = async (ns, k, v) => {
    await realPut(ns, k, v);
    if (armed && ns === 'vop_ledger' && /^anchor:\d{10}$/.test(String(k)) && v?.state === 'claimed' && v.tx_hash == null) {
      armed = false;
      throw new Error('process restarted before send');
    }
  };
  const deps = {
    kv,
    now: () => t,
    send: async (hex) => { if (fail) { const e = fail; fail = null; throw e; } sent.push(hex); return { txHash: String(sent.length).padStart(64, '0') }; },
    status: async (h) => (statusFor ? statusFor(h, sent) : { status: 'finalized', dataHex: sent[Number(h) - 1] }),
  };
  return {
    kv, sent, deps,
    L: createLedger(deps),
    arm: () => { armed = true; },
    failNext: (e) => { fail = e; },
    advance: (ms = GAP) => { t += ms; },
    fresh() { return createLedger({ ...deps, send: async () => { throw new Error('verify must not send'); } }); },
  };
}

test('ledger: a claimed anchor left by a crash is retired once a later anchor is finalized and equal', async () => {
  const fx = crashableLedger();
  const { L, kv } = fx;
  await L.append({ n: 1 });
  const first = await L.anchorHead();
  assert.equal(first.state, 'sent'); assert.equal(first.seq, 1);
  await L.append({ n: 2 });
  fx.advance();
  fx.arm();
  await assert.rejects(L.anchorHead(), /process restarted before send/);
  const stuck = await kv.get('vop_ledger', anchorKey(2));
  assert.equal(stuck.state, 'claimed');
  assert.equal(stuck.tx_hash, null);
  assert.equal(stuck.head, (await L.head()).hash);
  assert.equal(stuck.data_hex, headBytesHex(2, stuck.head));
  const lastBefore = await kv.get('vop_ledger', 'anchor:last');
  assert.equal(lastBefore.seq, 1, 'a crash does not move anchor:last, so the claim is not treated as sent');
  await L.append({ n: 3 });
  fx.advance();
  const later = await L.anchorHead();
  assert.equal(later.state, 'sent'); assert.equal(later.seq, 3); assert.ok(later.tx_hash);
  const row1 = await kv.get('vop_ledger', anchorKey(1));
  const row3 = await kv.get('vop_ledger', anchorKey(3));
  const last = await kv.get('vop_ledger', 'anchor:last');
  const v = await L.verify();
  assert.equal(v.ok, true, v.problems.join('; '));
  assert.equal(v.entries, 3);
  assert.deepEqual(v.anchors.map((a) => a.seq), [1, 3]);
  assert.equal(l17Pass(v), true);
  assert.equal(v.anchors.every((a) => a.matches_ledger === true && a.on_chain.status === 'finalized'), true);
  const retired = await kv.get('vop_ledger', anchorKey(2));
  assert.equal(retired.state, 'superseded');
  assert.equal(retired.superseded_by, 3);
  assert.equal(retired.tx_hash, null);
  assert.equal(retired.head, stuck.head);
  assert.equal(retired.data_hex, stuck.data_hex);
  assert.deepEqual(await kv.get('vop_ledger', anchorKey(1)), row1);
  assert.deepEqual(await kv.get('vop_ledger', anchorKey(3)), row3);
  assert.deepEqual(await kv.get('vop_ledger', 'anchor:last'), last);
  const again = await fx.fresh().verify();
  assert.equal(l17Pass(again), true);
  assert.deepEqual(again.anchors.map((a) => a.seq), [1, 3]);
  assert.equal((await kv.get('vop_ledger', anchorKey(2))).state, 'superseded');
});

test('ledger: two crashed claims under one later finalized anchor are both retired', async () => {
  const { L, kv, arm, advance } = crashableLedger();
  await L.append({ n: 1 });
  await L.anchorHead();
  await L.append({ n: 2 });
  advance(); arm();
  await assert.rejects(L.anchorHead(), /process restarted before send/);
  await L.append({ n: 3 });
  advance(); arm();
  await assert.rejects(L.anchorHead(), /process restarted before send/);
  await L.append({ n: 4 });
  advance();
  const cover = await L.anchorHead();
  assert.equal(cover.seq, 4);
  const v = await L.verify();
  assert.equal(l17Pass(v), true, v.problems.join('; '));
  assert.deepEqual(v.anchors.map((a) => a.seq), [1, 4]);
  assert.equal((await kv.get('vop_ledger', anchorKey(2))).superseded_by, 4);
  assert.equal((await kv.get('vop_ledger', anchorKey(3))).superseded_by, 4);
});

test('ledger: an uncovered claimed anchor still fails L17 and is not rewritten', async () => {
  const { L, kv, arm, advance } = crashableLedger();
  await L.append({ n: 1 });
  await L.anchorHead();
  await L.append({ n: 2 });
  advance(); arm();
  await assert.rejects(L.anchorHead(), /process restarted before send/);
  const v = await L.verify();
  assert.equal(v.ok, true, v.problems.join('; '));
  assert.equal(v.anchors.map((a) => a.seq).join(','), '1,2');
  assert.equal(v.anchors[1].state, 'claimed');
  assert.equal(v.anchors[1].matches_ledger, null);
  assert.equal(v.anchors[1].on_chain, null);
  assert.equal(l17Pass(v), false);
  assert.equal((await kv.get('vop_ledger', anchorKey(2))).state, 'claimed');
  assert.equal((await kv.get('vop_ledger', anchorKey(2))).tx_hash, null);
});

test('ledger: a claimed anchor whose head does not match the ledger is not retired', async () => {
  const { L, kv, arm, advance } = crashableLedger();
  await L.append({ n: 1 });
  await L.anchorHead();
  await L.append({ n: 2 });
  advance(); arm();
  await assert.rejects(L.anchorHead(), /process restarted before send/);
  const stuck = await kv.get('vop_ledger', anchorKey(2));
  stuck.head = 'cd'.repeat(32);
  stuck.data_hex = headBytesHex(2, stuck.head);
  await kv.put('vop_ledger', anchorKey(2), stuck);
  await L.append({ n: 3 });
  advance();
  await L.anchorHead();
  const v = await L.verify();
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p === 'anchor seq 2: unsent claim does not match the ledger'));
  assert.equal(v.anchors.some((a) => a.seq === 2 && a.state === 'claimed' && a.matches_ledger === null), true);
  assert.equal(l17Pass(v), false);
  assert.equal((await kv.get('vop_ledger', anchorKey(2))).state, 'claimed');
  assert.equal(v.anchors.filter((a) => a.seq !== 2).every((a) => a.matches_ledger === true && a.on_chain.status === 'finalized'), true);
});

test('ledger: unknown and not-sent anchors are not retired by a later finalized anchor', async () => {
  for (const [label, err] of [['unknown', new Error('socket hang up')], ['failed_not_sent', Object.assign(new Error('node refused'), { notSent: true })]]) {
    const { L, kv, failNext, advance } = crashableLedger();
    await L.append({ n: 1 });
    await L.anchorHead();
    await L.append({ n: 2 });
    advance();
    failNext(err);
    const mid = await L.anchorHead();
    assert.equal(mid.state, label);
    assert.equal(mid.tx_hash, null);
    await L.append({ n: 3 });
    advance();
    const later = await L.anchorHead();
    assert.equal(later.state, 'sent');
    const v = await L.verify();
    assert.equal(v.anchors.some((a) => a.seq === 2 && a.state === label && a.matches_ledger === null && a.tx_hash == null), true, label);
    assert.equal(l17Pass(v), false, label);
    assert.equal((await kv.get('vop_ledger', anchorKey(2))).state, label);
    assert.equal(v.anchors.find((a) => a.seq === 3).on_chain.status, 'finalized');
  }
});

test('ledger: a sent anchor that is not finalized still fails L17 and does not retire an earlier claim', async () => {
  const { L, kv, arm, advance } = crashableLedger((h, sent) => ({
    status: Number(h) === 1 ? 'finalized' : 'committed',
    dataHex: sent[Number(h) - 1],
  }));
  await L.append({ n: 1 });
  await L.anchorHead();
  await L.append({ n: 2 });
  advance(); arm();
  await assert.rejects(L.anchorHead(), /process restarted before send/);
  await L.append({ n: 3 });
  advance();
  const later = await L.anchorHead();
  assert.equal(later.state, 'sent');
  const v = await L.verify();
  assert.equal(v.ok, true, v.problems.join('; '));
  assert.equal(v.anchors.find((a) => a.seq === 3).on_chain.status, 'committed');
  assert.equal(v.anchors.find((a) => a.seq === 3).matches_ledger, true);
  assert.equal(l17Pass(v), false);
  assert.equal((await kv.get('vop_ledger', anchorKey(2))).state, 'claimed');
  assert.equal(v.anchors.some((a) => a.seq === 2 && a.state === 'claimed'), true);
});

test('ledger: a finalized anchor whose bytes disagree still fails, and does not cover an earlier claim', async () => {
  const { L, kv, arm, advance } = crashableLedger((h, sent) => {
    if (Number(h) === 1) return { status: 'finalized', dataHex: sent[0] };
    return { status: 'finalized', dataHex: headBytesHex(3, 'ab'.repeat(32)) };
  });
  await L.append({ n: 1 });
  await L.anchorHead();
  await L.append({ n: 2 });
  advance(); arm();
  await assert.rejects(L.anchorHead(), /process restarted before send/);
  await L.append({ n: 3 });
  advance();
  await L.anchorHead();
  const v = await L.verify();
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p === 'anchor seq 3: chain data does not match the ledger'));
  assert.equal(v.anchors.find((a) => a.seq === 3).matches_ledger, false);
  assert.equal(v.anchors.find((a) => a.seq === 3).on_chain.status, 'finalized');
  assert.equal(l17Pass(v), false);
  assert.equal((await kv.get('vop_ledger', anchorKey(2))).state, 'claimed');
  assert.equal(v.anchors.find((a) => a.seq === 1).matches_ledger, true);
});

test('ledger: a claimed row that already has a tx hash is read back and not retired', async () => {
  const { L, kv } = crashableLedger();
  await L.append({ n: 1 });
  const a = await L.anchorHead();
  const row = await kv.get('vop_ledger', anchorKey(1));
  row.state = 'claimed';
  await kv.put('vop_ledger', anchorKey(1), row);
  const v = await L.verify();
  assert.equal(l17Pass(v), true, v.problems.join('; '));
  assert.equal(v.anchors.length, 1);
  assert.equal(v.anchors[0].tx_hash, a.tx_hash);
  assert.equal(v.anchors[0].state, 'claimed');
  assert.equal(v.anchors[0].matches_ledger, true);
  assert.equal(v.anchors[0].on_chain.status, 'finalized');
  assert.equal((await kv.get('vop_ledger', anchorKey(1))).state, 'claimed');
  assert.equal((await kv.get('vop_ledger', anchorKey(1))).tx_hash, a.tx_hash);
});

test('ledger: verify reconciles a torn list/head snapshot and still fails a lasting head mismatch', async () => {
  const base = memKv();
  const L = createLedger({ kv: base, send: async () => ({ txHash: 'a'.repeat(64) }), status: async () => ({}) });
  for (let i = 0; i < 5; i++) await L.append({ i });
  let lists = 0;
  const lag = {
    ...base,
    list: async (ns) => {
      lists += 1;
      const all = await base.list(ns);
      if (lists === 1) return all.filter((r) => r.key !== 'e:0000000005');
      return all;
    },
  };
  const A = createLedger({ kv: lag, send: async () => ({ txHash: 'a'.repeat(64) }), status: async () => ({}) });
  const v = await A.verify();
  assert.equal(v.ok, true, v.problems);
  assert.equal(v.entries, 5);

  const lead = {
    ...base,
    list: async (ns) => {
      const all = await base.list(ns);
      const extra = { seq: 6, prev: 'ff'.repeat(32), hash: 'ee'.repeat(32), entry: { kind: 'ghost' } };
      return [...all, { key: 'e:0000000006', value: extra }];
    },
  };
  const B = createLedger({ kv: lead, send: async () => ({ txHash: 'a'.repeat(64) }), status: async () => ({}) });
  const v2 = await B.verify();
  assert.equal(v2.ok, true, v2.problems);
  assert.equal(v2.entries, 5);

  const head = await base.get('vop_ledger', 'head');
  await base.put('vop_ledger', 'head', { ...head, hash: 'ab'.repeat(32) });
  const v3 = await L.verify();
  assert.equal(v3.ok, false);
  assert.ok(v3.problems.some((p) => /stored head is not the last entry/.test(p)));
});
