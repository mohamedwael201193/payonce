import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listBlockTransactionEvents } from '../src/recover.mjs';
import { isStoreError, isNodeError } from '../src/server.mjs';
import { isTransient } from '../src/node-retry.mjs';
import { lastVerifiedAfterPay } from '../src/receipts.mjs';

async function* gen(items) { for (const x of items) yield x; }

test('listBlockTransactionEvents awaits a Promise of an async iterable (SDK shape)', async () => {
  const items = [{ hash: 'aa' }, { hash: 'bb' }];
  const c = { getBlockTransactionEvents: async () => gen(items) };
  const out = await listBlockTransactionEvents(c, 'block');
  assert.deepEqual(out.map((x) => x.hash), ['aa', 'bb']);
});

test('listBlockTransactionEvents also accepts a bare async iterable or array', async () => {
  const a = await listBlockTransactionEvents({ getBlockTransactionEvents: () => gen([{ hash: '1' }]) }, 'b');
  assert.equal(a[0].hash, '1');
  const b = await listBlockTransactionEvents({ getBlockTransactionEvents: async () => [{ hash: '2' }] }, 'b');
  assert.equal(b[0].hash, '2');
});

test('isStoreError classifies the integer overflow that used to 500 after_pay', () => {
  const e = new Error('value "187742641995" is out of range for type integer');
  assert.equal(isStoreError(e), true);
  assert.equal(isNodeError(e), false);
  assert.equal(isStoreError(new Error('oops')), false);
});

test('listBlockTransactionEvents retries a transient node drop, then returns the events', async () => {
  let n = 0;
  async function* gen() { yield { hash: 'ok' }; }
  const c = {
    getBlockTransactionEvents: async () => {
      n += 1;
      if (n === 1) {
        const e = new Error('No connection established. Last error: Error: TLS');
        e.code = 'UNAVAILABLE';
        throw e;
      }
      return gen();
    },
  };
  const out = await listBlockTransactionEvents(c, 'block');
  assert.equal(out[0].hash, 'ok');
  assert.equal(n, 2);
});

test('isNodeError treats an empty-message gRPC INTERNAL as a node error, not a raw 500', () => {
  const e = new Error('');
  e.code = 'INTERNAL';
  e.methodName = 'GetBlockItemStatus';
  e.serviceName = 'concordium.v2.Queries';
  assert.equal(isNodeError(e), true);
  const numeric = new Error('');
  numeric.code = 13;
  assert.equal(isNodeError(numeric), true);
});

test('isTransient treats a quiet gRPC INTERNAL the same way so retries can open a new client', () => {
  const e = new Error('');
  e.code = 'INTERNAL';
  e.methodName = 'GetBlockItemStatus';
  assert.equal(isTransient(e), true);
  const numeric = new Error('');
  numeric.code = 13;
  assert.equal(isTransient(numeric), true);
  assert.equal(isTransient(new Error('not a node problem')), false);
});

test('lastVerifiedAfterPay returns a paid after_pay when the stored receipt already passed', () => {
  const receipt = {
    payable_id: 187742641995,
    txs: [{ label: 'Payment', tx_hash: '720f15ac0581568873e9ceaaa2f21e329bd9ad7ae72dd3bdbe126acea74d1b46' }],
    verifier: { passed: 10, total: 10, checked_at: '2026-12-04T06:09:13.649Z' },
  };
  const last = lastVerifiedAfterPay(receipt, '720f15ac0581568873e9ceaaa2f21e329bd9ad7ae72dd3bdbe126acea74d1b46');
  assert.equal(last.verdict, 'paid');
  assert.equal(last.passed, 10);
  assert.equal(last.total, 10);
  assert.equal(last.checked_at, '2026-12-04T06:09:13.649Z');
  assert.equal(lastVerifiedAfterPay(receipt, 'aa'.repeat(32)), null);
  assert.equal(lastVerifiedAfterPay({ ...receipt, verifier: { passed: 9, total: 10 } }, receipt.txs[0].tx_hash), null);
});
