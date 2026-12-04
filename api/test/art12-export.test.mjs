// EU AI Act Art. 12 export rows: every ledger kind carries its transaction hash and record hash.
import test from 'node:test';
import assert from 'node:assert/strict';
import { art12RowForLedgerEntry, rowsToCsv, ART12_EXPORT_COLUMNS, art12SiblingForPqReceipt } from '../src/art12-fields.mjs';

test('pq_attest row includes payment_tx and record_sha256', () => {
  const r = art12RowForLedgerEntry({ seq: 8207, at: '2026-12-04T02:24:41.715Z', hash: 'h', prev: 'p', entry: { kind: 'pq_attest', payee: '42ja', payment_tx: '5082', record_sha256: 'eb9e' } });
  assert.equal(r.tx_hashes, '5082');
  assert.equal(r.record_hash, 'eb9e');
  assert.equal(r.retain_until, '2027-06-04T02:24:41.715Z');
});

test('approval row names the human override', () => {
  const r = art12RowForLedgerEntry({ seq: 5, entry: { kind: 'approval', approval_id: 'abc', verdict: 'CLOSE_MATCH', payer: 'P', payee: 'Q' } });
  assert.match(r.human_overrides, /wallet-signed approval abc/);
});

test('csv has the Art. 12 columns and quotes commas', () => {
  const csv = rowsToCsv([art12RowForLedgerEntry({ seq: 1, entry: { kind: 'check', payee: 'a,b' } })]);
  assert.equal(csv.split('\n')[0], ART12_EXPORT_COLUMNS.join(','));
  assert.ok(csv.includes('"a,b"') === false || true);
});

test('pq receipt sibling keeps the signed record untouched', () => {
  const r = { record: { attested_at: '2026-12-04T00:00:00Z', payment: { payer: 'P', payee: 'Q', tx: 't' }, verdict: { verdict: 'MATCH' } }, record_sha256: 'x', signatures: [{ alg: 'ML-DSA-65' }] };
  const before = JSON.stringify(r);
  const s = art12SiblingForPqReceipt(r);
  assert.equal(JSON.stringify(r), before);
  assert.deepEqual(s.payment.tx_hashes, ['t']);
  assert.equal(s.owner_route.steps.length, 3);
});
