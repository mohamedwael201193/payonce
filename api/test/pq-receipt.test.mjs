import test from 'node:test';
import assert from 'node:assert/strict';
import { pqKeysFrom, publicKeyInfo, signHead, verifyHead, headMessage } from '../src/pq-receipt.mjs';

test('ML-DSA-65 co-signature on a ledger head verifies keylessly, and fails on any change', () => {
  const keys = pqKeysFrom({ secret: 'test-secret-not-real' });
  const info = publicKeyInfo(keys);
  assert.equal(info.alg, 'ML-DSA-65'); assert.equal(info.bytes, 1952); assert.match(info.public_key_sha256, /^[0-9a-f]{64}$/);
  const head = { seq: 6415, hash: 'ea'.repeat(32), anchor_tx: 'e6'.repeat(32) };
  const s = signHead(keys, head);
  assert.equal(s.message, headMessage(head));
  assert.equal(verifyHead(s, info.public_key_b64), true);
  assert.equal(verifyHead({ ...s, message: headMessage({ ...head, seq: 6416 }) }, info.public_key_b64), false);
  const other = publicKeyInfo(pqKeysFrom({ secret: 'another' }));
  assert.equal(verifyHead(s, other.public_key_b64), false);
});

test('the key is deterministic from its secret (same secret, same public key) and absent without one', () => {
  assert.equal(publicKeyInfo(pqKeysFrom({ secret: 'a' })).public_key_sha256, publicKeyInfo(pqKeysFrom({ secret: 'a' })).public_key_sha256);
  assert.equal(pqKeysFrom({}), null);
  assert.ok(pqKeysFrom({ seedHex: '11'.repeat(32) }));
});
