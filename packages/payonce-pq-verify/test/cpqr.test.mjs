import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as P from '../src/cpqr.mjs';

const OWNER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const PAYEE = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';

test('address codec roundtrip', () => {
  assert.equal(P.accountFromBytes(P.accountBytes(OWNER)), OWNER);
  assert.throws(() => P.accountBytes(OWNER.slice(0, -1) + 'C'));
});

test('checksum digits extremes match the contract', () => {
  assert.deepEqual(P.digits(Buffer.alloc(32)).slice(64), [3, 12, 0]);
  assert.deepEqual(P.digits(Buffer.alloc(32, 0xff)).slice(64), [0, 0, 0]);
});

test('sign -> verify, tamper -> fail, write-ahead leaf state', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpqr-'));
  const file = path.join(dir, 'k.json');
  const { secret, public: pub } = P.keygen({ height: 4 });
  P.saveKey(file, secret);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const ctx = { vault: '<9999,0>', owner: OWNER, lockId: 3n, seller: PAYEE, payee: PAYEE, amountMicroCcd: 10000n, payableRef: '77'.repeat(32) };
  const reg = P.signRegister({ file, vault: ctx.vault, owner: OWNER });
  assert.ok(reg.param_hex.length > 0);
  assert.throws(() => P.signRegister({ file, vault: ctx.vault, owner: OWNER }), /leaf 0/);
  const s = P.signRelease({ file, ...ctx });
  assert.equal(s.leaf, 1);
  assert.equal(P.loadKey(file).next_leaf, 2);
  const v = P.verifyRelease({ paramHex: s.param_hex, vault: ctx.vault, owner: OWNER, root: pub.root, seed: pub.seed, height: 4, amountMicroCcd: 10000n, payableRef: ctx.payableRef });
  assert.equal(v.ok, true);
  assert.equal(P.verifyRelease({ paramHex: s.param_hex, vault: ctx.vault, owner: OWNER, root: pub.root, seed: pub.seed, height: 4, amountMicroCcd: 10001n, payableRef: ctx.payableRef }).ok, false);
  const bad = Buffer.from(s.param_hex, 'hex'); bad[100] ^= 1;
  assert.equal(P.verifyRelease({ paramHex: bad.toString('hex'), vault: ctx.vault, owner: OWNER, root: pub.root, seed: pub.seed, height: 4, amountMicroCcd: 10000n, payableRef: ctx.payableRef }).ok, false);
  assert.throws(() => P.signRelease({ file, ...ctx, leaf: 1 }), /one-time/);
  const s2 = P.signRelease({ file, ...ctx });
  assert.equal(s2.leaf, 2);
  assert.equal(s2.param_bytes, 8 + 32 + 32 + 4 + 4 + 67 * 32 + 4 + 4 * 32);
});

test('cross-implementation vector (Rust tests verify the same fixture)', () => {
  const fx = JSON.parse(fs.readFileSync(new URL('./cpqr.vector.json', import.meta.url)));
  const sk = Buffer.from(fx.sk_seed, 'hex'); const seed = Buffer.from(fx.seed, 'hex');
  const levels = P.buildTree(sk, seed, fx.height);
  assert.equal(levels[fx.height][0].toString('hex'), fx.root);
  const d = P.releaseDigest(fx.release);
  assert.equal(d.toString('hex'), fx.digest);
  const sig = P.wotsSign(sk, seed, fx.release.leaf, d);
  assert.deepEqual(sig.map((x) => x.toString('hex')), fx.sig);
  assert.equal(P.verify({ seed, root: fx.root, height: fx.height, leaf: fx.release.leaf, digest: d, sig, path: P.authPath(levels, fx.release.leaf) }), true);
});
