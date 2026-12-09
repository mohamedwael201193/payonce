// RFC 6962 / RFC 9162 Merkle trees over 32-byte leaves (PayOnce History Witness, PVOHR1).
//   leaf hash = SHA-256(0x00 || data)     node hash = SHA-256(0x01 || left || right)
// Pure functions: the API, the verifier package and the browser page use the same algorithms.
import { createHash } from 'node:crypto';

const sha = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest(); };
const ZERO_BYTE = Buffer.from([0]);
const ONE_BYTE = Buffer.from([1]);
const hex = (b) => Buffer.from(b).toString('hex');
const buf = (h) => (Buffer.isBuffer(h) ? h : Buffer.from(String(h), 'hex'));

export const leafHash = (data) => sha(ZERO_BYTE, buf(data));
export const nodeHash = (l, r) => sha(ONE_BYTE, buf(l), buf(r));
export const EMPTY_ROOT = hex(sha(Buffer.alloc(0)));

/** Largest power of two strictly smaller than n (n >= 2). */
export function splitPoint(n) { let k = 1; while (k * 2 < n) k *= 2; return k; }

/** MTH over leaf hashes leaves[lo, hi). */
function mth(leaves, lo, hi) {
  const n = hi - lo;
  if (n === 1) return leaves[lo];
  const k = splitPoint(n);
  return nodeHash(mth(leaves, lo, lo + k), mth(leaves, lo + k, hi));
}

/** Root (hex) of the tree over the first `size` leaf hashes (Buffers). */
export function treeRoot(leaves, size = leaves.length) {
  if (size === 0) return EMPTY_ROOT;
  return hex(mth(leaves, 0, size));
}

/** Audit path for leaf m in the tree of `size` leaves (RFC 6962 2.1.1). */
export function inclusionPath(leaves, m, size = leaves.length) {
  if (!(m >= 0 && m < size)) throw new RangeError('leaf index outside the tree');
  const out = [];
  const walk = (idx, lo, hi) => {
    const n = hi - lo;
    if (n === 1) return;
    const k = splitPoint(n);
    if (idx < k) { walk(idx, lo, lo + k); out.push(mth(leaves, lo + k, hi)); }
    else { walk(idx - k, lo + k, hi); out.push(mth(leaves, lo, lo + k)); }
  };
  walk(m, 0, size);
  return out.map(hex);
}

/** Consistency proof between tree sizes m <= n (RFC 6962 2.1.2). */
export function consistencyProof(leaves, m, n = leaves.length) {
  if (!(m > 0 && m <= n && n <= leaves.length)) throw new RangeError('bad tree sizes');
  const out = [];
  const sub = (mm, lo, hi, b) => {
    const nn = hi - lo;
    if (mm === nn) { if (!b) out.push(mth(leaves, lo, hi)); return; }
    const k = splitPoint(nn);
    if (mm <= k) { sub(mm, lo, lo + k, b); out.push(mth(leaves, lo + k, hi)); }
    else { sub(mm - k, lo + k, hi, false); out.push(mth(leaves, lo, lo + k)); }
  };
  sub(m, 0, n, true);
  return out.map(hex);
}

/** RFC 9162 2.1.3.2: verify an inclusion proof. leaf is the LEAF HASH (hex), root hex. */
export function verifyInclusion({ leaf, index, size, path, root }) {
  if (!(index >= 0 && index < size)) return false;
  let fn = index; let sn = size - 1; let r = buf(leaf);
  for (const p of path ?? []) {
    if (sn === 0) return false;
    if ((fn & 1) === 1 || fn === sn) {
      r = nodeHash(p, r);
      if ((fn & 1) === 0) { while (!((fn & 1) === 1 || fn === 0)) { fn = Math.floor(fn / 2); sn = Math.floor(sn / 2); } }
    } else r = nodeHash(r, p);
    fn = Math.floor(fn / 2); sn = Math.floor(sn / 2);
  }
  return sn === 0 && hex(r) === String(root).toLowerCase();
}

/** RFC 9162 2.1.4.2: verify a consistency proof between (m, rootM) and (n, rootN). */
export function verifyConsistency({ m, n, rootM, rootN, proof }) {
  const p = [...(proof ?? [])];
  if (!(m > 0 && m <= n)) return false;
  if (m === n) return p.length === 0 && String(rootM).toLowerCase() === String(rootN).toLowerCase();
  if ((m & (m - 1)) === 0) p.unshift(rootM);
  if (p.length === 0) return false;
  let fn = m - 1; let sn = n - 1;
  while ((fn & 1) === 1) { fn = Math.floor(fn / 2); sn = Math.floor(sn / 2); }
  let fr = buf(p[0]); let sr = buf(p[0]);
  for (const c of p.slice(1)) {
    if (sn === 0) return false;
    if ((fn & 1) === 1 || fn === sn) {
      fr = nodeHash(c, fr); sr = nodeHash(c, sr);
      if ((fn & 1) === 0) { while (!((fn & 1) === 1 || fn === 0)) { fn = Math.floor(fn / 2); sn = Math.floor(sn / 2); } }
    } else sr = nodeHash(sr, c);
    fn = Math.floor(fn / 2); sn = Math.floor(sn / 2);
  }
  return sn === 0 && hex(fr) === String(rootM).toLowerCase() && hex(sr) === String(rootN).toLowerCase();
}

// ---- PVOHR1 root statement and anchor bytes ----
export const ROOT_FORMAT = 'PVOHR1';
export const ZERO64 = '0'.repeat(64);

/** The exact UTF-8 text both PQ signatures cover. */
export function rootStatement({ network = 'testnet', n, tree_size, merkle_root, prev_root_sha256, checkpoint, issued_at }) {
  return [ROOT_FORMAT, network, Number(n), Number(tree_size), String(merkle_root).toLowerCase(), String(prev_root_sha256 ?? ZERO64).toLowerCase(),
    String(checkpoint?.height ?? ''), String(checkpoint?.block_hash ?? '').toLowerCase(), String(issued_at)].join('|');
}

/** registerData bytes: "PVOHR1" (6) | u32 n | u64 tree_size | merkle_root (32) | sha256(statement) (32) = 82 bytes. */
export function rootAnchorHex({ n, tree_size, merkle_root, statement_sha256 }) {
  const a = Buffer.alloc(4); a.writeUInt32BE(Number(n));
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(tree_size));
  return Buffer.concat([Buffer.from(ROOT_FORMAT), a, b, buf(merkle_root), buf(statement_sha256)]).toString('hex');
}
export function parseRootAnchor(h) {
  const b = Buffer.from(String(h ?? ''), 'hex');
  if (b.length !== 82 || b.subarray(0, 6).toString() !== ROOT_FORMAT) return null;
  return { n: b.readUInt32BE(6), tree_size: Number(b.readBigUInt64BE(10)), merkle_root: b.subarray(18, 50).toString('hex'), statement_sha256: b.subarray(50, 82).toString('hex') };
}
