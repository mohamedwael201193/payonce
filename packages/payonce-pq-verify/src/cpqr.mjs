// Concordium PQ Release (CPQR-1): signer + verifier for `concordium_pq_vault` and any CPQR-1 contract.
// Reference implementation by PayOnce, built by devmo: https://github.com/mohamedwael201193/payonce
// Byte-for-byte mirror of contracts/concordium_pq_vault/src/{wots.rs,lib.rs}. Spec: docs/CPQR-1.md.
//
// WOTS+ (w=16, n=32, SHA-256, SPHINCS+-style tweakable hash) under a Merkle tree of one-time keys.
// The signer is STATEFUL: each leaf signs once. `signRelease` advances and persists the key state
// BEFORE it returns a signature, so a crash can never lead to the same leaf signing two messages.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const N = 32, W = 16, LEN1 = 64, LEN2 = 3, LEN = 67, MAX_HEIGHT = 20;
export const TAG_RELEASE = Buffer.concat([Buffer.from('Concordium/CPQR1/release'), Buffer.alloc(0)]);
export const TAG_ROTATE = Buffer.concat([Buffer.from('Concordium/CPQR1/rotate'), Buffer.alloc(1)]);
export const TAG_POP = Buffer.concat([Buffer.from('Concordium/CPQR1/keypop'), Buffer.alloc(1)]);
/** CPQR-1 algorithm 1: WOTS+ w=16 n=32 SHA-256 under a Merkle tree of one-time keys. */
export const ALG_WOTS_SHA256_W16 = 1;
export const ERRORS = Object.freeze({
  [-1]: 'ParseParams', [-2]: 'NotAccount', [-3]: 'KeyAlreadyRegistered', [-4]: 'BadKeyParams', [-5]: 'NoPqKey',
  [-6]: 'ZeroAmount', [-7]: 'LockNotFound', [-8]: 'LockNotOpen', [-9]: 'LeafUsed', [-10]: 'LeafOutOfOrder',
  [-11]: 'KeysExhausted', [-12]: 'BadSignatureShape', [-13]: 'BadSignature', [-14]: 'BookUnavailable',
  [-15]: 'PayeeNotInBook', [-16]: 'PayeeNotBound', [-17]: 'PayeeNotMature', [-18]: 'NoVopAck', [-19]: 'VopNotMatch',
  [-20]: 'VopAckStale', [-21]: 'TransferFailed', [-22]: 'LogFull', [-23]: 'NoInitAmount',
  [-24]: 'KeyPreviouslyUsed', [-25]: 'UnsupportedAlg', [-26]: 'BadProofOfPossession',
});

const sha = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest(); };
const u32be = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const u32le = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const u64le = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const hexb = (h, len = 32) => { const b = Buffer.from(String(h).replace(/^0x/, ''), 'hex'); if (b.length !== len) throw new Error(`expected ${len} bytes`); return b; };

export function adrs(kind, a, b, c) { const o = Buffer.alloc(16); o[0] = kind; o.writeUInt32BE(a >>> 0, 4); o.writeUInt32BE(b >>> 0, 8); o.writeUInt32BE(c >>> 0, 12); return o; }
export const F = (seed, ad, x) => sha(seed, ad, x);

export function digits(d) {
  const out = new Array(LEN);
  for (let k = 0; k < 32; k++) { out[2 * k] = d[k] >> 4; out[2 * k + 1] = d[k] & 15; }
  let csum = 0; for (let i = 0; i < LEN1; i++) csum += 15 - out[i];
  out[64] = (csum >> 8) & 15; out[65] = (csum >> 4) & 15; out[66] = csum & 15;
  return out;
}
export function chain(seed, leaf, i, x, start, steps) { for (let j = start; j < start + steps; j++) x = F(seed, adrs(0, leaf, i, j), x); return x; }
export const leafHash = (seed, leaf, pk) => sha(seed, adrs(1, leaf, 0, 0), ...pk);
export const nodeHash = (seed, level, index, l, r) => sha(seed, adrs(2, level, index, 0), l, r);
export function rootFromPath(seed, leaf, lh, path) {
  let node = lh, idx = leaf;
  path.forEach((sib, lvl) => { const p = idx >>> 1; node = (idx & 1) === 0 ? nodeHash(seed, lvl + 1, p, node, sib) : nodeHash(seed, lvl + 1, p, sib, node); idx = p; });
  return node;
}
/** Verify a CPQR-1 signature: true iff (sig, path) authorizes digest d at `leaf` under (root, seed, height). */
export function verify({ seed, root, height, leaf, digest, sig, path }) {
  [seed, root, digest] = [seed, root, digest].map((x) => (Buffer.isBuffer(x) ? x : hexb(x)));
  sig = sig.map((x) => (Buffer.isBuffer(x) ? x : hexb(x))); path = path.map((x) => (Buffer.isBuffer(x) ? x : hexb(x)));
  if (!(height >= 1 && height <= MAX_HEIGHT) || path.length !== height || sig.length !== LEN || leaf >= 2 ** height || leaf < 0) return false;
  const m = digits(digest);
  const pk = sig.map((s, i) => chain(seed, leaf, i, s, m[i], 15 - m[i]));
  return rootFromPath(seed, leaf, leafHash(seed, leaf, pk), path).equals(root);
}

// ---- signer ----
export const skElem = (skSeed, leaf, i) => sha(skSeed, adrs(3, leaf, i, 0));
export const wotsPk = (skSeed, seed, leaf) => Array.from({ length: LEN }, (_, i) => chain(seed, leaf, i, skElem(skSeed, leaf, i), 0, 15));
export function wotsSign(skSeed, seed, leaf, d) { const m = digits(d); return m.map((mi, i) => chain(seed, leaf, i, skElem(skSeed, leaf, i), 0, mi)); }
export function buildTree(skSeed, seed, height) {
  const levels = [Array.from({ length: 2 ** height }, (_, l) => leafHash(seed, l, wotsPk(skSeed, seed, l)))];
  for (let lvl = 1; lvl <= height; lvl++) { const prev = levels[lvl - 1]; levels.push(Array.from({ length: prev.length / 2 }, (_, k) => nodeHash(seed, lvl, k, prev[2 * k], prev[2 * k + 1]))); }
  return levels;
}
export function authPath(levels, leaf) { const out = []; let idx = leaf; for (let l = 0; l < levels.length - 1; l++) { out.push(levels[l][idx ^ 1]); idx >>>= 1; } return out; }

// ---- Concordium encodings ----
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** Concordium account address (base58check, version byte 1) -> 32 bytes. */
export function accountBytes(addr) {
  let n = 0n; for (const ch of String(addr)) { const v = B58.indexOf(ch); if (v < 0) throw new Error('bad base58 address'); n = n * 58n + BigInt(v); }
  let hex = n.toString(16); if (hex.length % 2) hex = '0' + hex;
  let b = Buffer.from(hex, 'hex'); const lead = String(addr).match(/^1*/)[0].length; b = Buffer.concat([Buffer.alloc(lead), b]);
  if (b.length !== 37 || b[0] !== 1) throw new Error('not a Concordium account address');
  const body = b.subarray(0, 33); if (!sha(sha(body)).subarray(0, 4).equals(b.subarray(33))) throw new Error('address checksum mismatch');
  return Buffer.from(b.subarray(1, 33));
}
export function accountFromBytes(bytes) {
  const body = Buffer.concat([Buffer.from([1]), Buffer.from(bytes)]); const full = Buffer.concat([body, sha(sha(body)).subarray(0, 4)]);
  let n = BigInt('0x' + full.toString('hex')); let s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const x of full) { if (x === 0) s = '1' + s; else break; }
  return s;
}
const cAddr = (v) => { const m = String(v).match(/^<?(\d+),\s*(\d+)>?$/); if (!m) throw new Error('contract address must look like <index,subindex>'); return [BigInt(m[1]), BigInt(m[2])]; };

/** The digest the vault checks: SHA256(TAG_RELEASE || vault || owner || root || leaf BE || lock LE || seller || payee || amount LE || payable_ref). */
export function releaseDigest({ vault, owner, root, leaf, lockId, seller, payee, amountMicroCcd, payableRef }) {
  const [i, s] = cAddr(vault);
  return sha(TAG_RELEASE, u64le(i), u64le(s), accountBytes(owner), hexb(root), u32be(leaf), u64le(lockId), accountBytes(seller), accountBytes(payee), u64le(amountMicroCcd), hexb(payableRef));
}
export function rotateDigest({ vault, owner, root, leaf, newAlg = 1, newRoot, newSeed, newHeight }) {
  const [i, s] = cAddr(vault);
  return sha(TAG_ROTATE, u64le(i), u64le(s), accountBytes(owner), hexb(root), u32be(leaf), Buffer.from([newAlg]), hexb(newRoot), hexb(newSeed), Buffer.from([newHeight]));
}
/** Proof-of-possession digest, signed by leaf 0 of the key being registered / rotated to. */
export function popDigest({ vault, owner, alg = 1, root, seed, height }) {
  const [i, s] = cAddr(vault);
  return sha(TAG_POP, u64le(i), u64le(s), accountBytes(owner), Buffer.from([alg]), hexb(root), hexb(seed), Buffer.from([height]));
}
/** Serialized `ReleaseParam` (lock_id u64 LE, seller, payee, leaf u32 LE, Vec sig, Vec path; Vec = u32 LE length + items). */
export function encodeReleaseParam({ lockId, seller, payee, leaf, sig, path }) {
  return Buffer.concat([u64le(lockId), accountBytes(seller), accountBytes(payee), u32le(leaf), u32le(sig.length), ...sig.map((x) => (Buffer.isBuffer(x) ? x : hexb(x))), u32le(path.length), ...path.map((x) => (Buffer.isBuffer(x) ? x : hexb(x)))]);
}
export function decodeReleaseParam(buf) {
  buf = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'hex');
  let o = 0; const take = (n) => { if (o + n > buf.length) throw new Error('short ReleaseParam'); const b = buf.subarray(o, o + n); o += n; return b; };
  const lockId = take(8).readBigUInt64LE(); const seller = accountFromBytes(take(32)); const payee = accountFromBytes(take(32)); const leaf = take(4).readUInt32LE();
  const ns = take(4).readUInt32LE(); if (ns > 1000) throw new Error('sig too long'); const sig = Array.from({ length: ns }, () => Buffer.from(take(32)));
  const np = take(4).readUInt32LE(); if (np > 64) throw new Error('path too long'); const path = Array.from({ length: np }, () => Buffer.from(take(32)));
  if (o !== buf.length) throw new Error('trailing bytes');
  return { lockId, seller, payee, leaf, sig, path };
}
const vec = (xs) => Buffer.concat([u32le(xs.length), ...xs.map((x) => (Buffer.isBuffer(x) ? x : hexb(x)))]);
export function encodeRegisterParam({ alg = 1, root, seed, height, popSig, popPath }) { return Buffer.concat([Buffer.from([alg]), hexb(root), hexb(seed), Buffer.from([height]), vec(popSig), vec(popPath)]); }
export function encodeRotateParam({ newAlg = 1, newRoot, newSeed, newHeight, leaf, sig, path, newPopSig, newPopPath }) {
  return Buffer.concat([Buffer.from([newAlg]), hexb(newRoot), hexb(newSeed), Buffer.from([newHeight]), u32le(leaf), vec(sig), vec(path), vec(newPopSig), vec(newPopPath)]);
}

// ---- stateful key file (SECRET; keep it out of any repo, mode 600) ----
/** Create a key: returns { file contents, public { root, seed, height } }. The tree is recomputed from sk_seed on demand. */
export function keygen({ height = 10, skSeed = randomBytes(32), seed = randomBytes(32) } = {}) {
  if (!(height >= 1 && height <= MAX_HEIGHT)) throw new Error('height 1..20');
  const levels = buildTree(skSeed, seed, height);
  const pub = { format: 'CPQR-1-pk', alg: ALG_WOTS_SHA256_W16, scheme: 'WOTS+ w=16 n=32 SHA-256 / Merkle', height, root: levels[height][0].toString('hex'), seed: seed.toString('hex') };
  const secret = { ...pub, format: 'CPQR-1-sk', sk_seed: skSeed.toString('hex'), next_leaf: 0, signed: [] };
  return { secret, public: pub, levels };
}
/** Durable write-ahead save (red-team S1): write + fsync the temp file, rename, fsync the directory.
 *  Callers return a signature only after this completes, so a power loss can never roll the key file
 *  back behind a signature that already left. */
export function writeDurable(file, data) {
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
  const dir = path.dirname(path.resolve(file));
  try { const d = fs.openSync(dir, 'r'); try { fs.fsyncSync(d); } finally { fs.closeSync(d); } } catch { /* directory fsync unsupported on this platform */ }
}
export function saveKey(file, secret) { writeDurable(file, JSON.stringify(secret, null, 2)); }
export function loadKey(file) { const k = JSON.parse(fs.readFileSync(file, 'utf8')); if (k.format !== 'CPQR-1-sk') throw new Error('not a CPQR-1 secret key file'); return k; }
export const publicOf = (k) => ({ format: 'CPQR-1-pk', alg: k.alg ?? 1, scheme: k.scheme, height: k.height, root: k.root, seed: k.seed });

const treeCache = new Map();
function levelsFor(k) {
  const id = `${k.root}`; if (!treeCache.has(id)) treeCache.set(id, buildTree(hexb(k.sk_seed), hexb(k.seed), k.height));
  const lv = treeCache.get(id); if (lv[k.height][0].toString('hex') !== k.root) throw new Error('key file does not match its root'); return lv;
}

/**
 * Sign a release with the next unused leaf. Persists next_leaf+1 to `file` BEFORE returning (write-ahead),
 * so the same leaf can never sign a second, different message. `leaf` may be passed to re-check the
 * on-chain next_leaf; it must equal the key's next_leaf.
 */
export function signRelease({ file, key = file ? loadKey(file) : null, vault, owner, lockId, seller, payee, amountMicroCcd, payableRef, leaf }) {
  if (!key) throw new Error('key required');
  const use = key.next_leaf;
  if (leaf !== undefined && leaf !== null && Number(leaf) !== use) throw new Error(`leaf ${leaf} != key next_leaf ${use}: refusing (one-time keys)`);
  if (use >= 2 ** key.height - 1) throw new Error('the last leaf is reserved for rotate_key: rotate before signing more releases');
  const digest = releaseDigest({ vault, owner, root: key.root, leaf: use, lockId, seller, payee, amountMicroCcd, payableRef });
  const levels = levelsFor(key);
  key.next_leaf = use + 1;
  key.signed.push({ leaf: use, digest: digest.toString('hex'), lock_id: String(lockId), payee, at: new Date().toISOString() });
  if (file) saveKey(file, key);
  const sig = wotsSign(hexb(key.sk_seed), hexb(key.seed), use, digest);
  const path = authPath(levels, use);
  const param = encodeReleaseParam({ lockId, seller, payee, leaf: use, sig, path });
  return { leaf: use, digest: digest.toString('hex'), sig: sig.map((x) => x.toString('hex')), path: path.map((x) => x.toString('hex')), param_hex: param.toString('hex'), param_bytes: param.length };
}

/** Leaf 0 proves possession for registration on `vault` by `owner`. Persists next_leaf = 1 first. */
export function signRegister({ file, key = file ? loadKey(file) : null, vault, owner }) {
  if (key.next_leaf !== 0) throw new Error('leaf 0 already used: a registered key cannot be registered again');
  const pub = publicOf(key);
  const digest = popDigest({ vault, owner, alg: pub.alg, root: key.root, seed: key.seed, height: key.height });
  const levels = levelsFor(key);
  key.next_leaf = 1; key.signed.push({ leaf: 0, digest: digest.toString('hex'), pop_for: `${vault} ${owner}`, at: new Date().toISOString() });
  if (file) saveKey(file, key);
  const popSig = wotsSign(hexb(key.sk_seed), hexb(key.seed), 0, digest); const popPath = authPath(levels, 0);
  return { digest: digest.toString('hex'), param_hex: encodeRegisterParam({ alg: pub.alg, root: key.root, seed: key.seed, height: key.height, popSig, popPath }).toString('hex') };
}

/** Dual-signed rotation: the current key signs with its next leaf, the new key proves possession with leaf 0. */
export function signRotate({ file, key = file ? loadKey(file) : null, newFile, newKey = newFile ? loadKey(newFile) : null, vault, owner }) {
  const use = key.next_leaf;
  if (use >= 2 ** key.height) throw new Error('all one-time keys used');
  if (newKey.next_leaf !== 0) throw new Error('new key leaf 0 already used');
  const np = publicOf(newKey);
  const digest = rotateDigest({ vault, owner, root: key.root, leaf: use, newAlg: np.alg, newRoot: np.root, newSeed: np.seed, newHeight: np.height });
  const popD = popDigest({ vault, owner, alg: np.alg, root: np.root, seed: np.seed, height: np.height });
  const levels = levelsFor(key); const nlevels = levelsFor(newKey);
  key.next_leaf = use + 1; key.signed.push({ leaf: use, digest: digest.toString('hex'), rotate_to: np.root, at: new Date().toISOString() });
  newKey.next_leaf = 1; newKey.signed.push({ leaf: 0, digest: popD.toString('hex'), pop_for: `${vault} ${owner}`, at: new Date().toISOString() });
  if (file) saveKey(file, key);
  if (newFile) saveKey(newFile, newKey);
  const sig = wotsSign(hexb(key.sk_seed), hexb(key.seed), use, digest); const path = authPath(levels, use);
  const newPopSig = wotsSign(hexb(newKey.sk_seed), hexb(newKey.seed), 0, popD); const newPopPath = authPath(nlevels, 0);
  return { leaf: use, digest: digest.toString('hex'), param_hex: encodeRotateParam({ newAlg: np.alg, newRoot: np.root, newSeed: np.seed, newHeight: np.height, leaf: use, sig, path, newPopSig, newPopPath }).toString('hex') };
}

/**
 * Verify a release (e.g. the parameter of an on-chain `release` / `attempt_release` tx) against a public key
 * and the lock it targets. Recomputes the digest locally; no trust in PayOnce.
 */
export function verifyRelease({ paramHex, vault, owner, root, seed, height, amountMicroCcd, payableRef }) {
  const p = decodeReleaseParam(paramHex);
  const digest = releaseDigest({ vault, owner, root, leaf: p.leaf, lockId: p.lockId, seller: p.seller, payee: p.payee, amountMicroCcd, payableRef });
  const ok = verify({ seed, root, height, leaf: p.leaf, digest, sig: p.sig, path: p.path });
  return { ok, leaf: p.leaf, lock_id: String(p.lockId), seller: p.seller, payee: p.payee, digest: digest.toString('hex') };
}
