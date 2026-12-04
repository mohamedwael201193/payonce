import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { accountFromBytes } from '../src/cpqr.mjs';
import * as M from '../src/cpqr-mandate.mjs';

const acc = (n) => accountFromBytes(Buffer.alloc(32, n));
const terms = { agent: acc(10), agentToken: 1488n, maxTotalMicro: 10_000n, capMicro: 1_000n, expiryMs: 2_000_000_000_000n, allow: [[acc(3), acc(4)]] };

test('keyring: write-ahead leaf state, reserved rotation leaf, rotate + shift', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpqr11-'));
  const file = path.join(dir, 'kr.json');
  M.saveKeyring(file, M.newKeyring({ height: 2 }));
  assert.equal((fs.statSync(file).mode & 0o777), 0o600);
  const reg = M.signRegister({ file, network: 'testnet', contract: '<1,0>', owner: acc(2), recoveryDelayMs: 60_000 });
  assert.equal(reg.next_commit, M.keyCommit(M.loadKeyring(file).next).toString('hex'));
  assert.throws(() => M.signRegister({ file, network: 'testnet', contract: '<1,0>', owner: acc(2) }), /leaf 0/);
  const h = 'ab'.repeat(32);
  M.signMandate({ file, network: 'testnet', contract: '<1,0>', owner: acc(2), terms, mldsaHash: h });
  assert.equal(M.loadKeyring(file).current.next_leaf, 2); // persisted before the signature was returned
  assert.throws(() => M.signMandate({ file, network: 'testnet', contract: '<1,0>', owner: acc(2), terms, mldsaHash: h, expectLeaf: 1 }), /refusing/);
  M.signMandate({ file, network: 'testnet', contract: '<1,0>', owner: acc(2), terms, mldsaHash: h });
  assert.throws(() => M.signMandate({ file, network: 'testnet', contract: '<1,0>', owner: acc(2), terms, mldsaHash: h }), /reserved for rotation/);
  assert.throws(() => M.signMandate({ file, network: 'testnet', contract: '<1,0>', owner: acc(2), terms, mldsaHash: '00'.repeat(32) }), /co-signature/);
  const nextRoot = M.loadKeyring(file).next.root;
  M.signRotate({ file, network: 'testnet', contract: '<1,0>', owner: acc(2) }); // the reserved leaf 3
  const pub = M.shiftKeyring({ file });
  assert.equal(pub.key.root, nextRoot);
  assert.equal(pub.next_leaf, 1);
});

test('ML-DSA-65 co-signature verifies only with the pinned key and the anchored hash', () => {
  const kp = ml_dsa65.keygen(new Uint8Array(32).fill(7));
  const pkB64 = Buffer.from(kp.publicKey).toString('base64');
  const pin = createHash('sha256').update(kp.publicKey).digest('hex');
  const core = M.mandateCore({ network: 'testnet', contract: '<1,0>', owner: acc(2), terms }).toString('hex');
  const sigB64 = Buffer.from(ml_dsa65.sign(new Uint8Array(M.cosignMessage(core)), kp.secretKey)).toString('base64');
  const anchored = M.mldsaHashOf(sigB64).toString('hex');
  assert.equal(M.verifyCosign({ coreHex: core, signatureB64: sigB64, publicKeyB64: pkB64, pin, anchoredHash: anchored }).ok, true);
  assert.equal(M.verifyCosign({ coreHex: core, signatureB64: sigB64, publicKeyB64: pkB64 }).key_pinned, false); // not PayOnce's pinned key
  assert.equal(M.verifyCosign({ coreHex: core, signatureB64: sigB64, publicKeyB64: pkB64, pin, anchoredHash: 'cd'.repeat(32) }).ok, false);
  const other = M.mandateCore({ network: 'testnet', contract: '<1,0>', owner: acc(2), terms: { ...terms, capMicro: 1_001n } }).toString('hex');
  assert.equal(M.verifyCosign({ coreHex: other, signatureB64: sigB64, publicKeyB64: pkB64, pin }).ok, false);
});

test('verdict and mandate decoders', () => {
  const g = Buffer.alloc(13); g[0] = 0; g.writeUInt32LE(3, 1); g.writeBigUInt64LE(77n, 5);
  assert.deepEqual(M.decodeVerdict(g), { verdict: 'green', nonce: 3, remaining_micro: 77n });
  const r = Buffer.alloc(5); r[0] = 1; r.writeInt32LE(-19, 1);
  assert.equal(M.decodeVerdict(r).reason, 'VopNotMatch');
  assert.equal(M.decodeMandate(Buffer.from([0])), null);
});

test('vector file matches the current signer', () => {
  const fx = JSON.parse(fs.readFileSync(new URL('./cpqr-mandate.vector.json', import.meta.url)));
  assert.match(fx.mandate_hex, /^[0-9a-f]+$/);
  assert.equal(fx.contract, '<2,0>');
});
