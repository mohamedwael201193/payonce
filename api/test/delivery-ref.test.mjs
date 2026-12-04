import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeliveryRefs, DeliveryRefError, deliveryMessage } from '../src/delivery-ref.mjs';

const TX = 'ab'.repeat(32);
const OTHER_TX = 'cd'.repeat(32);
const PAYER = '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs';
const D = '11'.repeat(32);

function memKv() { const m = new Map(); return { get: async (ns, k) => m.get(`${ns}/${k}`) ?? null, put: async (ns, k, v) => { m.set(`${ns}/${k}`, v); } }; }

function mk({ payments = { [TX]: { ok: true, payer: PAYER } }, validSig = { '0': { '0': 'aa'.repeat(64) } } } = {}) {
  const appended = [];
  const refs = createDeliveryRefs({
    kv: memKv(),
    ledger: { append: async (e) => { appended.push(e); return { seq: appended.length, entry_hash: 'ee'.repeat(32) }; } },
    payment: async (tx) => payments[tx] ?? null,
    accountInfo: async () => ({}),
    verifySignature: async (msg, sig) => JSON.stringify(sig) === JSON.stringify(validSig) && msg.includes(TX),
    now: () => Date.parse('2026-12-04T00:10:00Z'),
  });
  return { refs, appended, validSig };
}

test('message: names payment, payer and delivery hash', async () => {
  const { refs } = mk();
  const m = await refs.message({ payment_tx: TX, delivery_hash: D });
  assert.equal(m.payer, PAYER);
  assert.equal(m.message, deliveryMessage({ payment_tx: TX, payer: PAYER, delivery_hash: D }));
});

test('submit: payer signature records one delivery_ref ledger entry', async () => {
  const { refs, appended, validSig } = mk();
  const r = await refs.submit({ payment_tx: TX, delivery_hash: D, signature: validSig });
  assert.equal(r.delivery_ref.delivery_hash, D);
  assert.equal(appended.length, 1);
  assert.equal(appended[0].kind, 'delivery_ref');
  assert.equal(appended[0].payment_tx, TX);
  const g = await refs.get(TX);
  assert.equal(g.delivery_ref.delivery_hash, D);
});

test('submit: a signature that is not the payer\'s is refused and nothing is written', async () => {
  const { refs, appended } = mk();
  await assert.rejects(refs.submit({ payment_tx: TX, delivery_hash: D, signature: { '0': { '0': 'bb'.repeat(64) } } }), (e) => e instanceof DeliveryRefError && e.code === 'bad_signature');
  assert.equal(appended.length, 0);
});

test('one reference per payment: same hash is idempotent, a different hash is refused', async () => {
  const { refs, appended, validSig } = mk();
  await refs.submit({ payment_tx: TX, delivery_hash: D, signature: validSig });
  const again = await refs.submit({ payment_tx: TX, delivery_hash: D, signature: validSig });
  assert.equal(again.already_recorded, true);
  await assert.rejects(refs.submit({ payment_tx: TX, delivery_hash: '22'.repeat(32), signature: validSig }), (e) => e.code === 'already_referenced');
  assert.equal(appended.length, 1);
});

test('a tx that is not a finalized PayOnce payment is refused', async () => {
  const { refs } = mk();
  await assert.rejects(refs.message({ payment_tx: OTHER_TX, delivery_hash: D }), (e) => e.code === 'not_a_payment');
  await assert.rejects(refs.message({ payment_tx: 'xyz', delivery_hash: D }), (e) => e.code === 'bad_payment_tx');
  await assert.rejects(refs.message({ payment_tx: TX, delivery_hash: 'nope' }), (e) => e.code === 'bad_delivery_hash');
});
