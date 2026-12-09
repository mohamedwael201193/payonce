import test from 'node:test';
import assert from 'node:assert/strict';
import { guard, protect, PayeeRefused } from '../src/index.mjs';

const ACC = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const checker = (verdict) => { const seen = []; const check = async (a) => { seen.push(a); if (verdict instanceof Error) throw verdict; return { verdict, reasons: [] }; }; return { check, seen }; };

test('guard: Match returns the result', async () => {
  const c = checker('MATCH');
  const r = await guard(ACC, 'PayOnce Labs', { check: c.check, network: 'mainnet' });
  assert.equal(r.outcome, 'match'); assert.equal(r.approved, false);
  assert.deepEqual([c.seen[0].payee, c.seen[0].name, c.seen[0].network], [ACC, 'PayOnce Labs', 'mainnet']);
});

test('guard: No match and Verification not possible always refuse, even with approve', async () => {
  for (const v of ['NO_MATCH', 'UNVERIFIED', 'weird', undefined]) {
    await assert.rejects(guard(ACC, 'X', { check: checker(v).check, approve: true }), (e) => e instanceof PayeeRefused && e.paid === false);
  }
});

test('guard: Close match refuses without explicit approval', async () => {
  for (const approve of [undefined, false, 'yes', 1, () => 'true', async () => false]) {
    await assert.rejects(guard(ACC, 'PayOnce Lab', { check: checker('CLOSE_MATCH').check, approve }), (e) => e instanceof PayeeRefused && e.outcome === 'close_match');
  }
});

test('guard: Close match passes with explicit human approval (true or a function resolving true)', async () => {
  const a = await guard(ACC, 'PayOnce Lab', { check: checker('CLOSE_MATCH').check, approve: true });
  assert.equal(a.approved, true);
  let shown; const b = await guard(ACC, 'PayOnce Lab', { check: checker('CLOSE_MATCH').check, approve: async (r) => { shown = r.outcome; return true; } });
  assert.equal(b.approved, true); assert.equal(shown, 'close_match');
});

test('guard: a failing check is a refusal (fail-closed), approve is not consulted', async () => {
  let asked = false;
  await assert.rejects(guard(ACC, 'X', { check: checker(new Error('timeout')).check, approve: () => { asked = true; return true; } }), /verification not possible/);
  assert.equal(asked, false);
});

test('protect(fn, {payee, name}): fn runs only after Match, with its arguments and this', async () => {
  let calls = 0; const pay = async (to, n) => { calls += 1; return `${to}:${n}`; };
  const ok = protect(pay, { payee: ACC, name: 'PayOnce Labs', check: checker('MATCH').check });
  assert.equal(await ok('a', 5), 'a:5'); assert.equal(calls, 1);
  const bad = protect(pay, { payee: ACC, name: 'Nope', check: checker('NO_MATCH').check });
  await assert.rejects(bad('a', 5), PayeeRefused); assert.equal(calls, 1);
  const close = protect(pay, { payee: ACC, name: 'PayOnce Lab', check: checker('CLOSE_MATCH').check });
  await assert.rejects(close('a', 5), PayeeRefused); assert.equal(calls, 1);
  const closeOk = protect(pay, { payee: ACC, name: 'PayOnce Lab', approve: true, check: checker('CLOSE_MATCH').check });
  assert.equal(await closeOk('b', 1), 'b:1'); assert.equal(calls, 2);
});

test('protect(fn, {payee, name}): needs a function and a name', () => {
  assert.throws(() => protect(async () => {}, { payee: ACC }), /name/);
});

test('guard talks to the live API shape through fetchImpl (no check override)', async () => {
  const fetchImpl = async (u) => new Response(JSON.stringify({ verdict: 'MATCH', reasons: [] }), { status: 200 });
  const r = await guard(ACC, 'PayOnce Labs', { fetchImpl, api: 'https://api.test', retries: 0 });
  assert.equal(r.outcome, 'match');
});
