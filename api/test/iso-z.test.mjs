import test from 'node:test';
import assert from 'node:assert/strict';
import { isoZ } from '../src/iso-z.mjs';

test('API timestamps leave as ISO 8601 with Z; signed material is untouched', () => {
  const out = isoZ({ at: '2026-12-04T03:47:42.605+00:00', block: { time: '2026-12-04T23:33:23+00:00' }, list: [{ registeredAt: '2026-11-24T23:22:47.593+00:00' }], ok: '2026-12-09T10:00:00.000Z', note: 'x +00:00', n: 3, record: { at: '2026-12-04T03:47:42.605+00:00' } });
  assert.equal(out.at, '2026-12-04T03:47:42.605Z');
  assert.equal(out.block.time, '2026-12-04T23:33:23Z');
  assert.equal(out.list[0].registeredAt, '2026-11-24T23:22:47.593Z');
  assert.equal(out.ok, '2026-12-09T10:00:00.000Z');
  assert.equal(out.note, 'x +00:00'); assert.equal(out.n, 3);
  assert.equal(out.record.at, '2026-12-04T03:47:42.605+00:00');
});
