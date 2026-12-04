#![no_std]
//! Feasibility bench for CPQR-1 (never deployed). Measures, with the same energy accounting
//! as the chain (concordium-smart-contract-testing), the cost of:
//!   sha_n      : n SHA-256 calls on 80-byte inputs (one WOTS+ chain step each)
//!   sha_big    : one SHA-256 call on `len` bytes
//!   wots       : full CPQR-1 WOTS+ (w=16) + Merkle verification
//!   lamport    : Lamport-SHA256 (256 revealed preimages + 256 opposite hashes) + Merkle
use concordium_std::*;
use concordium_pq_vault::{root_from_path, verify, Sha256 as Sha};

struct HostSha<'a, C: HasCryptoPrimitives>(&'a C);
impl<C: HasCryptoPrimitives> Sha for HostSha<'_, C> {
    fn sha256(&self, data: &[u8]) -> [u8; 32] {
        self.0.hash_sha2_256(data).0
    }
}

#[derive(Serial, Deserial, SchemaType)]
pub struct WotsParam {
    pub seed: [u8; 32],
    pub root: [u8; 32],
    pub height: u8,
    pub leaf: u32,
    pub digest: [u8; 32],
    pub sig: Vec<[u8; 32]>,
    pub path: Vec<[u8; 32]>,
}

#[derive(Serial, Deserial, SchemaType)]
pub struct LamportParam {
    pub seed: [u8; 32],
    pub root: [u8; 32],
    pub leaf: u32,
    pub digest: [u8; 32],
    /// 256 revealed preimages x_{i, bit_i}
    pub reveal: Vec<[u8; 32]>,
    /// 256 hashes H(x_{i, 1-bit_i}) of the unrevealed side
    pub other: Vec<[u8; 32]>,
    pub path: Vec<[u8; 32]>,
}

#[init(contract = "pq_bench")]
fn init(_ctx: &InitContext, _sb: &mut StateBuilder) -> InitResult<()> {
    Ok(())
}

#[receive(contract = "pq_bench", name = "sha_n", parameter = "u32", crypto_primitives)]
fn sha_n(ctx: &ReceiveContext, _h: &Host<()>, c: &impl HasCryptoPrimitives) -> ReceiveResult<()> {
    let n: u32 = ctx.parameter_cursor().get()?;
    let mut buf = [7u8; 80];
    for _ in 0..n {
        let d = c.hash_sha2_256(&buf).0;
        buf[48..].copy_from_slice(&d);
    }
    Ok(())
}

#[receive(contract = "pq_bench", name = "sha_big", parameter = "u32", crypto_primitives)]
fn sha_big(ctx: &ReceiveContext, _h: &Host<()>, c: &impl HasCryptoPrimitives) -> ReceiveResult<()> {
    let n: u32 = ctx.parameter_cursor().get()?;
    let v = vec![1u8; n as usize];
    let _ = c.hash_sha2_256(&v);
    Ok(())
}

#[receive(contract = "pq_bench", name = "wots", parameter = "WotsParam", crypto_primitives)]
fn wots(ctx: &ReceiveContext, _h: &Host<()>, c: &impl HasCryptoPrimitives) -> ReceiveResult<()> {
    let p: WotsParam = ctx.parameter_cursor().get()?;
    ensure!(verify(&HostSha(c), &p.seed, &p.root, p.height, p.leaf, &p.digest, &p.sig, &p.path));
    Ok(())
}

#[receive(contract = "pq_bench", name = "lamport", parameter = "LamportParam", crypto_primitives)]
fn lamport(ctx: &ReceiveContext, _h: &Host<()>, c: &impl HasCryptoPrimitives) -> ReceiveResult<()> {
    let p: LamportParam = ctx.parameter_cursor().get()?;
    ensure!(p.reveal.len() == 256 && p.other.len() == 256);
    let s = HostSha(c);
    // pk = (H(x_{i,0}), H(x_{i,1})) for i in 0..256, compressed with one hash.
    let mut pk: Vec<u8> = Vec::with_capacity(48 + 512 * 32);
    pk.extend_from_slice(&p.seed);
    pk.extend_from_slice(&[1u8; 16]);
    for i in 0..256 {
        let bit = (p.digest[i / 8] >> (7 - (i % 8))) & 1;
        let h = s.sha256(&p.reveal[i]);
        let (a, b) = if bit == 0 { (h, p.other[i]) } else { (p.other[i], h) };
        pk.extend_from_slice(&a);
        pk.extend_from_slice(&b);
    }
    let leaf = s.sha256(&pk);
    ensure!(root_from_path(&s, &p.seed, p.leaf, leaf, &p.path) == p.root);
    Ok(())
}
