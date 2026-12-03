import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createPrivateKey, createPublicKey } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { AccountAddress, buildBasicAccountSigner, signMessage, verifyMessageSignature } from '@concordium/web-sdk';
import { createPqBind, bindAnchorHex, PqBindError } from '../src/pq-bind.mjs';

const ACC = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
const memKv = () => { const m = new Map(); const k = (n, x) => `${n}|${x}`; return { m, get: async (n, x) => m.get(k(n, x)) ?? null, put: async (n, x, v) => { m.set(k(n, x), v); }, putIfAbsent: async (n, x, v) => (m.has(k(n, x)) ? false : (m.set(k(n, x), v), true)) }; };
// A real Concordium wallet-style signature (web-sdk signMessage) checked with the real verifyMessageSignature.
const edSk = randomBytes(32).toString('hex');
const edPk = Buffer.from(createPublicKey(createPrivateKey({ key: Buffer.from('302e020100300506032b657004220420' + edSk, 'hex'), format: 'der', type: 'pkcs8' })).export({ format: 'jwk' }).x, 'base64url').toString('hex');
const accountInfo = { accountAddress: AccountAddress.fromBase58(ACC), accountThreshold: 1, accountCredentials: { 0: { v: 0, value: { type: 'normal', contents: { credentialPublicKeys: { threshold: 1, keys: { 0: { schemeId: 'Ed25519', verifyKey: edPk } } } } } } } };
const walletSign = (msg) => signMessage(AccountAddress.fromBase58(ACC), msg, buildBasicAccountSigner(edSk));
const kp = ml_dsa65.keygen(randomBytes(32));
const pkB64 = Buffer.from(kp.publicKey).toString('base64');
const pqSign = (msg, sk = kp.secretKey) => Buffer.from(ml_dsa65.sign(new TextEncoder().encode(msg), sk)).toString('base64');

function setup(over = {}) {
  const kv = memKv(); const sent = []; const entries = [];
  const b = createPqBind({ kv, verifyWallet: async (a, m, s) => verifyMessageSignature(m, s, accountInfo), ledger: { append: async (e) => (entries.push(e), { seq: entries.length, entry_hash: 'h' + entries.length }), anchorHead: async () => ({}) }, send: async (hex) => (sent.push(hex), { txHash: 'ab'.repeat(32) }), ...over });
  return { b, kv, sent, entries };
}

test('PVOPB1: dual-signed binding is stored, ledgered and anchored once', async () => {
  const { b, sent, entries } = setup();
  const r = await b.request({ account: ACC, pq_public_key_b64: pkB64 });
  assert.match(r.statement, /PVOPB1/); assert.match(r.statement, new RegExp(ACC));
  const bound = await b.verify(r.request_id, { pq_signature_b64: pqSign(r.statement), wallet_signature: await walletSign(r.statement) });
  assert.equal(bound.version, 1); assert.equal(bound.anchor.state, 'sent'); assert.equal(sent.length, 1);
  assert.equal(sent[0], bindAnchorHex(r.statement)); assert.equal(Buffer.from(sent[0], 'hex').length, 38);
  assert.equal(entries[0].kind, 'pq_bind');
  assert.deepEqual(await b.status(ACC), { bound: true, key_sha256: bound.pk_sha256, version: 1, bound_at: bound.bound_at, anchor_tx: 'ab'.repeat(32), challenge: 'POST /api/pq/challenge {account}' });
  // replaying the same request does not re-anchor
  await b.verify(r.request_id, {}); assert.equal(sent.length, 1);
});

test('PVOPB1: rejects a wrong PQ signature, a wrong wallet signature, bad keys and expiry', async () => {
  const { b, sent } = setup();
  await assert.rejects(b.request({ account: ACC, pq_public_key_b64: 'AAAA' }), (e) => e.code === 'bad_key');
  await assert.rejects(b.request({ account: 'nope', pq_public_key_b64: pkB64 }), (e) => e.code === 'bad_account');
  const r = await b.request({ account: ACC, pq_public_key_b64: pkB64 });
  const other = ml_dsa65.keygen(randomBytes(32));
  await assert.rejects(b.verify(r.request_id, { pq_signature_b64: pqSign(r.statement, other.secretKey), wallet_signature: await walletSign(r.statement) }), (e) => e.code === 'bad_pq_signature');
  await assert.rejects(b.verify(r.request_id, { pq_signature_b64: pqSign(r.statement), wallet_signature: await walletSign(r.statement + 'x') }), (e) => e.code === 'bad_wallet_signature');
  assert.equal(sent.length, 0); assert.deepEqual(await b.status(ACC), { bound: false });
  let t = Date.now(); const { b: b2 } = setup({ now: () => t });
  const r2 = await b2.request({ account: ACC, pq_public_key_b64: pkB64 }); t += 16 * 60_000;
  await assert.rejects(b2.verify(r2.request_id, { pq_signature_b64: pqSign(r2.statement), wallet_signature: await walletSign(r2.statement) }), (e) => e instanceof PqBindError && e.code === 'expired');
});

test('PVOPB1: an unknown-status anchor is never resent', async () => {
  let calls = 0;
  const { b } = setup({ send: async () => { calls++; throw new Error('timeout'); } });
  const r = await b.request({ account: ACC, pq_public_key_b64: pkB64 });
  const bound = await b.verify(r.request_id, { pq_signature_b64: pqSign(r.statement), wallet_signature: await walletSign(r.statement) });
  assert.equal(bound.anchor.state, 'unknown'); assert.equal(calls, 1);
});

test('PVOPC1: challenge-response proves the payee holds the bound ML-DSA key', async () => {
  const { b } = setup();
  await assert.rejects(b.challenge({ account: ACC }), (e) => e.code === 'not_bound');
  const r = await b.request({ account: ACC, pq_public_key_b64: pkB64 });
  await b.verify(r.request_id, { pq_signature_b64: pqSign(r.statement), wallet_signature: await walletSign(r.statement) });
  const c = await b.challenge({ account: ACC });
  assert.match(c.challenge, /^PVOPC1\|testnet\|/);
  const other = ml_dsa65.keygen(randomBytes(32));
  await assert.rejects(b.answer(c.challenge_id, { signature_b64: pqSign(c.challenge, other.secretKey) }), (e) => e.code === 'bad_pq_signature');
  const ok = await b.answer(c.challenge_id, { signature_b64: pqSign(c.challenge) });
  assert.equal(ok.answered, true);
  assert.equal((await b.getChallenge(c.challenge_id)).answered, true);
});
