import test from 'node:test';
import assert from 'node:assert/strict';
import { newestCoveredRecord } from '../src/history.mjs';

test('history default record: newest PQ record covered by the checked root', () => {
  const items = [{ seq: 300, tx: 'newer' }, { seq: 150, tx: 'covered' }, { seq: 100, tx: 'older' }];
  assert.equal(newestCoveredRecord(items, 200), 'covered');
  assert.equal(newestCoveredRecord(items, 300), 'newer');
  assert.equal(newestCoveredRecord([{ seq: 300, tx: 'newer' }], 200), 'newer');
  assert.equal(newestCoveredRecord([], 200), null);
});
