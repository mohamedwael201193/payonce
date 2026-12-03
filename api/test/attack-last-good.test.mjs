import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLastGood, isNoAnswer } from '../src/attack-last-good.mjs';

const ok = (id, got = '-5 WrongStatus') => ({ id, layer: 'chain', got, refused: true, pass: true });
const unavailable = (id) => ({ id, layer: 'api', got: 'UNAVAILABLE', refused: false, pass: false });

test('isNoAnswer: UNAVAILABLE and node errors are no answer; ACCEPTED or a wrong code is a real failure', () => {
  assert.equal(isNoAnswer(unavailable('a')), true);
  assert.equal(isNoAnswer({ id: 'b', got: null, refused: null, pass: false, error: 'Received HTTP status code 429' }), true);
  assert.equal(isNoAnswer({ id: 'c', got: 'Received HTTP status code 429', refused: false, pass: false }), true);
  assert.equal(isNoAnswer({ id: 'd', got: 'ACCEPTED', refused: false, pass: false }), false);
  assert.equal(isNoAnswer({ id: 'e', got: '-6 WrongAmount', refused: true, pass: false }), false);
  assert.equal(isNoAnswer(ok('f')), false);
});

test('a node hiccup carries the last verified result forward: 40/40 stays 40/40, labelled', () => {
  const t1 = '2026-12-03T23:12:40.000Z';
  const run1 = { generated_at: t1, attacks: [ok('pay-twice'), ok('forged-approval-signature', 'bad_signature')] };
  const { lastGood } = applyLastGood(run1, null, { now: Date.parse(t1) });
  const t2 = '2026-12-03T23:09:15.000Z';
  const run2 = { generated_at: '2026-12-03T23:15:00.000Z', attacks: [ok('pay-twice'), unavailable('forged-approval-signature')] };
  const { scorecard } = applyLastGood(run2, lastGood, { now: Date.parse('2026-12-03T23:15:00.000Z') });
  assert.equal(scorecard.passed, 2);
  assert.equal(scorecard.failed, 0);
  assert.equal(scorecard.scorecard, '2/2 attacks refused with the expected code');
  assert.deepEqual(scorecard.carried_forward, ['forged-approval-signature']);
  assert.deepEqual(scorecard.this_run, { passed: 1, total: 2 });
  const f = scorecard.attacks.find((a) => a.id === 'forged-approval-signature');
  assert.equal(f.got, 'bad_signature');
  assert.equal(f.carried_forward, true);
  assert.equal(f.last_verified_at, t1);
  assert.equal(f.this_run.got, 'UNAVAILABLE');
  void t2;
});

test('a real failure is never hidden by last-good', () => {
  const t1 = '2026-12-03T23:12:40.000Z';
  const { lastGood } = applyLastGood({ generated_at: t1, attacks: [ok('x')] }, null);
  const run = { generated_at: '2026-12-03T23:20:00.000Z', attacks: [{ id: 'x', layer: 'chain', got: 'ACCEPTED', refused: false, pass: false }] };
  const { scorecard } = applyLastGood(run, lastGood, { now: Date.parse(run.generated_at) });
  assert.equal(scorecard.passed, 0);
  assert.equal(scorecard.attacks[0].carried_forward, undefined);
  assert.equal(scorecard.attacks[0].last_verified_at, t1);
});

test('no last-good, or one older than maxAge, leaves the no-answer attack failed', () => {
  const run = { generated_at: '2026-12-03T23:20:00.000Z', attacks: [unavailable('y')] };
  assert.equal(applyLastGood(run, null).scorecard.passed, 0);
  const old = { y: { verified_at: '2026-11-01T00:00:00.000Z', result: ok('y', 'bad_signature') } };
  assert.equal(applyLastGood(run, old, { now: Date.parse(run.generated_at) }).scorecard.passed, 0);
});

test('re-merging a cached, already carried-forward scorecard keeps the original last verified time', () => {
  const t1 = '2026-12-03T23:12:40.000Z';
  const { lastGood } = applyLastGood({ generated_at: t1, attacks: [ok('z', 'bad_signature')] }, null);
  const run2 = { generated_at: '2026-12-03T23:15:00.000Z', attacks: [unavailable('z')] };
  const first = applyLastGood(run2, lastGood, { now: Date.parse(run2.generated_at) });
  const again = applyLastGood(first.scorecard, first.lastGood, { now: Date.parse('2026-12-03T23:16:00.000Z') });
  const z = again.scorecard.attacks[0];
  assert.equal(z.carried_forward, true);
  assert.equal(z.last_verified_at, t1);
  assert.equal(again.lastGood.z.verified_at, t1);
  assert.deepEqual(again.scorecard.carried_forward, ['z']);
});
