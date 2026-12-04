import test from 'node:test';
import assert from 'node:assert/strict';
import { createX402Seller, SellerError, TESTNET_CAIP2 } from '../src/x402-seller.mjs';

const PAYTO = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const PAYEE = '3okVZTaSqFtzNMZfbst1pyweWMQZBkgTWSp5fqnJTkDtxRLMYJ';
const FEE = '3U1m4EhpixbWB3d4qqNZkTzapzcWFjVobwkV1kEyLjiQFGGrS1';
const pay = (over = {}) => Buffer.from(JSON.stringify({ x402Version: 2, accepted: { scheme: 'exact', network: TESTNET_CAIP2, amount: '10000', payTo: PAYTO, ...over }, payload: { signedTransaction: {} } })).toString('base64');

function mk(over = {}) {
  const log = { verify: 0, settle: 0, checks: 0, rows: [] };
  const s = createX402Seller({
    facilitator: { verify: async () => { log.verify++; return { isValid: true, payer: PAYEE }; }, settle: async () => { log.settle++; return { success: true, transaction: 'ab'.repeat(32), payer: PAYEE }; } },
    check: async (i) => { log.checks++; return { verdict: 'UNVERIFIED', subject: i.payee }; },
    payTo: PAYTO, feePayer: FEE, resourceUrl: () => 'https://api.test/x', record: async (r) => log.rows.push(r), ...over,
  });
  return { s, log };
}
const q = { payee: PAYEE, name: 'Acme ApS' };

test('no payment header: 402 with PAYMENT-REQUIRED (CCD, payTo, fee payer), nothing checked or settled', async () => {
  const { s, log } = mk();
  const r = await s.handle({ query: q, headers: {} });
  assert.equal(r.status, 402);
  const pr = JSON.parse(Buffer.from(r.headers['PAYMENT-REQUIRED'], 'base64').toString());
  assert.deepEqual({ a: pr.accepts[0].amount, p: pr.accepts[0].payTo, n: pr.accepts[0].network, f: pr.accepts[0].extra.feePayer, as: pr.accepts[0].asset }, { a: '10000', p: PAYTO, n: TESTNET_CAIP2, f: FEE, as: 'CCD' });
  assert.equal(log.verify + log.settle + log.checks, 0);
});

test('a valid payment is verified, settled once, and returns the verdict with the tx hash', async () => {
  const { s, log } = mk();
  const r = await s.handle({ query: q, headers: { 'payment-signature': pay() } });
  assert.equal(r.status, 200); assert.equal(r.body.epc_verdict, 'unverified'); assert.equal(r.body.paid.tx_hash, 'ab'.repeat(32));
  assert.equal(JSON.parse(Buffer.from(r.headers['PAYMENT-RESPONSE'], 'base64').toString()).success, true);
  assert.deepEqual([log.verify, log.settle, log.rows.length], [1, 1, 1]);
});

test('a payment for a different payTo or amount is refused before the facilitator is called', async () => {
  const { s, log } = mk();
  for (const over of [{ payTo: PAYEE }, { amount: '1' }, { network: 'eip155:1' }]) {
    const r = await s.handle({ query: q, headers: { 'payment-signature': pay(over) } });
    assert.equal(r.status, 402);
  }
  assert.equal(log.verify + log.settle, 0);
});

test('an invalid or unsettled payment gets no verdict body; a reused tx is refused; bad input is 400', async () => {
  const bad = mk({ facilitator: { verify: async () => ({ isValid: false, invalidReason: 'amount_mismatch' }), settle: async () => { throw new Error('never'); } } });
  const r = await bad.s.handle({ query: q, headers: { 'payment-signature': pay() } });
  assert.equal(r.status, 402); assert.equal(r.body.verdict, undefined); assert.match(r.body.error, /amount_mismatch/);
  const unsettled = mk({ facilitator: { verify: async () => ({ isValid: true }), settle: async () => ({ success: false, errorReason: 'insufficient_funds' }) } });
  assert.equal((await unsettled.s.handle({ query: q, headers: { 'payment-signature': pay() } })).status, 402);
  const { s } = mk();
  await s.handle({ query: q, headers: { 'payment-signature': pay() } });
  assert.match((await s.handle({ query: q, headers: { 'payment-signature': pay() } })).body.error, /already used/);
  await assert.rejects(() => s.handle({ query: { payee: 'x', name: 'n' }, headers: {} }), SellerError);
  await assert.rejects(() => s.handle({ query: { payee: PAYEE }, headers: {} }), SellerError);
});

test('facilitator submitted the payment but its finalization wait failed: chain read-back confirms it and the verdict is delivered, no second settle', async () => {
  const tx = 'cd'.repeat(32);
  let confirms = 0;
  const { s, log } = mk({
    facilitator: { verify: async () => ({ isValid: true, payer: PAYEE }), settle: async () => { log.settle++; return { success: false, transaction: tx, payer: PAYEE, errorReason: 'finalization_failed: Received HTTP status code 429' }; } },
    confirmPayment: async (h, exp) => { confirms++; return { confirmed: h === tx && exp.payTo === PAYTO && exp.amount === '10000' && exp.payer === PAYEE }; },
  });
  const r = await s.handle({ query: q, headers: { 'payment-signature': pay() } });
  assert.equal(r.status, 200);
  assert.equal(r.body.paid.tx_hash, tx);
  assert.deepEqual([log.settle, confirms], [1, 1]);
});

test('facilitator finalization failed and the chain read-back does not confirm: still 402, no delivery', async () => {
  const { s } = mk({
    facilitator: { verify: async () => ({ isValid: true, payer: PAYEE }), settle: async () => ({ success: false, transaction: 'ef'.repeat(32), payer: PAYEE, errorReason: 'finalization_failed: Received HTTP status code 429' }) },
    confirmPayment: async () => ({ confirmed: false, reason: 'contents_mismatch' }),
  });
  const r = await s.handle({ query: q, headers: { 'payment-signature': pay() } });
  assert.equal(r.status, 402);
});

test('replay after a restart: the persisted replay guard refuses a settled tx that the new process has never seen', async () => {
  const store = new Map();
  const seenStore = { has: async (tx) => store.has(tx), add: async (tx) => { store.set(tx, 1); } };
  const first = mk({ seenStore });
  assert.equal((await first.s.handle({ query: q, headers: { 'payment-signature': pay() } })).status, 200);
  // "restart": a fresh seller (empty in-memory set), same persistent store; the facilitator's read-back confirms the old tx again
  const again = mk({ seenStore, facilitator: { verify: async () => ({ isValid: true, payer: PAYEE }), settle: async () => ({ success: false, transaction: 'ab'.repeat(32), errorReason: 'duplicate' }) }, confirmPayment: async () => ({ confirmed: true }) });
  const r = await again.s.handle({ query: q, headers: { 'payment-signature': pay() } });
  assert.equal(r.status, 402); assert.match(r.body.error, /already used/); assert.equal(again.log.rows.length, 0);
});

test('two concurrent requests with the same payment proof: only one can reach settlement', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const { s, log } = mk({ facilitator: { verify: async () => ({ isValid: true, payer: PAYEE }), settle: async () => { log.settle++; await gate; return { success: true, transaction: 'cd'.repeat(32), payer: PAYEE }; } } });
  const a = s.handle({ query: q, headers: { 'payment-signature': pay() } });
  await new Promise((r) => setTimeout(r, 5));
  const b = await s.handle({ query: q, headers: { 'payment-signature': pay() } });
  assert.equal(b.status, 402); assert.match(b.body.error, /already being processed/);
  release();
  assert.equal((await a).status, 200); assert.equal(log.settle, 1);
});
