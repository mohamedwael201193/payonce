//! PQREL1 hash-based signatures: WOTS+ (w = 16, n = 32, SHA-256, tweakable hash in the
//! style of SPHINCS+-SHA2 "simple") under a Merkle tree of one-time keys (XMSS-style).
//!
//! Everything here is a pure function of a SHA-256 implementation, so the same code
//! runs inside the contract (Concordium's `hash_sha2_256` host function), in the Rust
//! tests (the `sha2` crate) and is mirrored byte for byte by the JavaScript signer in
//! `packages/payonce-pq-verify/src/pqrel.mjs`. Spec: `docs/proof/PQREL1_SPEC.md`.
//!
//! Layout of the 16-byte address (ADRS) that tweaks every hash call:
//!   [kind u8][0 u8; 3][a u32 BE][b u32 BE][c u32 BE]
//!   kind 0 chain step : a = leaf, b = chain index i (0..67), c = step j (0..15)
//!   kind 1 leaf       : a = leaf, b = 0, c = 0         (compresses the 67 chain ends)
//!   kind 2 tree node  : a = level (1..=h), b = node index at that level, c = 0
//!   kind 3 secret     : signer-only PRF for chain starts (never computed on chain)
//!
//! F(seed, adrs, x)     = SHA256(seed || adrs || x)                 (80-byte input)
//! L(seed, leaf, pk)    = SHA256(seed || adrs(1,leaf,0,0) || pk_0 || .. || pk_66)
//! H(seed, l, k, L, R)  = SHA256(seed || adrs(2,l,k,0) || L || R)
//! digits(d)            = 64 base-16 digits of d (high nibble first) || 3 checksum digits
//!                        of csum = sum(15 - d_i) (12 bits, most significant first)

use concordium_std::Vec;

pub const N: usize = 32;
pub const W: u8 = 16;
pub const LEN1: usize = 64;
pub const LEN2: usize = 3;
pub const LEN: usize = LEN1 + LEN2; // 67
pub const MAX_HEIGHT: u8 = 20;

pub type H32 = [u8; N];

/// Anything that computes SHA-256.
pub trait Sha256 {
    fn sha256(&self, data: &[u8]) -> H32;
}

#[inline]
pub fn adrs(kind: u8, a: u32, b: u32, c: u32) -> [u8; 16] {
    let mut out = [0u8; 16];
    out[0] = kind;
    out[4..8].copy_from_slice(&a.to_be_bytes());
    out[8..12].copy_from_slice(&b.to_be_bytes());
    out[12..16].copy_from_slice(&c.to_be_bytes());
    out
}

#[inline]
pub fn f<S: Sha256 + ?Sized>(s: &S, seed: &H32, ad: &[u8; 16], x: &H32) -> H32 {
    let mut buf = [0u8; 80];
    buf[..32].copy_from_slice(seed);
    buf[32..48].copy_from_slice(ad);
    buf[48..].copy_from_slice(x);
    s.sha256(&buf)
}

/// The 67 base-16 digits signed by WOTS+ (message digits then checksum digits).
pub fn digits(d: &H32) -> [u8; LEN] {
    let mut out = [0u8; LEN];
    let mut csum: u32 = 0;
    for (k, byte) in d.iter().enumerate() {
        out[2 * k] = byte >> 4;
        out[2 * k + 1] = byte & 0x0f;
    }
    for v in out.iter().take(LEN1) {
        csum += (W - 1 - v) as u32;
    }
    out[LEN1] = ((csum >> 8) & 0x0f) as u8;
    out[LEN1 + 1] = ((csum >> 4) & 0x0f) as u8;
    out[LEN1 + 2] = (csum & 0x0f) as u8;
    out
}

/// Apply `steps` chain steps to `x`, starting at step `start`.
pub fn chain<S: Sha256 + ?Sized>(s: &S, seed: &H32, leaf: u32, i: u32, mut x: H32, start: u8, steps: u8) -> H32 {
    let mut j = start as u32;
    let end = start as u32 + steps as u32;
    while j < end {
        x = f(s, seed, &adrs(0, leaf, i, j), &x);
        j += 1;
    }
    x
}

/// Compress the 67 WOTS+ public-key elements into the Merkle leaf.
pub fn leaf_hash<S: Sha256 + ?Sized>(s: &S, seed: &H32, leaf: u32, pk: &[H32]) -> H32 {
    let mut buf: Vec<u8> = Vec::with_capacity(48 + N * pk.len());
    buf.extend_from_slice(seed);
    buf.extend_from_slice(&adrs(1, leaf, 0, 0));
    for e in pk {
        buf.extend_from_slice(e);
    }
    s.sha256(&buf)
}

pub fn node_hash<S: Sha256 + ?Sized>(s: &S, seed: &H32, level: u32, index: u32, l: &H32, r: &H32) -> H32 {
    let mut buf = [0u8; 112];
    buf[..32].copy_from_slice(seed);
    buf[32..48].copy_from_slice(&adrs(2, level, index, 0));
    buf[48..80].copy_from_slice(l);
    buf[80..].copy_from_slice(r);
    s.sha256(&buf)
}

/// Recompute the WOTS+ public key from a signature (the verifier side).
pub fn pk_from_sig<S: Sha256 + ?Sized>(s: &S, seed: &H32, leaf: u32, d: &H32, sig: &[H32]) -> Option<Vec<H32>> {
    if sig.len() != LEN {
        return None;
    }
    let m = digits(d);
    let mut pk = Vec::with_capacity(LEN);
    for i in 0..LEN {
        pk.push(chain(s, seed, leaf, i as u32, sig[i], m[i], W - 1 - m[i]));
    }
    Some(pk)
}

/// Fold a leaf up its authentication path.
pub fn root_from_path<S: Sha256 + ?Sized>(s: &S, seed: &H32, leaf: u32, leaf_h: H32, path: &[H32]) -> H32 {
    let mut node = leaf_h;
    let mut idx = leaf;
    for (lvl, sib) in path.iter().enumerate() {
        let parent = idx >> 1;
        node = if idx & 1 == 0 {
            node_hash(s, seed, lvl as u32 + 1, parent, &node, sib)
        } else {
            node_hash(s, seed, lvl as u32 + 1, parent, sib, &node)
        };
        idx = parent;
    }
    node
}

/// Full verification: signature + path against the registered root.
pub fn verify<S: Sha256 + ?Sized>(
    s: &S,
    seed: &H32,
    root: &H32,
    height: u8,
    leaf: u32,
    d: &H32,
    sig: &[H32],
    path: &[H32],
) -> bool {
    if height == 0 || height > MAX_HEIGHT || path.len() != height as usize {
        return false;
    }
    if (leaf as u64) >= (1u64 << height) {
        return false;
    }
    let pk = match pk_from_sig(s, seed, leaf, d, sig) {
        Some(pk) => pk,
        None => return false,
    };
    let lh = leaf_hash(s, seed, leaf, &pk);
    &root_from_path(s, seed, leaf, lh, path) == root
}

// ---------------------------------------------------------------------------
// Signer side (off chain). Pure functions; dropped from the wasm by LTO.
// ---------------------------------------------------------------------------

/// Chain start i of leaf `leaf`: SHA256(sk_seed || adrs(3, leaf, i, 0)).
pub fn sk_elem<S: Sha256 + ?Sized>(s: &S, sk_seed: &H32, leaf: u32, i: u32) -> H32 {
    let mut buf = [0u8; 48];
    buf[..32].copy_from_slice(sk_seed);
    buf[32..].copy_from_slice(&adrs(3, leaf, i, 0));
    s.sha256(&buf)
}

pub fn wots_pk<S: Sha256 + ?Sized>(s: &S, sk_seed: &H32, seed: &H32, leaf: u32) -> Vec<H32> {
    (0..LEN as u32).map(|i| chain(s, seed, leaf, i, sk_elem(s, sk_seed, leaf, i), 0, W - 1)).collect()
}

pub fn wots_sign<S: Sha256 + ?Sized>(s: &S, sk_seed: &H32, seed: &H32, leaf: u32, d: &H32) -> Vec<H32> {
    let m = digits(d);
    (0..LEN).map(|i| chain(s, seed, leaf, i as u32, sk_elem(s, sk_seed, leaf, i as u32), 0, m[i])).collect()
}

/// All tree levels: levels[0] = leaves, levels[h] = [root].
pub fn tree<S: Sha256 + ?Sized>(s: &S, sk_seed: &H32, seed: &H32, height: u8) -> Vec<Vec<H32>> {
    let n = 1u32 << height;
    let leaves: Vec<H32> = (0..n).map(|l| leaf_hash(s, seed, l, &wots_pk(s, sk_seed, seed, l))).collect();
    let mut levels = Vec::new();
    levels.push(leaves);
    for lvl in 1..=height as u32 {
        let prev = &levels[lvl as usize - 1];
        let next: Vec<H32> = (0..prev.len() / 2).map(|k| node_hash(s, seed, lvl, k as u32, &prev[2 * k], &prev[2 * k + 1])).collect();
        levels.push(next);
    }
    levels
}

pub fn auth_path(levels: &[Vec<H32>], leaf: u32) -> Vec<H32> {
    let mut idx = leaf as usize;
    let mut out = Vec::new();
    for lvl in levels.iter().take(levels.len() - 1) {
        out.push(lvl[idx ^ 1]);
        idx >>= 1;
    }
    out
}
