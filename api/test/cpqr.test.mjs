// CPQR-1 read API: event/state decoders against the real testnet run, offline verification of the published release.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/cpqr.mjs';
import * as P from '../../packages/payonce-pq-verify/src/cpqr.mjs';

const run = A.runFacts();
const ev = (name) => run.steps.find((s) => s.step === name).events_hex[0];

test('run facts describe the deployed vault', () => {
  assert.equal(run.contract, 'concordium_pq_vault');
  assert.match(run.vault, /^<\d+,0>$/);
  assert.equal(run.pq_public_key.alg, 1);
  assert.equal(run.releases.length, 1);
});

test('Refused events decode to the expected codes', () => {
  const want = { attack_payee_swap: -13, attack_replay_exact: -8, attack_replay_leaf: -9, attack_forged_sig: -13, attack_wrong_leaf: -10, attack_no_vop_match: -15 };
  for (const [step, code] of Object.entries(want)) {
    const e = A.parseEvent(ev(step));
    assert.equal(e.kind, 'Refused'); assert.equal(e.code, code, step); assert.equal(e.sender, run.owner);
    assert.equal(e.reason, P.ERRORS[code]);
  }
});

test('Released event carries digest, payee and VoP evidence', () => {
  const e = A.parseEvent(ev('release_lock_0'));
  const r = run.releases[0];
  assert.equal(e.kind, 'Released'); assert.equal(e.lock_id, 0); assert.equal(e.leaf, r.leaf); assert.equal(e.digest, r.digest);
  assert.equal(e.payee, run.vop_payee.payee); assert.equal(e.vop_evidence, run.vop_payee.vop_evidence);
});

test('Locked event decodes', () => {
  const e = A.parseEvent(ev('lock_challenge'));
  assert.deepEqual([e.kind, e.lock_id, e.amount_micro_ccd], ['Locked', 1, '100000000']);
});

test('the published release verifies offline against the published PQ root', () => {
  const r = run.releases[0]; const k = run.pq_public_key; const l = run.locks.demo;
  const v = P.verifyRelease({ paramHex: r.param_hex, vault: run.vault, owner: run.owner, root: k.root, seed: k.seed, height: k.height, amountMicroCcd: BigInt(l.amount_micro_ccd), payableRef: l.payable_ref });
  assert.equal(v.ok, true); assert.equal(v.digest, r.digest);
  const swapped = P.encodeReleaseParam({ ...P.decodeReleaseParam(r.param_hex), payee: run.owner, seller: run.owner }).toString('hex');
  assert.equal(P.verifyRelease({ paramHex: swapped, vault: run.vault, owner: run.owner, root: k.root, seed: k.seed, height: k.height, amountMicroCcd: 10000n, payableRef: l.payable_ref }).ok, false);
});

test('state decoders', () => {
  const view = Buffer.alloc(64); view.writeBigUInt64LE(13172n, 0); view.writeBigUInt64LE(2n, 16); view.writeBigUInt64LE(6n, 40); view.writeBigUInt64LE(100000000n, 56);
  const v = A.parseView(view); assert.equal(v.book, '<13172,0>'); assert.equal(v.stats.refused_attempts, 6); assert.equal(v.balance_micro_ccd, '100000000');
  assert.equal(A.parseKey(Buffer.from([0])), null); assert.equal(A.parseLock(Buffer.from([0])), null);
});

test('summary + routes', async () => {
  const s = A.summary();
  assert.match(s.protocol, /CPQR-1/); assert.match(s.by, /PayOnce, built by devmo/); assert.equal(s.challenge.amount_ccd, 100);
  const routes = A.cpqrRoutes({ sendJson() {}, apiError() {}, readBody() {}, clientIp: () => 'x', hitWindow: async () => ({ allowed: true }) });
  assert.equal(routes.length, 5);
  let got; const r = A.cpqrRoutes({ sendJson: (res, st, o) => { got = [st, o]; }, apiError: (res, st, code) => { got = [st, code]; }, readBody: async () => ({ param_hex: 'zz' }), clientIp: () => 'x', hitWindow: async () => ({ allowed: true }) });
  await r.find(([m, re]) => m === 'POST' && re.test('/api/cpqr/verify'))[2]({ url: '/api/cpqr/verify' }, {});
  assert.deepEqual(got, [400, 'bad_param']);
});

test('strict input checks: malformed lock id, leaf or account is a 400 before any node call', async () => {
  const acct = run.owner;
  for (const bad of ['abc', '-1', '1.5', '', '18446744073709551616', '01']) assert.throws(() => A.checkLockId(bad), (e) => e.status === 400);
  assert.equal(A.checkLockId('18446744073709551615'), '18446744073709551615');
  for (const bad of ['zz', '-1', '4294967296', '1e3']) assert.throws(() => A.checkLeaf(bad), (e) => e.status === 400);
  assert.equal(A.checkLeaf(''), null); assert.equal(A.checkLeaf('7'), 7);
  assert.throws(() => A.checkAccount('x', 'seller'), (e) => e.status === 400);
  assert.equal(A.checkAccount(acct, 'seller'), acct);
  await assert.rejects(A.digestFor({ lock_id: '1', seller: acct, payee: acct, leaf: 'zz' }), (e) => e.status === 400);
  await assert.rejects(A.digestFor({ lock_id: 'abc', seller: acct, payee: acct }), (e) => e.status === 400);
});

test('verify refuses a lock_id that differs from the lock inside the signed parameter', async () => {
  const rel = run.releases[0];
  await assert.rejects(A.verifyParam({ param_hex: rel.param_hex, lock_id: '1' }), (e) => e.status === 400 && e.code === 'lock_mismatch');
});
