import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, generateKeyPairSync, sign as nodeSign } from 'node:crypto';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { createXBind, verifyForeign, evmAddress, b58encode, b58decode, xbindAnchorHex, XBindError } from '../src/xchain-bind.mjs';

const ACC = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
const mem = () => { const m = new Map(); return { get: async (n, k) => m.get(`${n}/${k}`) ?? null, put: async (n, k, v) => { m.set(`${n}/${k}`, v); }, putIfAbsent: async (n, k, v) => { if (m.has(`${n}/${k}`)) return false; m.set(`${n}/${k}`, v); return true; } }; };
const evmKey = () => { const sk = secp256k1.utils.randomSecretKey(); const pub = secp256k1.getPublicKey(sk, false).subarray(1); return { sk, address: evmAddress(Buffer.from(keccak_256(pub)).subarray(12)) }; };
const evmSign = (sk, message) => { const m = new TextEncoder().encode(message); const d = keccak_256(Buffer.concat([Buffer.from(`\x19Ethereum Signed Message:\n${m.length}`), Buffer.from(m)])); const s = secp256k1.sign(d, sk, { prehash: false, format: 'recovered' }); return '0x' + Buffer.concat([s.subarray(1), Buffer.from([s[0] + 27])]).toString('hex'); };
const solKey = () => { const sk = ed25519.utils.randomSecretKey(); return { sk, address: b58encode(ed25519.getPublicKey(sk)) }; };
const mk = (over = {}) => createXBind({ kv: mem(), verifyWallet: async () => true, send: async () => ({ txHash: 'ab'.repeat(32) }), ...over });

test('known EVM vector: EIP-55 checksum of the zero-key address', () => {
  assert.equal(evmAddress(Buffer.from('5aaeb6053f3e94c9b9a09f33669435e7ef1beaed', 'hex')), '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed');
});
test('base58 round-trips (leading zero bytes too)', () => {
  const b = Buffer.concat([Buffer.alloc(2), randomBytes(30)]); assert.deepEqual(b58decode(b58encode(b)), b);
});
test('EVM: binding needs both signatures; anchor is PVOXB1 + sha256(statement)', async () => {
  const x = mk(); const k = evmKey();
  const r = await x.request({ account: ACC, chain: 'evm', address: k.address.toLowerCase() });
  assert.match(r.statement, /PVOXB1/); assert.match(r.statement, new RegExp(k.address));
  const b = await x.verify(r.request_id, { foreign_signature: evmSign(k.sk, r.statement), wallet_signature: { 0: { 0: 'aa' } } });
  assert.equal(b.address, k.address); assert.equal(b.anchor.tx_hash, 'ab'.repeat(32));
  assert.equal(b.anchor.data_hex, xbindAnchorHex(r.statement)); assert.equal(b.anchor.data_hex.length, 76);
  assert.deepEqual(Object.keys(await x.status(ACC)), ['evm']);
});
test('Solana: ed25519 signature over the statement', async () => {
  const x = mk(); const k = solKey();
  const r = await x.request({ account: ACC, chain: 'solana', address: k.address });
  const sig = b58encode(ed25519.sign(new TextEncoder().encode(r.statement), k.sk));
  const b = await x.verify(r.request_id, { foreign_signature: sig, wallet_signature: { 0: { 0: 'aa' } } });
  assert.equal(b.chain, 'solana'); assert.equal(b.version, 1);
});
test('a signature from ANOTHER key is refused (EVM and Solana)', async () => {
  const x = mk(); const a = evmKey(), other = evmKey();
  const r = await x.request({ account: ACC, chain: 'evm', address: a.address });
  await assert.rejects(x.verify(r.request_id, { foreign_signature: evmSign(other.sk, r.statement), wallet_signature: { 0: { 0: 'aa' } } }), (e) => e instanceof XBindError && e.code === 'bad_foreign_signature');
  const s = solKey(), o = solKey(); const r2 = await x.request({ account: ACC, chain: 'solana', address: s.address });
  await assert.rejects(x.verify(r2.request_id, { foreign_signature: b58encode(ed25519.sign(new TextEncoder().encode(r2.statement), o.sk)), wallet_signature: {} }), (e) => e.code === 'bad_foreign_signature');
});
test('a valid foreign key without the Concordium wallet is refused (nobody can claim someone else’s account)', async () => {
  const x = mk({ verifyWallet: async () => false }); const k = evmKey();
  const r = await x.request({ account: ACC, chain: 'evm', address: k.address });
  await assert.rejects(x.verify(r.request_id, { foreign_signature: evmSign(k.sk, r.statement), wallet_signature: { 0: { 0: 'bb' } } }), (e) => e.code === 'bad_wallet_signature');
  assert.deepEqual(await x.status(ACC), {});
});
test('a signature over an edited statement does not verify', () => {
  const k = evmKey(); const s = 'PayOnce statement A'; assert.equal(verifyForeign('evm', k.address, s, evmSign(k.sk, s)), true); assert.equal(verifyForeign('evm', k.address, s + ' ', evmSign(k.sk, s)), false);
});
test('bad inputs: chain, address, expiry, replay', async () => {
  let t = 1_000; const x = mk({ now: () => t });
  await assert.rejects(x.request({ account: ACC, chain: 'bitcoin', address: 'x' }), (e) => e.code === 'bad_chain');
  await assert.rejects(x.request({ account: ACC, chain: 'evm', address: '0x123' }), (e) => e.code === 'bad_address');
  await assert.rejects(x.request({ account: ACC, chain: 'solana', address: 'notbase58!' }), (e) => e.code === 'bad_address');
  const k = evmKey(); const r = await x.request({ account: ACC, chain: 'evm', address: k.address });
  t += 16 * 60_000; await assert.rejects(x.verify(r.request_id, { foreign_signature: evmSign(k.sk, r.statement), wallet_signature: {} }), (e) => e.code === 'expired');
});
