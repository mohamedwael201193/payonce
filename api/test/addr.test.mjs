import test from 'node:test';
import assert from 'node:assert/strict';
import { isAccountAddress } from '../src/addr.mjs';

test('account address: base58check with version 1 and a double-SHA-256 checksum', () => {
  const ok = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
  assert.equal(isAccountAddress(ok), true);
  assert.equal(isAccountAddress('42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB'), true);
  assert.equal(isAccountAddress(`${ok.slice(0, -1)}f`), false); // one character off: bad checksum
  assert.equal(isAccountAddress(ok.slice(1)), false);
  assert.equal(isAccountAddress('0'.repeat(50)), false);
  assert.equal(isAccountAddress(null), false);
});
