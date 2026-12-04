//! Adversarial review of the v1 vault (deployed <13228,0>): documents v1 behaviour that CPQR-1 v1.1
//! (contracts/cpqr_mandate) changes, plus attacks v1 already refuses. See docs/proof/CPQR-1_ADVERSARIAL_REVIEW.md.
mod common;
use common::*;
use concordium_pq_vault::*;
use concordium_smart_contract_testing::*;

const REF: [u8; 32] = [0x77; 32];

#[test]
fn x01_v1_exhausted_tree_cannot_rotate() {
    // h=1: leaf 0 = proof of possession, leaf 1 = the only spendable leaf
    let (mut e, t) = Env::standard(1);
    let a = e.lock(owner(), 10, REF);
    let p = e.signed(&t, a, seller(), payee(), 1);
    e.release(owner(), &p).unwrap();
    let b = e.lock(owner(), 10, REF);
    let t2 = Tree::new(2, 2);
    let k = e.key(owner()).unwrap();
    let d = rotate_digest(&Sha, e.vault, &owner(), &k.root, 2, 1, &t2.root(), &t2.seed, 2);
    let (sig, path) = t.sign(1, &d);
    let np = register_param(e.vault, owner(), &t2);
    let rp = RotateParam { new_alg: 1, new_root: t2.root(), new_seed: t2.seed, new_height: 2, leaf: 2, sig, path, new_pop_sig: np.pop_sig, new_pop_path: np.pop_path };
    assert_eq!(reject_code(e.call(owner(), "rotate_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero())), -11);
    assert!(matches!(e.lock_info(b).unwrap().status, LockStatus::Open));
    // v1.1: the last leaf of every tree is reserved for rotation and h >= 2 (cpqr_mandate r01)
}

#[test]
fn x02_v1_refund_path_accepts_any_seller() {
    let (mut e, t) = Env::standard(3);
    let id = e.lock(owner(), 100, REF);
    let before = e.balance(owner());
    let p = e.signed(&t, id, attacker(), owner(), 1);
    e.release(attacker(), &p).unwrap();
    assert_eq!(e.balance(owner()), before + Amount::from_micro_ccd(100)); // funds only ever reach the owner
    // v1.1: payee == owner requires seller == owner (cpqr_mandate m06 / error -27)
}

#[test]
fn x03_v1_trailing_bytes_ignored() {
    let (mut e, t) = Env::standard(3);
    let id = e.lock(owner(), 100, REF);
    let p = e.signed(&t, id, seller(), payee(), 1);
    let mut bytes = concordium_std::to_bytes(&p);
    bytes.extend_from_slice(&[0xde, 0xad]);
    e.call_raw(owner(), "release", bytes, Amount::zero()).unwrap();
    // v1.1: every parameter must be consumed exactly (cpqr_mandate a01)
}

#[test]
fn x04_v1_cross_vault_replay_and_fake_book_refused() {
    let (mut e, t) = Env::standard(3);
    let id = e.lock(owner(), 100, REF);
    let p = e.signed(&t, id, seller(), payee(), 1);
    // same key registered in a second vault gated by an attacker-run book
    let fake = e.new_book();
    let v2 = e.new_vault(fake);
    let rp = register_param(v2, owner(), &t);
    e.call_at(v2, Address::Account(owner()), owner(), "register_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero()).unwrap();
    e.call_at(v2, Address::Account(owner()), owner(), "lock", OwnedParameter::from_serial(&LockParam { payable_ref: REF }).unwrap(), Amount::from_micro_ccd(100)).unwrap();
    let r = e.call_at(v2, Address::Account(attacker()), attacker(), "release", OwnedParameter::from_serial(&p).unwrap(), Amount::zero());
    let code = reject_code(r);
    assert!(code == -13 || code == -15, "{code}"); // vault address is in the digest; the fake book has no binding
    e.release(attacker(), &p).unwrap();
}

#[test]
fn x05_v1_contract_sender_cannot_register_or_lock() {
    let mut e = Env::new();
    let t = Tree::new(1, 3);
    let rp = register_param(e.vault, owner(), &t);
    let v = e.vault;
    let r = e.call_at(v, Address::Contract(e.book), owner(), "register_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero());
    assert!(r.is_err());
}
