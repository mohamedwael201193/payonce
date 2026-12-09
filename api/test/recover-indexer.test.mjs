import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ccdscanPayCcdNear, ccdscanPayCcdTxs } from '../src/ccdscan.mjs';
import { recoverFromCcdscan } from '../src/recover.mjs';

// Indexer fixture shaped like CCDScan: 111 events over pages of 100; the payment of payable 188 sits on page 4 (skip 300).
const PAID = Date.parse('2026-12-04T05:04:14.605Z');
const TX = 'e50e8fbfdbfffe9728176bb1ce0a0f682d74fbc8c4e6049d7e798b6cd6f05e2d';
const OTHER = 'a'.repeat(64);
const log188 = [6, 4, 143, 6, 155, 44, 9, 228, 188, 0, 0, 0, 0, 0, 0, 0];
const events = [];
for (let i = 0; i < 350; i += 1) events.push({ transactionHash: OTHER, blockSlotTime: '2026-12-08T00:00:00+00:00', event: { __typename: 'ContractUpdated', receiveName: 'payable_registry_v3.register_payable', contractLogsRaw: [] } });
events[320] = { transactionHash: TX, blockSlotTime: '2026-12-04T05:04:14.605+00:00', event: { __typename: 'ContractUpdated', receiveName: 'payable_registry_v3.pay_ccd', contractLogsRaw: [log188] } };
events[10] = { transactionHash: 'b'.repeat(64), blockSlotTime: '2026-12-08T00:00:00+00:00', event: { __typename: 'ContractUpdated', receiveName: 'payable_registry_v3.pay_ccd', contractLogsRaw: [] } };
const fakeFetch = async (_url, init) => {
  const q = JSON.parse(init.body).query;
  const skip = Number(/skip:(\d+)/.exec(q)[1]);
  const take = Number(/take:(\d+)/.exec(q)[1]);
  return { ok: true, json: async () => ({ data: { contract: { contractEvents: { items: events.slice(skip, skip + take) } } } }) };
};

test('indexer pay_ccd list pages past the first 100 events', async () => {
  const list = await ccdscanPayCcdTxs(13173, { fetch: fakeFetch });
  assert.ok(list.includes(TX), 'the payment on page 4 is listed');
});

test('indexer candidates near paidAt carry the raw log with the payable id', async () => {
  const near = await ccdscanPayCcdNear(13173, PAID, { fetch: fakeFetch });
  assert.deepEqual(near.map((x) => x.hash), [TX]);
  const idLe = Buffer.alloc(8); idLe.writeBigUInt64LE(188n);
  assert.ok(near[0].logs.some((b) => b.includes(idLe)));
});

test('recoverFromCcdscan finds the payment from the indexer log without a node read', async () => {
  const view = { id: 188, book_index: 13173, amount: '500000', payee: 'x', record: { paidAtMs: PAID } };
  const got = await recoverFromCcdscan(view, { fetch: fakeFetch, list: async () => { throw new Error('node list not needed'); } });
  assert.equal(got, TX);
});
