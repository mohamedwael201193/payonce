// CPQR-1 algorithm 1 in the browser: WOTS+ (w=16, n=32, SHA-256) under a Merkle tree.
// A line-for-line port of packages/payonce-pq-verify/src/cpqr.mjs (spec: docs/CPQR-1.md §3),
// used by the docs figures with the CPQR-1 §8 TEST KEY, which is public on purpose.
import { sha256, unhex } from './sha256'

export const LEN1 = 64
export const LEN = 67

export function adrs(kind: number, a: number, b: number, c: number): Uint8Array {
  const o = new Uint8Array(16)
  const v = new DataView(o.buffer)
  o[0] = kind
  v.setUint32(4, a >>> 0)
  v.setUint32(8, b >>> 0)
  v.setUint32(12, c >>> 0)
  return o
}
export const F = (seed: Uint8Array, ad: Uint8Array, x: Uint8Array) => sha256(seed, ad, x)

/** 64 message nibbles (high first) then 3 checksum nibbles of Σ(15 − d_i). */
export function digits(d: Uint8Array): number[] {
  const out = new Array<number>(LEN)
  for (let k = 0; k < 32; k++) { out[2 * k] = d[k] >> 4; out[2 * k + 1] = d[k] & 15 }
  let csum = 0
  for (let i = 0; i < LEN1; i++) csum += 15 - out[i]
  out[64] = (csum >> 8) & 15
  out[65] = (csum >> 4) & 15
  out[66] = csum & 15
  return out
}
export function chain(seed: Uint8Array, leaf: number, i: number, x: Uint8Array, start: number, steps: number): Uint8Array {
  for (let j = start; j < start + steps; j++) x = F(seed, adrs(0, leaf, i, j), x)
  return x
}
export const skElem = (skSeed: Uint8Array, leaf: number, i: number) => sha256(skSeed, adrs(3, leaf, i, 0))
export const wotsPk = (skSeed: Uint8Array, seed: Uint8Array, leaf: number) =>
  Array.from({ length: LEN }, (_, i) => chain(seed, leaf, i, skElem(skSeed, leaf, i), 0, 15))
export const leafHash = (seed: Uint8Array, leaf: number, pk: Uint8Array[]) => sha256(seed, adrs(1, leaf, 0, 0), ...pk)
export const nodeHash = (seed: Uint8Array, level: number, index: number, l: Uint8Array, r: Uint8Array) =>
  sha256(seed, adrs(2, level, index, 0), l, r)

export function wotsSign(skSeed: Uint8Array, seed: Uint8Array, leaf: number, d: Uint8Array): Uint8Array[] {
  return digits(d).map((mi, i) => chain(seed, leaf, i, skElem(skSeed, leaf, i), 0, mi))
}
/** What the verifier recomputes: each signature element hashed forward 15 − m_i steps. */
export function pkFromSig(seed: Uint8Array, leaf: number, d: Uint8Array, sig: Uint8Array[]): Uint8Array[] {
  const m = digits(d)
  return sig.map((s, i) => chain(seed, leaf, i, s, m[i], 15 - m[i]))
}
export function buildTree(skSeed: Uint8Array, seed: Uint8Array, height: number) {
  const pks = Array.from({ length: 2 ** height }, (_, l) => wotsPk(skSeed, seed, l))
  const levels: Uint8Array[][] = [pks.map((pk, l) => leafHash(seed, l, pk))]
  for (let lvl = 1; lvl <= height; lvl++) {
    const prev = levels[lvl - 1]
    levels.push(Array.from({ length: prev.length / 2 }, (_, k) => nodeHash(seed, lvl, k, prev[2 * k], prev[2 * k + 1])))
  }
  return { pks, levels }
}
export function authPath(levels: Uint8Array[][], leaf: number): Uint8Array[] {
  const out: Uint8Array[] = []
  let idx = leaf
  for (let l = 0; l < levels.length - 1; l++) { out.push(levels[l][idx ^ 1]); idx >>>= 1 }
  return out
}
/** Fold a leaf hash up its auth path; returns every node on the way (level 0 … root). */
export function foldPath(seed: Uint8Array, leaf: number, lh: Uint8Array, path: Uint8Array[]): Uint8Array[] {
  const nodes = [lh]
  let node = lh, idx = leaf
  path.forEach((sib, lvl) => {
    const p = idx >>> 1
    node = (idx & 1) === 0 ? nodeHash(seed, lvl + 1, p, node, sib) : nodeHash(seed, lvl + 1, p, sib, node)
    nodes.push(node)
    idx = p
  })
  return nodes
}
const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i])
export { eq as bytesEqual }

/** CPQR-1 §8 test key: public on purpose (sk_seed 11…11, seed 22…22, height 3). */
export const TEST_KEY = {
  skSeed: unhex('11'.repeat(32)),
  seed: unhex('22'.repeat(32)),
  height: 3,
  root: '7c49c7433243d57ac559ee8cb66349814554b5f6f606a650ad8acccf5fd2b3d2',
}
let cache: ReturnType<typeof buildTree> | null = null
export function testTree() {
  if (!cache) cache = buildTree(TEST_KEY.skSeed, TEST_KEY.seed, TEST_KEY.height)
  return cache
}
