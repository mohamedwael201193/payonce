//! PQREL1 vault: behaviour tests against the real v3 payee book.
//! Codes: see `Error` (-1 ParseParams .. -23 NoInitAmount).
mod common;
use common::*;
use concordium_smart_contract_testing::*;
use payonce_pq_vault::*;

const LEAF_USED: i32 = -9;
const LEAF_OUT_OF_ORDER: i32 = -10;
const KEYS_EXHAUSTED: i32 = -11;
const BAD_SHAPE: i32 = -12;
const BAD_SIG: i32 = -13;
const NOT_IN_BOOK: i32 = -15;
const NOT_BOUND: i32 = -16;
const NOT_MATURE: i32 = -17;
const NO_ACK: i32 = -18;
const NOT_MATCH: i32 = -19;
const ACK_STALE: i32 = -20;
const LOCK_NOT_OPEN: i32 = -8;
const NO_PQ_KEY: i32 = -5;

const REF: [u8; 32] = [0x77; 32];

#[test]
fn t01_happy_path_release_moves_ccd_to_vop_matched_payee() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 10_000, REF);
    assert_eq!(e.vault_balance(), Amount::from_micro_ccd(10_000));
    let before = e.balance(payee());
    let p = e.signed(&t, id, seller(), payee(), 0);
    // A relayer (any account) may submit: the PQ signature is the authority.
    let r = e.release(attacker(), &p).unwrap();
    assert_eq!(e.balance(payee()), before + Amount::from_micro_ccd(10_000));
    assert_eq!(e.vault_balance(), Amount::zero());
    assert_eq!(e.key(owner()).unwrap().next_leaf, 1);
    assert!(matches!(e.lock_info(id).unwrap().status, LockStatus::Released { leaf: 0, .. }));
    assert_eq!(e.vault_view().stats.releases, 1);
    let evs: Vec<_> = r.events().collect();
    assert!(!evs.is_empty());
}

#[test]
fn t02_contract_digest_view_equals_offchain_digest() {
    let (mut e, _t) = Env::standard(4);
    let id = e.lock(owner(), 5, REF);
    let on: [u8; 32] = e.view("release_digest", OwnedParameter::from_serial(&DigestQuery { lock_id: id, seller: seller(), payee: payee(), leaf: 0 }).unwrap());
    assert_eq!(on, e.digest(id, seller(), payee(), 0));
}

#[test]
fn t03_replay_same_release_refused() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    let p = e.signed(&t, id, seller(), payee(), 0);
    e.release(owner(), &p).unwrap();
    assert_eq!(reject_code(e.release(owner(), &p)), LOCK_NOT_OPEN);
}

#[test]
fn t04_replay_leaf_on_new_lock_refused() {
    let (mut e, t) = Env::standard(4);
    let a = e.lock(owner(), 100, REF);
    let p = e.signed(&t, a, seller(), payee(), 0);
    e.release(owner(), &p).unwrap();
    let b = e.lock(owner(), 100, REF);
    // A correct signature for lock b, but on the already-spent leaf 0.
    let p2 = e.signed(&t, b, seller(), payee(), 0);
    assert_eq!(reject_code(e.release(owner(), &p2)), LEAF_USED);
    // Leaf 1 works.
    let p3 = e.signed(&t, b, seller(), payee(), 1);
    e.release(owner(), &p3).unwrap();
}

#[test]
fn t05_forged_signature_refused_every_position() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    let good = e.signed(&t, id, seller(), payee(), 0);
    for i in [0usize, 1, 33, 63, 64, 65, 66] {
        let mut p = good.clone();
        p.sig[i][7] ^= 0x01;
        assert_eq!(reject_code(e.release(owner(), &p)), BAD_SIG, "sig[{i}]");
    }
    for i in 0..4 {
        let mut p = good.clone();
        p.path[i][0] ^= 0x80;
        assert_eq!(reject_code(e.release(owner(), &p)), BAD_SIG, "path[{i}]");
    }
    // Still releasable with the untouched signature: refusals spent nothing.
    e.release(owner(), &good).unwrap();
}

#[test]
fn t06_wrong_leaf_refused() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    let p = e.signed(&t, id, seller(), payee(), 3);
    assert_eq!(reject_code(e.release(owner(), &p)), LEAF_OUT_OF_ORDER);
    // A leaf-0 signature presented as leaf 1 (shape ok) does not verify.
    let mut q = e.signed(&t, id, seller(), payee(), 0);
    q.leaf = 0;
    q.sig = t.sign(1, &e.digest(id, seller(), payee(), 0)).0;
    assert_eq!(reject_code(e.release(owner(), &q)), BAD_SIG);
}

#[test]
fn t07_payee_swap_refused() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    // Signed for payee(), submitted for payee_b() (also bound + Match-acked): the digest differs.
    let mut p = e.signed(&t, id, seller(), payee(), 0);
    p.seller = seller_b();
    p.payee = payee_b();
    assert_eq!(reject_code(e.release(owner(), &p)), BAD_SIG);
}

#[test]
fn t08_signature_bound_to_lock_and_amount() {
    let (mut e, t) = Env::standard(4);
    let small = e.lock(owner(), 1, REF);
    let big = e.lock(owner(), 1_000_000, REF);
    let mut p = e.signed(&t, small, seller(), payee(), 0);
    p.lock_id = big;
    assert_eq!(reject_code(e.release(owner(), &p)), BAD_SIG);
}

#[test]
fn t09_vop_gate_payee_not_in_book() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    let p = e.signed(&t, id, seller(), unbound(), 0);
    assert_eq!(reject_code(e.release(owner(), &p)), NOT_IN_BOOK);
}

#[test]
fn t10_vop_gate_requires_match_not_close_match() {
    let mut e = Env::new();
    let t = Tree::new(1, 4);
    e.register(owner(), &t).unwrap();
    e.bind(seller(), AGENT_SELLER, payee());
    e.mature();
    e.ack(owner(), seller(), payee(), 1).unwrap(); // Close match
    let id = e.lock(owner(), 100, REF);
    let p = e.signed(&t, id, seller(), payee(), 0);
    assert_eq!(reject_code(e.release(owner(), &p)), NOT_MATCH);
    e.ack(owner(), seller(), payee(), 0).unwrap(); // Match
    e.release(owner(), &p).unwrap();
}

#[test]
fn t11_vop_gate_no_ack_and_immature() {
    let mut e = Env::new();
    let t = Tree::new(1, 4);
    e.register(owner(), &t).unwrap();
    e.bind(seller(), AGENT_SELLER, payee());
    let id = e.lock(owner(), 100, REF);
    let p = e.signed(&t, id, seller(), payee(), 0);
    assert_eq!(reject_code(e.release(owner(), &p)), NOT_MATURE);
    e.mature();
    assert_eq!(reject_code(e.release(owner(), &p)), NO_ACK);
    // Another buyer's Match does not count for this owner.
    e.ack(owner2(), seller(), payee(), 0).unwrap();
    assert_eq!(reject_code(e.release(owner(), &p)), NO_ACK);
}

#[test]
fn t12_vop_gate_revoked_and_reproposed_payee() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    let p = e.signed(&t, id, seller(), payee(), 0);
    // Seller re-proposes the payee (new version): the old Match no longer applies.
    e.book_call(seller(), "propose_payee", OwnedParameter::from_serial(&V3Propose { payee: payee(), agent_token: AGENT_SELLER, identity: identity() }).unwrap()).unwrap();
    assert_eq!(reject_code(e.release(owner(), &p)), NOT_BOUND);
    let v = e.payee_version(seller(), payee());
    e.book_call(payee(), "accept_payee", OwnedParameter::from_serial(&V3Accept { seller: seller(), version: v, proof_anchor: ANCHOR }).unwrap()).unwrap();
    e.mature();
    assert_eq!(reject_code(e.release(owner(), &p)), ACK_STALE);
    // Revoked.
    e.book_call(seller(), "revoke_payee", OwnedParameter::from_serial(&V3Ref { seller: seller(), payee: payee() }).unwrap()).unwrap();
    assert_eq!(reject_code(e.release(owner(), &p)), NOT_BOUND);
    assert_eq!(e.vault_balance(), Amount::from_micro_ccd(100));
}

#[test]
fn t13_vop_failure_never_consumes_leaf_and_signature_checked_last() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    // Garbage signature + unbound payee: the gate answers first (no valid sig is ever wasted).
    let mut p = e.signed(&t, id, seller(), unbound(), 0);
    p.sig[0] = [0; 32];
    assert_eq!(reject_code(e.release(owner(), &p)), NOT_IN_BOOK);
    assert_eq!(e.key(owner()).unwrap().next_leaf, 0);
}

#[test]
fn t14_owner_account_alone_cannot_move_locked_ccd() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 1_000, REF);
    // Simulates a broken Ed25519 key: the attacker IS the owner's account.
    let mut p = e.signed(&t, id, seller(), payee(), 0);
    p.payee = owner();
    assert!(e.release(owner(), &p).is_err());
    // No re-registration of a new root by the account key.
    let t2 = Tree::new(9, 4);
    assert_eq!(reject_code(e.register(owner(), &t2)), -3);
    // Rotation needs a PQ signature from the current tree.
    let rp = RotateParam { new_root: t2.root(), new_seed: t2.seed, new_height: 4, leaf: 0, sig: vec![[1; 32]; LEN], path: vec![[2; 32]; 4] };
    assert_eq!(reject_code(e.call(owner(), "rotate_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero())), BAD_SIG);
    assert_eq!(e.vault_balance(), Amount::from_micro_ccd(1_000));
}

#[test]
fn t15_rotation_with_pq_signature() {
    let (mut e, t) = Env::standard(4);
    let t2 = Tree::new(2, 3);
    let k = e.key(owner()).unwrap();
    let d = rotate_digest(&Sha, e.vault, &owner(), &k.root, 0, &t2.root(), &t2.seed, 3);
    let (sig, path) = t.sign(0, &d);
    let rp = RotateParam { new_root: t2.root(), new_seed: t2.seed, new_height: 3, leaf: 0, sig, path };
    // Only the owner's account can rotate its own key.
    assert_eq!(reject_code(e.call(attacker(), "rotate_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero())), NO_PQ_KEY);
    e.call(owner(), "rotate_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero()).unwrap();
    let k2 = e.key(owner()).unwrap();
    assert_eq!((k2.root, k2.height, k2.next_leaf, k2.rotations), (t2.root(), 3, 0, 1));
    let id = e.lock(owner(), 50, REF);
    // Old tree no longer authorizes.
    let old = e.signed(&t, id, seller(), payee(), 0);
    assert!(e.release(owner(), &old).is_err());
    let new = e.signed(&t2, id, seller(), payee(), 0);
    e.release(owner(), &new).unwrap();
}

#[test]
fn t16_keys_exhausted() {
    let (mut e, t) = Env::standard(1);
    for leaf in 0..2 {
        let id = e.lock(owner(), 10, REF);
        let p = e.signed(&t, id, seller(), payee(), leaf);
        e.release(owner(), &p).unwrap();
    }
    let id = e.lock(owner(), 10, REF);
    let mut p = e.signed(&t, id, seller(), payee(), 1);
    p.leaf = 2;
    assert_eq!(reject_code(e.release(owner(), &p)), KEYS_EXHAUSTED);
}

#[test]
fn t17_attempt_release_records_refusals_on_chain() {
    let (mut e, t) = Env::standard(4);
    let id = e.lock(owner(), 500, REF);
    let good = e.signed(&t, id, seller(), payee(), 0);
    let mut forged = good.clone();
    forged.sig[5][0] ^= 1;
    assert_eq!(e.attempt(attacker(), &forged), AttemptOutcomeT::Refused { code: BAD_SIG });
    let mut swap = good.clone();
    swap.payee = payee_b();
    swap.seller = seller_b();
    assert_eq!(e.attempt(attacker(), &swap), AttemptOutcomeT::Refused { code: BAD_SIG });
    let mut short = good.clone();
    short.sig.pop();
    assert_eq!(e.attempt(attacker(), &short), AttemptOutcomeT::Refused { code: BAD_SHAPE });
    assert_eq!(e.vault_view().stats.refused_attempts, 3);
    assert_eq!(e.attempt(attacker(), &good), AttemptOutcomeT::Released);
    assert_eq!(e.attempt(attacker(), &good), AttemptOutcomeT::Refused { code: LOCK_NOT_OPEN });
    let v = e.vault_view();
    assert_eq!((v.stats.refused_attempts, v.stats.releases), (4, 1));
    // Garbage bytes are refused and counted too.
    let r = e.call(attacker(), "attempt_release", OwnedParameter::from_serial(&[1u8, 2, 3]).unwrap(), Amount::zero()).unwrap();
    assert_eq!(r.parse_return_value::<AttemptOutcomeT>().unwrap(), AttemptOutcomeT::Refused { code: -1 });
    assert_eq!(e.vault_view().stats.refused_attempts, 5);
}

#[test]
fn t18_admin_and_input_rules() {
    let mut e = Env::new();
    // lock needs a registered PQ key
    assert_eq!(reject_code(e.call(owner(), "lock", OwnedParameter::from_serial(&LockParam { payable_ref: REF }).unwrap(), Amount::from_micro_ccd(1))), NO_PQ_KEY);
    let t = Tree::new(1, 2);
    // bad key params
    assert_eq!(reject_code(e.call(owner(), "register_pq_key", OwnedParameter::from_serial(&RegisterParam { root: t.root(), seed: t.seed, height: 0 }).unwrap(), Amount::zero())), -4);
    assert_eq!(reject_code(e.call(owner(), "register_pq_key", OwnedParameter::from_serial(&RegisterParam { root: t.root(), seed: t.seed, height: 21 }).unwrap(), Amount::zero())), -4);
    assert_eq!(reject_code(e.call(owner(), "register_pq_key", OwnedParameter::from_serial(&RegisterParam { root: [0; 32], seed: t.seed, height: 2 }).unwrap(), Amount::zero())), -4);
    e.register(owner(), &t).unwrap();
    assert_eq!(reject_code(e.call(owner(), "lock", OwnedParameter::from_serial(&LockParam { payable_ref: REF }).unwrap(), Amount::zero())), -6);
    // non-payable entrypoints refuse CCD
    assert!(e.call(owner(), "register_pq_key", OwnedParameter::empty(), Amount::from_micro_ccd(1)).is_err());
    assert!(e.call(owner(), "release", OwnedParameter::empty(), Amount::from_micro_ccd(1)).is_err());
    // unknown lock
    let p = ReleaseParam { lock_id: 99, seller: seller(), payee: payee(), leaf: 0, sig: vec![], path: vec![] };
    assert_eq!(reject_code(e.release(owner(), &p)), -7);
}

#[test]
fn t19_energy_of_one_release_height_10() {
    let (mut e, t) = Env::standard(10);
    let mut total = 0u64;
    let mut max = 0u64;
    let mut min = u64::MAX;
    for leaf in 0..8u32 {
        let id = e.lock(owner(), 10, REF);
        let p = e.signed(&t, id, seller(), payee(), leaf);
        let bytes = concordium_std::to_bytes(&p).len();
        assert!(bytes < 65_535);
        let r = e.release(owner(), &p).unwrap();
        let nrg = r.energy_used.energy;
        total += nrg;
        max = max.max(nrg);
        min = min.min(nrg);
        if leaf == 0 {
            println!("PQREL1 release param bytes (h=10): {bytes}");
        }
    }
    println!("PQREL1 release energy h=10 over 8 releases: min {min} avg {} max {max} (execution NRG, excl. tx size/sig base)", total / 8);
    assert!(max < 200_000);
}

#[test]
fn t20_refund_to_owner_needs_pq_signature_only() {
    let mut e = Env::new();
    let t = Tree::new(1, 3);
    e.register(owner(), &t).unwrap();
    let id = e.lock(owner(), 4_000, REF);
    let before = e.balance(owner());
    let mut forged = e.signed(&t, id, owner(), owner(), 0);
    forged.sig[0][0] ^= 1;
    assert_eq!(reject_code(e.release(attacker(), &forged)), BAD_SIG);
    let p = e.signed(&t, id, owner(), owner(), 0);
    e.release(attacker(), &p).unwrap();
    assert_eq!(e.balance(owner()), before + Amount::from_micro_ccd(4_000));
    assert_eq!(e.vault_balance(), Amount::zero());
}
