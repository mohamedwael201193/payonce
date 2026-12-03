import test from 'node:test';
import assert from 'node:assert/strict';
import { createCheckCache, checkKey, isTransient, BusyError } from '../src/check-cache.mjs';

const busy = () => Object.assign(new Error('Received HTTP status code 429'), {});
const mk = (o = {}) => { let t = 1_000_000; const c = createCheckCache({ now: () => t, sleep: async () => {}, random: () => 0.5, ...o }); return { c, tick: (ms) => { t += ms; } }; };

test('identical checks within the TTL share one node read', async () => {
  const { c } = mk();
  let reads = 0;
  const fn = async () => { reads++; return { verdict: 'MATCH', evidence_hash: 'e1' }; };
  const k = checkKey('vop', { payee: 'A', legal_name: 'X' });
  const [a, b] = await Promise.all([c.run(k, fn), c.run(k, fn)]);
  const d = await c.run(k, fn);
  assert.equal(reads, 1);
  assert.equal(a.verdict, 'MATCH'); assert.equal(b.cache.hit, true); assert.equal(d.cache.hit, true);
});

test('a 429 is retried with backoff and then answers', async () => {
  const waits = [];
  const { c } = mk({ sleep: async (ms) => { waits.push(ms); } });
  let n = 0;
  const r = await c.run('k', async () => { if (n++ < 2) throw busy(); return { verdict: 'NO_MATCH' }; });
  assert.equal(r.verdict, 'NO_MATCH');
  assert.equal(waits.length, 2);
  assert.ok(waits[1] > waits[0]);
});

test('when the node keeps refusing, the last good answer is served as stale (same evidence), never invented', async () => {
  const { c, tick } = mk({ ttlMs: 1000 });
  await c.run('k', async () => ({ verdict: 'CLOSE_MATCH', evidence_hash: 'old', checked_at: 't0' }));
  tick(5000);
  const r = await c.run('k', async () => { throw busy(); });
  assert.equal(r.verdict, 'CLOSE_MATCH'); assert.equal(r.evidence_hash, 'old'); assert.equal(r.cache.stale, true);
});

test('no fallback -> BusyError (503, retryable), not a 502', async () => {
  const { c } = mk();
  await assert.rejects(c.run('k', async () => { throw busy(); }), (e) => e instanceof BusyError && e.status === 503 && e.retry_after_s > 0);
});

test('bad input is not retried and not masked by a stale answer', async () => {
  const { c, tick } = mk({ ttlMs: 10 });
  await c.run('k', async () => ({ verdict: 'MATCH' }));
  tick(100);
  let n = 0;
  const bad = Object.assign(new Error('not an address'), { status: 400 });
  await assert.rejects(c.run('k', async () => { n++; throw bad; }), /not an address/);
  assert.equal(n, 1);
});

test('isTransient and checkKey', () => {
  assert.equal(isTransient(busy()), true);
  assert.equal(isTransient(Object.assign(new Error('x'), { code: 'RESOURCE_EXHAUSTED' })), true);
  assert.equal(isTransient(Object.assign(new Error('bad'), { status: 400 })), false);
  assert.notEqual(checkKey('vop', { legal_name: 'A' }), checkKey('vop', { legal_name: 'B' }));
  assert.equal(checkKey('vop', { legal_name: ' A ' }), checkKey('vop', { legal_name: 'A' }));
});
