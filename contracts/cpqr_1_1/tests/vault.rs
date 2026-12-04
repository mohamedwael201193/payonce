//! CPQR-1 v1.1 reference vault: the v1 red-team findings, fixed (C1, C2, C4) and pinned by tests.
mod common;
use common::*;
use concordium_smart_contract_testing::*;
use cpqr_v1_1::*;

const REF: [u8; 32] = [0x52; 32];
const BAD_SIG: i32 = -13;
const LEAF_USED: i32 = -9;
const EXHAUSTED: i32 = -11;
const NO_VOP_ACK: i32 = -18;
const NOT_IN_BOOK: i32 = -15;
const OWNER_SELLER: i32 = -27;
const LOCK_NOT_OPEN: i32 = -46;

#[test]
fn v01_release_to_vop_matched_payee_and_nothing_left_behind() {
    let (mut e, t, _) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    assert_eq!(e.vault_balance(), Amount::from_micro_ccd(100));
    let before = e.balance(payee());
    let p = e.release_param(&t, 1, id, seller(), payee());
    assert_eq!(e.outcome(attacker(), "release", &p), AttemptOutcome::Released); // anyone may relay a signed release
    assert_eq!(e.balance(payee()), before + Amount::from_micro_ccd(100));
    assert_eq!(e.vault_balance(), Amount::zero());
    assert!(matches!(e.lock_info(id).unwrap().status, LockStatus::Released { leaf: 1, .. }));
    assert_eq!(reject_code(e.send(attacker(), "release", &p)), LEAF_USED);
    assert_eq!(e.info().stats.releases, 1);
}

#[test]
fn c1_valid_signature_always_consumes_its_leaf() {
    // v1: the gate ran before the signature and a refusal did not consume the leaf, so a valid
    // signature could wait in a refused tx and be replayed by anyone once the gate turned green.
    let mut e = Env::new();
    let t = Tree::new(1, 4);
    e.register(owner(), &t, &Tree::new(2, 4)).unwrap();
    e.bind(seller(), AGENT_SELLER, payee());
    e.mature(); // bound and matured, but the owner has NOT acknowledged a Match yet
    let id = e.lock(owner(), 100, REF);
    let p = e.release_param(&t, 1, id, seller(), payee());
    assert_eq!(e.outcome(owner(), "release", &p), AttemptOutcome::Refused { code: NO_VOP_ACK, leaf_consumed: true });
    assert_eq!(e.key(owner()).unwrap().next_leaf, 2);
    assert_eq!(e.lock_info(id).unwrap().status, LockStatus::Open);
    assert_eq!(e.vault_balance(), Amount::from_micro_ccd(100));
    // the gate turns green later: the published signature is already spent
    e.ack(owner(), seller(), payee(), 0).unwrap();
    assert_eq!(reject_code(e.send(attacker(), "release", &p)), LEAF_USED);
    assert_eq!(e.outcome(attacker(), "attempt_release", &p), AttemptOutcome::Refused { code: LEAF_USED, leaf_consumed: false });
    // the owner signs a fresh release at the next leaf
    let p2 = e.release_param(&t, 2, id, seller(), payee());
    assert_eq!(e.outcome(owner(), "release", &p2), AttemptOutcome::Released);
    // a valid signature for an already released lock also spends its leaf
    let p3 = e.release_param(&t, 3, id, seller(), payee());
    assert_eq!(e.outcome(owner(), "release", &p3), AttemptOutcome::Refused { code: LOCK_NOT_OPEN, leaf_consumed: true });
    let s = e.info().stats;
    assert_eq!((s.releases, s.refused_releases, e.key(owner()).unwrap().next_leaf), (1, 3, 4));
}

#[test]
fn c1_forgeries_spend_nothing_and_are_recorded() {
    let (mut e, t, _) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    let mut p = e.release_param(&t, 1, id, seller(), payee());
    p.auth.sig[5][0] ^= 1;
    assert_eq!(reject_code(e.send(attacker(), "release", &p)), BAD_SIG);
    assert_eq!(e.outcome(attacker(), "attempt_release", &p), AttemptOutcome::Refused { code: BAD_SIG, leaf_consumed: false });
    // payee swapped to an account with no binding: the signature does not cover it
    let good = e.release_param(&t, 1, id, seller(), payee());
    let mut swap = good.clone();
    swap.payee = attacker();
    assert_eq!(e.outcome(attacker(), "attempt_release", &swap), AttemptOutcome::Refused { code: BAD_SIG, leaf_consumed: false });
    // refund path: payee = owner requires seller = owner (signed for seller = attacker: valid signature, gate refuses)
    let refund_bad = e.release_param(&t, 1, id, attacker(), owner());
    assert_eq!(e.outcome(attacker(), "release", &refund_bad), AttemptOutcome::Refused { code: OWNER_SELLER, leaf_consumed: true });
    assert_eq!(e.key(owner()).unwrap().next_leaf, 2);
    // garbage parameter through the challenge entrypoint is recorded too
    e.call(attacker(), "attempt_release", OwnedParameter::new_unchecked(vec![1, 2, 3]), Amount::zero()).unwrap();
    assert_eq!(e.info().stats.refused_releases, 4);
    // a release to an account not in the book: valid signature, refused by the VoP gate
    let nb = e.release_param(&t, 2, id, attacker(), attacker());
    assert_eq!(e.outcome(owner(), "release", &nb), AttemptOutcome::Refused { code: NOT_IN_BOOK, leaf_consumed: true });
    // the owner's legitimate refund
    let refund = e.release_param(&t, 3, id, owner(), owner());
    assert_eq!(e.outcome(owner(), "release", &refund), AttemptOutcome::Released);
    assert!(matches!(e.lock_info(id).unwrap().status, LockStatus::Released { payee, .. } if payee == owner()));
    assert_eq!(e.vault_balance(), Amount::zero());
}

#[test]
fn c2_last_leaf_is_reserved_so_open_locks_never_freeze() {
    let (mut e, t, next) = Env::standard(2); // leaves: 0 PoP, 1..2 spendable, 3 reserved for rotate
    let a = e.lock(owner(), 10, REF);
    let b = e.lock(owner(), 10, REF);
    let c = e.lock(owner(), 10, REF);
    assert_eq!(e.outcome(owner(), "release", &e.release_param(&t, 1, a, seller(), payee())), AttemptOutcome::Released);
    assert_eq!(e.outcome(owner(), "release", &e.release_param(&t, 2, b, seller(), payee())), AttemptOutcome::Released);
    // v1 let the last leaf release, after which rotation was impossible and lock c froze
    assert_eq!(reject_code(e.send(owner(), "release", &e.release_param(&t, 3, c, seller(), payee()))), EXHAUSTED);
    let after = Tree::new(3, 2);
    let k = e.key(owner()).unwrap();
    let d = rotate_digest(&Sha, &NET, e.vault, &owner(), &k.key.root, 3, &next.params(), &after.commit());
    let rp = RotateParam { new_key: next.params(), new_next_commit: after.commit(), auth: t.sign(3, &d), new_pop: next.pop(e.vault, owner(), after.commit()) };
    e.send(owner(), "rotate", &rp).unwrap();
    let p = e.release_param(&next, 1, c, seller(), payee());
    assert_eq!(e.outcome(owner(), "release", &p), AttemptOutcome::Released);
    assert_eq!(e.vault_balance(), Amount::zero());
}

#[test]
fn c4_digests_bind_the_network() {
    let (mut e, t, _) = Env::standard(4);
    let id = e.lock(owner(), 100, REF);
    // a signature made for another network (same instance address, same key, same lock) is refused
    let other: [u8; 32] = [0x11; 32];
    let wrong = e.release_param_at(&other, e.vault, &t, 1, id, seller(), payee(), 100, REF);
    assert_eq!(reject_code(e.send(owner(), "release", &wrong)), BAD_SIG);
    assert_ne!(
        release_digest(&Sha, &NET, e.vault, &owner(), &t.root(), 1, id, &seller(), &payee(), Amount::from_micro_ccd(100), &REF),
        release_digest(&Sha, &other, e.vault, &owner(), &t.root(), 1, id, &seller(), &payee(), Amount::from_micro_ccd(100), &REF)
    );
    // the mandate core and every key digest carry it too
    let terms = e.terms(10, 10, 60_000);
    assert_ne!(mandate_core(&Sha, &NET, e.vault, &owner(), &terms), mandate_core(&Sha, &other, e.vault, &owner(), &terms));
    // an instance initialised for another network rejects this network's key proof of possession
    let book = e.book;
    let v2 = e.new_instance_net(book, other);
    let (k9, k10) = (Tree::new(9, 3), Tree::new(10, 3));
    let pop_for = |net: &[u8; 32]| k9.sign(0, &pop_digest(&Sha, net, v2, &owner(), &k9.params(), &k10.commit()));
    let mut rp = RegisterParam { key: k9.params(), next_commit: k10.commit(), recovery_delay_ms: DELAY, pop: pop_for(&NET) };
    let r = e.call_at(v2, Address::Account(owner()), owner(), "register_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero());
    assert_eq!(reject_code(r), -26); // this network's proof of possession, other network's instance
    rp.pop = pop_for(&other);
    e.call_at(v2, Address::Account(owner()), owner(), "register_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero()).unwrap();
    // and a zero network id is refused at init
    let r = e.chain.contract_init(Signer::with_one_key(), admin(), energy(), InitContractPayload {
        mod_ref: e.vref,
        init_name: OwnedContractName::new_unchecked("init_cpqr_v1_1".into()),
        param: OwnedParameter::from_serial(&InitParam { network_id: [0; 32], book, cis8004: e.registry }).unwrap(),
        amount: Amount::zero(),
    });
    assert!(r.is_err());
    let _ = e.lock_info(id);
}
