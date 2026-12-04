import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grpc } from '../src/chain-v2.mjs';
import { OWNER_ADDRESS, PAYER_ADDRESS } from '../src/config.mjs';
import { resolvePayableOrNull } from '../src/payable-resolve.mjs';
import { recoverCcdPaymentTx } from '../src/recover.mjs';
import { buildReceiptFor, receiptPayerFields } from '../src/receipts.mjs';
import { isStoreError, isNodeError } from '../src/server.mjs';

const SELLER = OWNER_ADDRESS;
const KNOWN = [
  { id: 188, txPrefix: 'e50e8fbf' },
  { id: 187742641995, txPrefix: '720f15ac' },
];

function isV3(view) {
  return /v3|13172|13173/.test(`${view?.book ?? ''} ${view?.registry_name ?? ''} ${view?.book_index ?? ''}`);
}

async function knownPaidV3(c) {
  const out = [];
  for (const row of KNOWN) {
    const view = await resolvePayableOrNull(c, SELLER, row.id);
    if (view?.status === 'Paid' && isV3(view)) out.push({ ...row, view });
  }
  return out;
}

async function retrying(fn, tries = 4) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    try { return await fn(); } catch (e) {
      last = e;
      const msg = `${e?.message ?? e} ${e?.code ?? ''}`;
      if (!/UNAVAILABLE|RESOURCE_EXHAUSTED|429|No connection established|TLS|DEADLINE/i.test(msg) || i === tries - 1) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw last;
}

test('every known paid v3 payable builds a receipt naming its payment and the real payer', async (t) => {
  t.timeout = 180_000;
  const c = await grpc();
  const paid = await retrying(() => knownPaidV3(c));
  assert.ok(paid.length >= 2, `expected at least the two wallet payments, got ${paid.length}`);
  for (const { id, txPrefix, view } of paid) {
    const recovered = view.record?.txHash || await retrying(() => recoverCcdPaymentTx(id, SELLER));
    assert.ok(recovered, `payable ${id} is Paid on ${view.book} but the payment tx was not recovered`);
    if (txPrefix) assert.ok(String(recovered).toLowerCase().startsWith(txPrefix), `${id} hash ${recovered} should start ${txPrefix}`);
    const receipt = await retrying(() => buildReceiptFor(id, SELLER, { book: view.book, tx: recovered }));
    assert.ok(receipt, `payable ${id} is Paid — a receipt must exist`);
    assert.equal(receipt.book, view.book);
    assert.notEqual(receipt.book, '<13150,0>');
    assert.ok(receipt.payer, `${id} must name the payer account`);
    assert.equal(receipt.payer, view.record.payer);
    const payTx = receipt.txs.find((x) => x.label === 'Payment')?.tx_hash ?? receipt.txs[0]?.tx_hash;
    assert.equal(String(payTx).toLowerCase(), String(recovered).toLowerCase());
    if (receipt.payer === PAYER_ADDRESS) {
      assert.equal(receipt.payer_label, 'PayOnce test payer');
    } else {
      assert.equal(receipt.payer_label, '');
      assert.notEqual(receipt.payer_label, 'PayOnce test payer');
    }
  }
}, { timeout: 180_000 });

test('receiptPayerFields shows the real payer account', () => {
  const visitor = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
  const r = receiptPayerFields({ record: { payer: visitor } });
  assert.equal(r.payer, visitor);
  assert.equal(r.payer_label, '');
  const seeded = receiptPayerFields({ record: { payer: PAYER_ADDRESS } });
  assert.equal(seeded.payer, PAYER_ADDRESS);
  assert.equal(seeded.payer_label, 'PayOnce test payer');
});

test('store integer overflow is a store error, not a raw 500', () => {
  assert.equal(isStoreError(new Error('value "187742641995" is out of range for type integer')), true);
  assert.equal(isNodeError(new Error('value "187742641995" is out of range for type integer')), false);
});
