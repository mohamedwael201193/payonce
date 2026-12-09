import test from 'node:test';
import assert from 'node:assert/strict';
import { protect, PaymentRefused } from '../src/index.mjs';

const PAYTO = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const TN = 'ccd:4221332d34e1694168c2a0c0b3fd0f27';
const doc = (over = {}) => ({ x402Version: 2, accepts: [{ scheme: 'exact', network: TN, amount: '10000', asset: 'CCD', payTo: PAYTO, ...over }] });
const res = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
function world({ four02 = doc(), agent = { verdict: 'pass', checks: [], token_id: 1476, registry: '<12802,0>' }, verdict = 'MATCH' } = {}) {
  const calls = [];
  const plain = async (u) => {
    const s = String(u); calls.push(s);
    if (s.includes('/api/a2a/agent-check')) return agent ? res(200, agent) : res(502, {});
    if (s.includes('/api/check-payee')) return res(200, { verdict, reasons: [], evidence_hash: 'ee' });
    return res(402, four02, { 'PAYMENT-REQUIRED': Buffer.from(JSON.stringify(four02)).toString('base64') });
  };
  let paid = 0;
  const client = async () => { paid++; return res(200, { ok: true }); };
  return { plain, client, calls, paid: () => paid };
}

test('protect: network is required, and the name', () => {
  assert.throws(() => protect(async () => {}, { name: 'x' }), /network is required/);
  assert.throws(() => protect(async () => {}, { network: 'testnet' }), /name/);
});

test('protect: all checks pass, then the x402 client pays once; checks[] travel with the response', async () => {
  const w = world();
  const pay = protect(w.client, { network: 'testnet', name: 'PayOnce Labs', maxAmount: 100000, fetch: w.plain, api: 'https://api.test' });
  const r = await pay('https://seller.test/paid');
  assert.equal(r.status, 200); assert.equal(w.paid(), 1);
  assert.deepEqual(r.payonce.checks.map((c) => [c.id, c.status]), [['network', 'ok'], ['pay_to', 'ok'], ['cap', 'ok'], ['agent', 'ok'], ['payee', 'ok']]);
});

for (const [label, w, re] of [
  ['wrong network', world({ four02: doc({ network: 'ccd:9dd9ca4d19e9393877d2c44b70f89acb' }) }), /network/],
  ['over the cap', world({ four02: doc({ amount: '999999' }) }), /cap/],
  ['not a registry agent wallet', world({ agent: { verdict: 'refuse', checks: [{ check: 'agentWallet is payTo', status: 'fail' }] } }), /registry agent/],
  ['registry unreachable', world({ agent: null }), /registry agent/],
  ['no match', world({ verdict: 'NO_MATCH' }), /NO_MATCH/],
  ['close match', world({ verdict: 'CLOSE_MATCH' }), /CLOSE_MATCH/],
  ['not possible', world({ verdict: 'UNVERIFIED' }), /UNVERIFIED/],
]) {
  test(`protect: fail-closed on ${label}; nothing is paid`, async () => {
    const pay = protect(w.client, { network: 'testnet', name: 'PayOnce Labs', maxAmount: 100000, fetch: w.plain, api: 'https://api.test' });
    await assert.rejects(pay('https://seller.test/paid'), (e) => e instanceof PaymentRefused && re.test(e.message) && Array.isArray(e.checks) && e.paid === false);
    assert.equal(w.paid(), 0);
  });
}

test('protect: a resource that is not paid is passed through untouched', async () => {
  const w = world();
  const plain = async () => res(200, { free: true });
  const pay = protect(w.client, { network: 'testnet', name: 'x', fetch: plain });
  const r = await pay('https://seller.test/free');
  assert.equal(r.status, 200); assert.equal(w.paid(), 0);
});
