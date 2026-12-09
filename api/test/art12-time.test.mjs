import { test } from 'node:test';
import assert from 'node:assert/strict';
import { art12SiblingForReceipt } from '../src/art12-fields.mjs';

const base = {
  art12: { agent: { name: 'a' }, anchor_verified_at: '2026-12-09T09:00:00.000Z' },
  txs: [{ label: 'Payment', tx_hash: 'ab' }],
  verifier: { passed: 15, total: 15, checked_at: '2026-12-09T09:01:00.000Z' },
};

test('event_timestamp is the payment time; the re-verify time is its own field', () => {
  const r = { ...base, payment_at: '2026-12-04T11:00:00.000Z' };
  const a = art12SiblingForReceipt(r);
  assert.equal(a.event_timestamp, '2026-12-04T11:00:00.000Z');
  assert.equal(a.event_timestamp_source, 'block time of the payment transaction');
  assert.equal(a.reverified_at, '2026-12-09T09:00:00.000Z');
  assert.equal(a.retention.retain_until, '2027-06-04T11:00:00.000Z');
  // reading again later moves the re-verify time, never the event time
  const b = art12SiblingForReceipt({ ...r, art12: { ...r.art12, anchor_verified_at: '2026-12-10T00:00:00.000Z' } });
  assert.equal(b.event_timestamp, a.event_timestamp);
  assert.equal(b.reverified_at, '2026-12-10T00:00:00.000Z');
});

test('without a stored payment time the block is honest about its source', () => {
  const a = art12SiblingForReceipt(base);
  assert.equal(a.event_timestamp, '2026-12-09T09:00:00.000Z');
  assert.equal(a.event_timestamp_source, 'Art. 12 anchor verified on chain');
  assert.equal(a.reverified_at, '2026-12-09T09:00:00.000Z');
});
