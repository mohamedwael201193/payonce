import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCosignKey, approveIntent, verifyApproval, approvalMessage, payableKeyOf, publicCosignInfo } from '../src/cosign.mjs';

const env = { COSIGNER_SEED_HEX: '11'.repeat(32) };
const mem = () => { const m = new Map(); return { m, put: async (ns, k, v) => { m.set(`${ns}/${k}`, v); } }; };

test('co-sign key is deterministic, public and separate from the PQ-derived fallback', () => {
  const a = loadCosignKey(env); const b = loadCosignKey(env);
  assert.equal(a.public_key_hex, b.public_key_hex);
  assert.equal(a.public_key_hex.length, 64);
  const d = loadCosignKey({ PQ_SEED_HEX: '22'.repeat(32) });
  assert.equal(d.origin, 'derived');
  assert.notEqual(d.public_key_hex, a.public_key_hex);
  assert.equal(loadCosignKey({}), null);
});

test('an approval verifies, is stored by id and by payable, and a tampered intent fails', async () => {
  const key = loadCosignKey(env); const kv = mem();
  const doc = await approveIntent({ rail: 'ccd', entrypoint: 'pay_ccd', payer: 'P', seller: 'S', payable_id: '7', amount_micro_ccd: '30000', book: '<13173,0>' }, { key, kv });
  assert.equal(doc.format, 'PVOCS1');
  assert.equal(doc.message, approvalMessage(doc.intent));
  assert.ok(kv.m.has(`cosign/a:${doc.id}`) && kv.m.has('cosign/p:S:7'));
  assert.equal(verifyApproval(doc, key.public_key_hex).valid, true);
  const bad = { ...doc, intent: { ...doc.intent, amount_micro_ccd: '1' } };
  assert.equal(verifyApproval(bad, key.public_key_hex).valid, false);
  const other = loadCosignKey({ COSIGNER_SEED_HEX: '33'.repeat(32) });
  assert.equal(verifyApproval(doc, other.public_key_hex).valid, false);
});

test('pay_ccd parameter decodes to the payable key; short parameters do not', () => {
  const bytes = Buffer.concat([Buffer.alloc(32, 7), Buffer.from([5, 0, 0, 0, 0, 0, 0, 0])]).toString('hex');
  const k = payableKeyOf(bytes);
  assert.equal(k.payable_id, '5'); assert.ok(k.seller.length >= 50);
  assert.equal(payableKeyOf('00'), null);
  assert.equal(publicCosignInfo(null).enabled, false);
});
