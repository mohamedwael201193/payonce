//! CPQR-1 property tests (fixed seeds) and a seeded fuzz pass over random operation
//! sequences against the vault + the real v3 book. Seeds are fixed so CI is reproducible;
//! set CPQR_FUZZ_SEED / CPQR_FUZZ_ROUNDS to explore further.
mod common;
use common::*;
use concordium_smart_contract_testing::*;
use concordium_pq_vault::*;

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        // xorshift64*
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545F4914F6CDD1D)
    }
    fn below(&mut self, n: u64) -> u64 { self.next() % n }
    fn h32(&mut self) -> [u8; 32] {
        let mut o = [0u8; 32];
        for c in o.chunks_mut(8) { c.copy_from_slice(&self.next().to_le_bytes()); }
        o
    }
}

#[test]
fn p01_sign_verify_roundtrip_and_any_single_byte_change_fails() {
    let t = Tree::new(3, 6);
    let mut r = Rng(0xA11CE);
    for _ in 0..120 {
        let leaf = r.below(64) as u32;
        let d = r.h32();
        let (sig, path) = t.sign(leaf, &d);
        assert!(verify(&Sha, &t.seed, &t.root(), 6, leaf, &d, &sig, &path));
        let pick = r.below(6);
        let (mut s2, mut p2, mut d2, mut root, mut seed, mut l2) = (sig.clone(), path.clone(), d, t.root(), t.seed, leaf);
        let bit = 1u8 << r.below(8);
        match pick {
            0 => { let i = r.below(LEN as u64) as usize; s2[i][r.below(32) as usize] ^= bit; }
            1 => { let i = r.below(6) as usize; p2[i][r.below(32) as usize] ^= bit; }
            2 => { d2[r.below(32) as usize] ^= bit; }
            3 => { root[r.below(32) as usize] ^= bit; }
            4 => { seed[r.below(32) as usize] ^= bit; }
            _ => { l2 = (leaf + 1 + r.below(63) as u32) % 64; }
        }
        assert!(!verify(&Sha, &seed, &root, 6, l2, &d2, &s2, &p2), "mutation {pick} verified");
    }
}

#[test]
fn p02_random_signatures_never_verify() {
    let t = Tree::new(4, 4);
    let mut r = Rng(0xBADC0DE);
    for _ in 0..3000 {
        let sig: Vec<[u8; 32]> = (0..LEN).map(|_| r.h32()).collect();
        let path: Vec<[u8; 32]> = (0..4).map(|_| r.h32()).collect();
        assert!(!verify(&Sha, &t.seed, &t.root(), 4, r.below(16) as u32, &r.h32(), &sig, &path));
    }
}

#[test]
fn p03_checksum_prevents_digit_domination() {
    // WOTS+ security core: a forger who sees a signature on d can only hash chains FORWARD,
    // i.e. sign any d' whose every digit is >= d's. The checksum makes that impossible.
    let mut r = Rng(0xC0FFEE);
    for _ in 0..20_000 {
        let a = digits(&r.h32());
        let b = digits(&r.h32());
        if a == b { continue; }
        let a_ge = a.iter().zip(b.iter()).all(|(x, y)| x >= y);
        let b_ge = a.iter().zip(b.iter()).all(|(x, y)| y >= x);
        assert!(!a_ge && !b_ge);
    }
    // Adversarial: raise any one message digit -> some checksum digit must drop.
    for _ in 0..2000 {
        let d = r.h32();
        let a = digits(&d);
        let k = r.below(64) as usize;
        if a[k] == 15 { continue; }
        let mut d2 = d;
        if k % 2 == 0 { d2[k / 2] += 0x10; } else { d2[k / 2] += 1; }
        let b = digits(&d2);
        assert!(b[LEN1..].iter().zip(a[LEN1..].iter()).any(|(x, y)| x < y));
    }
    // Extremes stay within 3 base-16 digits.
    assert_eq!(digits(&[0u8; 32])[LEN1..], [3, 12, 0]);
    assert_eq!(digits(&[0xff; 32])[LEN1..], [0, 0, 0]);
}

#[test]
fn p04_digest_domain_separation() {
    // Release and rotate digests never collide for the same inputs; each field changes the digest.
    let mut r = Rng(42);
    let v = ContractAddress::new(7, 0);
    let (o, s, p) = (acc(2), acc(3), acc(4));
    let root = r.h32();
    let pr = r.h32();
    let base = release_digest(&Sha, v, &o, &root, 1, 2, &s, &p, Amount::from_micro_ccd(3), &pr);
    let variants = [
        release_digest(&Sha, ContractAddress::new(8, 0), &o, &root, 1, 2, &s, &p, Amount::from_micro_ccd(3), &pr),
        release_digest(&Sha, ContractAddress::new(7, 1), &o, &root, 1, 2, &s, &p, Amount::from_micro_ccd(3), &pr),
        release_digest(&Sha, v, &acc(5), &root, 1, 2, &s, &p, Amount::from_micro_ccd(3), &pr),
        release_digest(&Sha, v, &o, &r.h32(), 1, 2, &s, &p, Amount::from_micro_ccd(3), &pr),
        release_digest(&Sha, v, &o, &root, 2, 2, &s, &p, Amount::from_micro_ccd(3), &pr),
        release_digest(&Sha, v, &o, &root, 1, 3, &s, &p, Amount::from_micro_ccd(3), &pr),
        release_digest(&Sha, v, &o, &root, 1, 2, &p, &s, Amount::from_micro_ccd(3), &pr),
        release_digest(&Sha, v, &o, &root, 1, 2, &s, &acc(6), Amount::from_micro_ccd(3), &pr),
        release_digest(&Sha, v, &o, &root, 1, 2, &s, &p, Amount::from_micro_ccd(4), &pr),
        release_digest(&Sha, v, &o, &root, 1, 2, &s, &p, Amount::from_micro_ccd(3), &r.h32()),
        rotate_digest(&Sha, v, &o, &root, 1, 1, &pr, &pr, 3),
        pop_digest(&Sha, v, &o, 1, &root, &pr, 3),
    ];
    for x in variants { assert_ne!(x, base); }
}

#[derive(Clone, Copy, PartialEq)]
enum Mut { None, Sig, Path, Leaf, Payee, Lock }

#[test]
fn f01_fuzz_random_operation_sequences_keep_invariants() {
    let seed: u64 = std::env::var("CPQR_FUZZ_SEED").ok().and_then(|s| s.parse().ok()).unwrap_or(0x5EED_2026);
    let rounds: usize = std::env::var("CPQR_FUZZ_ROUNDS").ok().and_then(|s| s.parse().ok()).unwrap_or(3);
    let mut total_ops = 0;
    for round in 0..rounds {
        let mut r = Rng(seed ^ (round as u64 + 1).wrapping_mul(0x9E3779B97F4A7C15));
        let (mut e, t) = Env::standard(5);
        // owner2 gets a tree too, and acks only payee_b with Close match (never releasable to it).
        let t2 = Tree::new(8, 3);
        e.register(owner2(), &t2).unwrap();
        e.ack(owner2(), seller_b(), payee_b(), 1).unwrap();
        let mut open: Vec<(u64, AccountAddress, u64)> = vec![];
        let mut locked_total = 0u64;
        let mut paid = [0u64; 2];
        let mut leafs = [1u32; 2]; // leaf 0 is the proof of possession
        let start = [e.balance(payee()), e.balance(payee_b())];
        for _ in 0..60 {
            total_ops += 1;
            match r.below(3) {
                0 => {
                    let who = if r.below(2) == 0 { owner() } else { owner2() };
                    let amt = 1 + r.below(5000);
                    let id = e.lock(who, amt, r.h32());
                    open.push((id, who, amt));
                    locked_total += amt;
                }
                _ if !open.is_empty() => {
                    let k = r.below(open.len() as u64) as usize;
                    let (id, who, amt) = open[k];
                    let oi = if who == owner() { 0 } else { 1 };
                    let tree = if oi == 0 { &t } else { &t2 };
                    let to_b = r.below(2) == 1;
                    let (sl, py) = if to_b { (seller_b(), payee_b()) } else { (seller(), payee()) };
                    let leaf = leafs[oi];
                    let mut p = e.signed(tree, id, sl, py, leaf);
                    let m = [Mut::None, Mut::Sig, Mut::Path, Mut::Leaf, Mut::Payee, Mut::Lock][r.below(6) as usize];
                    match m {
                        Mut::None => {}
                        Mut::Sig => { let i = r.below(LEN as u64) as usize; p.sig[i][r.below(32) as usize] ^= 1 << r.below(8); }
                        Mut::Path => { let i = r.below(p.path.len() as u64) as usize; p.path[i][r.below(32) as usize] ^= 1 << r.below(8); }
                        Mut::Leaf => { p.leaf = leaf + 1 + r.below(3) as u32; }
                        Mut::Payee => { if to_b { p.seller = seller(); p.payee = payee(); } else { p.seller = seller_b(); p.payee = payee_b(); } }
                        Mut::Lock => { p.lock_id = id + 1000; }
                    }
                    let use_attempt = r.below(2) == 0;
                    let ok = if use_attempt {
                        e.attempt(attacker(), &p) == AttemptOutcomeT::Released
                    } else {
                        e.release(attacker(), &p).is_ok()
                    };
                    // owner2 only has a Close match for payee_b and nothing for payee: never releasable.
                    let gate_ok = oi == 0;
                    let expect = m == Mut::None && gate_ok && leaf < (1u32 << tree.height);
                    assert_eq!(ok, expect, "round {round}: mut {} oi {oi} to_b {to_b}", m as u8);
                    if ok {
                        open.remove(k);
                        locked_total -= amt;
                        paid[to_b as usize] += amt;
                        leafs[oi] += 1;
                    }
                }
                _ => {}
            }
            // Invariants after every op.
            assert_eq!(e.vault_balance(), Amount::from_micro_ccd(locked_total));
            assert_eq!(e.balance(payee()), start[0] + Amount::from_micro_ccd(paid[0]));
            assert_eq!(e.balance(payee_b()), start[1] + Amount::from_micro_ccd(paid[1]));
            assert_eq!(e.key(owner()).unwrap().next_leaf, leafs[0]);
            assert_eq!(e.key(owner2()).unwrap().next_leaf, leafs[1]);
        }
    }
    println!("fuzz: {rounds} rounds, {total_ops} ops, invariants held");
}
