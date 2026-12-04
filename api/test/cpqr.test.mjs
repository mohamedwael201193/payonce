// CPQR-1 read API: event/state decoders against the real testnet run, offline verification of the published release.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/cpqr.mjs';
import * as P from '../../packages/payonce-pq-verify/src/cpqr.mjs';
import * as M from '../../packages/payonce-pq-verify/src/cpqr-mandate.mjs';

const run = A.runFacts(A.DEPLOYMENTS.v1); // v1 history module <13228,0>
const r11 = A.runFacts(); // live CPQR-1.1 module
const ev = (name) => run.steps.find((s) => s.step === name).events_hex[0];

test('v1 run facts describe the history vault', () => {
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
  assert.equal(s.version, 'CPQR-1.1'); assert.equal(s.challenge.vault, r11.contract); assert.equal(s.history.vault, run.vault);
  assert.doesNotMatch(JSON.stringify(s), /quantum-proof|quantum-safe/i);
  const routes = A.cpqrRoutes({ sendJson() {}, apiError() {}, readBody() {}, clientIp: () => 'x', hitWindow: async () => ({ allowed: true }) });
  assert.equal(routes.length, 10);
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
  await assert.rejects(A.verifyParam({ param_hex: run.releases[0].param_hex, lock_id: '1', version: 'v1' }), (e) => e.status === 400 && e.code === 'lock_mismatch');
  await assert.rejects(A.verifyParam({ param_hex: r11.releases[0].param_hex, lock_id: '0' }), (e) => e.status === 400 && e.code === 'lock_mismatch');
});

// ---------------------------------------------------------------- CPQR-1.1 (live module)
test('v1.1 run facts: network-bound module, challenge lock, key history', () => {
  assert.equal(r11.module, 'cpqr_v1_1'); assert.match(r11.contract, /^<\d+,0>$/); assert.equal(r11.network_id, M.NETWORK.testnet);
  assert.equal(r11.locks.challenge.amount_micro, '100000000');
  assert.equal(r11.key_history[0].root, r11.pq_key.root);
});

test('v1.1 published release verifies offline under its (now retired) key, and binds network and contract', () => {
  const r = r11.releases[0]; const k = r11.key_history[0]; const l = r11.locks.demo;
  const base = { paramHex: r.param_hex, network: r11.network_id, contract: r11.contract, owner: r11.owner, root: k.root, seed: k.seed, height: k.height, amountMicro: BigInt(l.amount_micro), payableRef: l.payable_ref };
  const v = M.verifyReleaseV11(base); assert.equal(v.ok, true); assert.equal(v.digest, r.digest);
  assert.equal(M.verifyReleaseV11({ ...base, network: M.NETWORK.mainnet }).ok, false);
  assert.equal(M.verifyReleaseV11({ ...base, contract: run.vault }).ok, false);
  const swapped = P.encodeReleaseParam({ ...P.decodeReleaseParam(r.param_hex), payee: r11.owner }).toString('hex');
  assert.equal(M.verifyReleaseV11({ ...base, paramHex: swapped }).ok, false);
});

test('v1.1 decoders: view, key (reserved last leaf), Refused with consumed leaf, Decision, MandateRefused', () => {
  const view = Buffer.alloc(32 + 144); Buffer.from(M.NETWORK.testnet, 'hex').copy(view, 0);
  const put = (o, n) => view.writeBigUInt64LE(BigInt(n), 32 + o);
  put(0, 13172); put(16, 12802); put(40, 2); put(104, 2); put(112, 1); put(120, 4); put(64, 2); put(72, 2); put(136, 100000000);
  const v = A.parseViewV11(view);
  assert.equal(v.network_id, M.NETWORK.testnet); assert.equal(v.book, '<13172,0>'); assert.equal(v.cis8004, '<12802,0>');
  assert.deepEqual([v.stats.locks, v.stats.releases, v.stats.refused_attempts, v.mandates.green, v.mandates.red, v.balance_micro_ccd], [2, 1, 4, 2, 2, '100000000']);
  const key = Buffer.concat([Buffer.from([1, 1]), Buffer.alloc(64, 7), Buffer.from([10]), Buffer.from([5, 0, 0, 0]), Buffer.alloc(32, 9), Buffer.alloc(8), Buffer.from([0]), Buffer.from([1, 0, 0, 0]), Buffer.alloc(8), Buffer.from([2, 0, 0, 0])]);
  const k = A.parseKeyV11(key); assert.deepEqual([k.height, k.next_leaf, k.reserved_leaf, k.one_time_keys_left, k.epoch, k.rotations, k.recovery], [10, 5, 1023, 1018, 1, 2, null]);
  assert.equal(A.parseKeyV11(Buffer.from([0])), null);
  const owner = Buffer.from(AccountBytes(r11.owner));
  const le32 = (n) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; }; const le64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  const ref = A.parseEventV11(Buffer.concat([Buffer.from([11]), le64(0), Buffer.from([0]), owner, le32(-19), Buffer.from([1]), le32(7)]).toString('hex'));
  assert.deepEqual([ref.kind, ref.lock_id, ref.sender, ref.code, ref.reason, ref.leaf_consumed, ref.leaf], ['Refused', 0, r11.owner, -19, 'VopNotMatch', true, 7]);
  const forged = A.parseEventV11(Buffer.concat([Buffer.from([11]), le64(0), Buffer.from([0]), owner, le32(-13), Buffer.from([0])]).toString('hex'));
  assert.deepEqual([forged.code, forged.leaf_consumed], [-13, false]);
  const dec = A.parseEventV11(Buffer.concat([Buffer.from([4]), le64(0), le32(1), Buffer.from([1]), owner, owner, le64(500000), Buffer.alloc(32, 1), le32(-34), Buffer.alloc(32, 2)]).toString('hex'));
  assert.deepEqual([dec.kind, dec.mandate_id, dec.nonce, dec.rail, dec.verdict, dec.code, dec.reason, dec.amount_micro_ccd, dec.vop_evidence], ['Decision', 0, 1, 'x402', 'red', -34, 'NotAllowed', '500000', '02'.repeat(32)]);
  const mr = A.parseEventV11(Buffer.concat([Buffer.from([12]), owner, le32(3), le32(-31)]).toString('hex'));
  assert.deepEqual([mr.kind, mr.leaf, mr.reason], ['MandateRefused', 3, 'Expired']);
});
const AccountBytes = (a) => P.accountBytes(a);

test('mandate and check routes: malformed input is a 400 before any node call', async () => {
  const acct = r11.owner;
  await assert.rejects(A.getMandate('abc'), (e) => e.status === 400);
  await assert.rejects(A.checkPayment({ mandate_id: '0', rail: 'btc', seller: acct, payee: acct, amount_micro: '1' }), (e) => e.status === 400);
  await assert.rejects(A.checkPayment({ mandate_id: '0', rail: 'ccd', seller: 'x', payee: acct, amount_micro: '1' }), (e) => e.status === 400);
  await assert.rejects(A.checkPayment({ mandate_id: '0', rail: 'ccd', seller: acct, payee: acct, amount_micro: '1', reference: 'zz' }), (e) => e.status === 400);
  let got;
  const r = A.cpqrRoutes({ sendJson: (res, st, o) => { got = [st, o]; }, apiError: (res, st, code) => { got = [st, code]; }, readBody: async () => ({ mandate_id: 'zz' }), clientIp: () => 'x', hitWindow: async () => ({ allowed: true }) });
  await r.find(([m, re]) => m === 'POST' && re.test('/api/cpqr/check'))[2]({ url: '/api/cpqr/check' }, {});
  assert.deepEqual(got, [400, 'bad_input']);
});
