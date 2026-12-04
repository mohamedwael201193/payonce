//! CPQR-1 v1.1 PQ Agent Mandate: behaviour + adversarial tests against the real v3 payee book and a
//! CIS-8004 registry mock with the real `agentOf` layout. Non-custodial invariant checked throughout.
mod common;
use common::*;
use concordium_smart_contract_testing::*;
use cpqr_v1_1::*;

const PARSE: i32 = -1;
const NOT_ACCOUNT: i32 = -2;
const ALREADY: i32 = -3;
const BAD_KEY: i32 = -4;
const NO_KEY: i32 = -5;
const ZERO: i32 = -6;
const AMOUNT_MISMATCH: i32 = -7;
const NOT_FOUND: i32 = -8;
const LEAF_USED: i32 = -9;
const OUT_OF_ORDER: i32 = -10;
const EXHAUSTED: i32 = -11;
const SHAPE: i32 = -12;
const BAD_SIG: i32 = -13;
const NOT_IN_BOOK: i32 = -15;
const NOT_BOUND: i32 = -16;
const NOT_MATCH: i32 = -19;
const ACK_STALE: i32 = -20;
const PREV_USED: i32 = -24;
const POP: i32 = -26;
const OWNER_SELLER: i32 = -27;
const COMMIT: i32 = -28;
const NOT_AGENT: i32 = -29;
const INACTIVE: i32 = -30;
const EXPIRED: i32 = -31;
const OVER_CAP: i32 = -32;
const OVER_BUDGET: i32 = -33;
const NOT_ALLOWED: i32 = -34;
const STALE_EPOCH: i32 = -35;
const RECOVERY_STATE: i32 = -36;
const TIMELOCKED: i32 = -37;
const BAD_SHAPE: i32 = -38;
const AGENT_NOT_ACTIVE: i32 = -39;
const AGENT_ACCOUNT: i32 = -40;
const REGISTRY_DOWN: i32 = -41;
const BAD_NONCE: i32 = -42;
const BAD_RAIL: i32 = -43;
const NOT_OWNER: i32 = -44;

fn red(code: i32) -> Verdict {
    Verdict::Red { code }
}
fn assert_never_custodial(e: &Env) {
    assert_eq!(e.chain.contract_balance(e.vault).unwrap(), Amount::zero());
}

#[test]
fn c00_error_codes_stable() {
    assert_eq!(Error::ParseParams.code(), PARSE);
    assert_eq!(Error::OwnerPaySellerMismatch.code(), OWNER_SELLER);
    assert_eq!(Error::RegistryUnavailable.code(), REGISTRY_DOWN);
    assert_eq!(Error::BadRail.code(), BAD_RAIL);
    assert_eq!(Error::NotOwner.code(), NOT_OWNER);
}

// ------------------------------------------------------------------ the mandate, end to end

#[test]
fn m01_one_pq_signature_then_green_payments_from_agents_own_account() {
    let (mut e, t, _) = Env::standard(4);
    let mp = e.mandate_param(&t, 1, e.terms(5_000, 2_000, 3_600_000));
    let r = e.send(owner(), "set_mandate", &mp).unwrap();
    let set_nrg = r.energy_used.energy;
    let id: u64 = r.parse_return_value::<Option<u64>>().unwrap().unwrap();
    let m = e.mandate(id).unwrap();
    assert_eq!((m.owner, m.agent, m.agent_token, m.mldsa_hash, m.active, m.leaf, m.nonce), (owner(), agent(), AI_AGENT_TOKEN, MLDSA, true, 1, 0));
    assert_eq!(m.core, mandate_core(&Sha, &NET, e.vault, &owner(), &e.terms(5_000, 2_000, 3_600_000)));
    // pre-execution check is free and records nothing
    let i = e.intent(id, RAIL_CCD, seller(), payee(), 2_000);
    assert_eq!(e.check(&i), Verdict::Green { nonce: 0, remaining: Amount::from_micro_ccd(3_000) });
    assert_eq!(e.mandate(id).unwrap().nonce, 0);
    let (agent_before, payee_before) = (e.balance(agent()), e.balance(payee()));
    let r = e.pay(agent(), &i).unwrap();
    let pay_nrg = r.energy_used.energy;
    assert_eq!(e.balance(payee()), payee_before + Amount::from_micro_ccd(2_000));
    assert!(e.balance(agent()) <= agent_before - Amount::from_micro_ccd(2_000));
    assert_never_custodial(&e);
    // x402 rail: the agent records a green decision, then settles elsewhere
    let x = e.intent(id, RAIL_X402, seller(), payee(), 1_500);
    let r = e.authorize(agent(), &x).unwrap();
    let auth_nrg = r.energy_used.energy;
    assert_eq!(r.parse_return_value::<Verdict>().unwrap(), Verdict::Green { nonce: 1, remaining: Amount::from_micro_ccd(1_500) });
    let m = e.mandate(id).unwrap();
    assert_eq!((m.spent, m.nonce), (Amount::from_micro_ccd(3_500), 2));
    assert_eq!(e.key(owner()).unwrap().next_leaf, 2); // decisions consume no PQ leaf
    println!("CPQR-1 v1.1 NRG (execution): set_mandate h=4 {set_nrg}, pay {pay_nrg}, authorize {auth_nrg}");
    assert!(pay_nrg < 40_000 && auth_nrg < 40_000);
}

#[test]
fn m02_red_light_every_limit_enforced() {
    let (mut e, t, _) = Env::standard(4);
    let id = e.set(&t, 1, e.terms(3_000, 2_000, 3_600_000));
    let ok = e.intent(id, RAIL_CCD, seller(), payee(), 1);
    // only the agent account, never the human, an attacker or a contract
    assert_eq!(reject_code(e.pay(attacker(), &ok)), NOT_AGENT);
    assert_eq!(reject_code(e.pay(owner(), &ok)), NOT_AGENT);
    assert_eq!(reject_code(e.authorize(attacker(), &ok)), NOT_AGENT);
    let v = e.vault;
    assert_eq!(reject_code(e.call_at(v, Address::Contract(e.book), agent(), "authorize", OwnedParameter::from_serial(&ok).unwrap(), Amount::zero())), NOT_AGENT);
    let mut bad = ok.clone();
    bad.mandate_id = 99;
    assert_eq!(reject_code(e.pay(agent(), &bad)), NOT_FOUND);
    assert_eq!(e.check(&bad), red(NOT_FOUND));
    for (mutate, code) in [
        (Box::new(|i: &mut Intent| i.amount = Amount::zero()) as Box<dyn Fn(&mut Intent)>, ZERO),
        (Box::new(|i: &mut Intent| i.amount = Amount::from_micro_ccd(2_001)), OVER_CAP),
        (Box::new(|i: &mut Intent| i.nonce = 1), BAD_NONCE),
        (Box::new(|i: &mut Intent| { i.seller = seller_b(); i.payee = payee_b(); }), NOT_ALLOWED), // Matched, but not on this mandate
        (Box::new(|i: &mut Intent| i.payee = payee_b()), NOT_ALLOWED),
        (Box::new(|i: &mut Intent| i.payee = owner()), NOT_ALLOWED),
        (Box::new(|i: &mut Intent| i.rail = 9), BAD_RAIL),
    ] {
        let mut i = ok.clone();
        mutate(&mut i);
        assert_eq!(e.check(&i), red(code));
        assert_eq!(e.auth_verdict(agent(), &i), red(code));
        if i.rail == RAIL_CCD && i.amount > Amount::zero() {
            assert_eq!(reject_code(e.pay(agent(), &i)), code);
        }
    }
    // CCD rail: attached amount must equal the intent, and x402 intents cannot move CCD here
    assert_eq!(reject_code(e.call(agent(), "pay", OwnedParameter::from_serial(&ok).unwrap(), Amount::from_micro_ccd(2))), AMOUNT_MISMATCH);
    let mut x = ok.clone();
    x.rail = RAIL_X402;
    assert_eq!(reject_code(e.pay(agent(), &x)), BAD_RAIL);
    // budget
    e.pay_now(id, seller(), payee(), 2_000).unwrap();
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 1_001)), OVER_BUDGET);
    e.pay_now(id, seller(), payee(), 1_000).unwrap();
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 1)), OVER_BUDGET);
    let m = e.mandate(id).unwrap();
    assert_eq!((m.spent, m.nonce, m.refused), (Amount::from_micro_ccd(3_000), 2, 7));
    assert_eq!(e.info().stats.red, 7);
    assert_never_custodial(&e);
}

#[test]
fn m03_nonce_makes_retries_idempotent() {
    let (mut e, t, _) = Env::standard(4);
    let id = e.set(&t, 1, e.terms(10_000, 1_000, 3_600_000));
    let i = e.intent(id, RAIL_X402, seller(), payee(), 1_000);
    assert!(matches!(e.auth_verdict(agent(), &i), Verdict::Green { nonce: 0, .. }));
    // the agent retries the same authorization (unknown status): red, budget not consumed twice
    assert_eq!(e.auth_verdict(agent(), &i), red(BAD_NONCE));
    assert_eq!(e.mandate(id).unwrap().spent, Amount::from_micro_ccd(1_000));
}

#[test]
fn m04_vop_gate_rechecked_on_every_decision() {
    let (mut e, t, _) = Env::standard(4);
    let id = e.set(&t, 1, e.terms(900_000, 900_000, 3_600_000));
    e.pay_now(id, seller(), payee(), 10).unwrap();
    // the human downgrades the payee's verdict: red at once, no signature needed
    e.ack(owner(), seller(), payee(), 1).unwrap();
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 10)), NOT_MATCH);
    e.ack(owner(), seller(), payee(), 0).unwrap();
    // payee rebinding after the mandate: revoked, then re-bound with a new version (stale ack)
    e.book_call(payee(), "revoke_payee", OwnedParameter::from_serial(&V3Ref { seller: seller(), payee: payee() }).unwrap()).unwrap();
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 10)), NOT_BOUND);
    e.bind(seller(), AGENT_SELLER, payee());
    e.mature();
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 10)), ACK_STALE);
    // someone else's Match does not count for this human
    e.ack(owner2(), seller(), payee(), 0).unwrap();
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 10)), ACK_STALE);
    e.ack(owner(), seller(), payee(), 0).unwrap();
    e.pay_now(id, seller(), payee(), 10).unwrap();
    // a pair on the allowlist whose payee is not in the book at all
    let mut terms = e.terms(100, 100, 3_600_000);
    terms.allow = vec![(seller(), attacker())];
    let id2 = e.set(&t, 2, terms);
    assert_eq!(reject_code(e.pay_now(id2, seller(), attacker(), 1)), NOT_IN_BOOK);
}

#[test]
fn m05_agent_registry_identity_enforced() {
    let (mut e, t, _) = Env::standard(4);
    // unknown token / token whose wallet is another account: checked AFTER the signature (v1.1: a
    // valid signature always consumes its leaf), so the refusal is logged, nothing is set, and the
    // signed parameter can never be replayed once the registry changes
    for (leaf, (token, code)) in [(7777u64, AGENT_NOT_ACTIVE), (AGENT_SELLER, AGENT_ACCOUNT)].into_iter().enumerate() {
        let leaf = leaf as u32 + 1;
        let mut terms = e.terms(1_000, 1_000, 3_600_000);
        terms.agent_token = token;
        let mp = e.mandate_param(&t, leaf, terms);
        let r = e.send(owner(), "set_mandate", &mp).unwrap();
        assert_eq!(r.parse_return_value::<Option<u64>>().unwrap(), None);
        assert_eq!(e.key(owner()).unwrap().next_leaf, leaf + 1);
        assert_eq!(e.info().stats.refused_mandates, leaf as u64);
        let _ = code;
        if token == 7777 {
            e.set_agent(7777, owner(), 0, Some(agent())); // the gate turns green later...
            assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), LEAF_USED); // ...the signature is spent
        }
    }
    assert_eq!(e.info().next_mandate, 0);
    let id = e.set(&t, 3, e.terms(1_000, 1_000, 3_600_000));
    e.pay_now(id, seller(), payee(), 10).unwrap();
    e.set_agent(AI_AGENT_TOKEN, owner(), 1, Some(agent())); // registry revokes the agent
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 10)), AGENT_NOT_ACTIVE);
    e.set_agent(AI_AGENT_TOKEN, owner(), 0, Some(attacker())); // wallet moved to another account
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 10)), AGENT_ACCOUNT);
    e.set_registry_broken(true);
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 10)), REGISTRY_DOWN);
    e.set_registry_broken(false);
    e.set_agent(AI_AGENT_TOKEN, owner(), 0, Some(agent()));
    e.pay_now(id, seller(), payee(), 10).unwrap();
    // no wallet set: the registry owner itself is the agent account
    e.set_agent(4242, agent(), 0, None);
    let mut terms = e.terms(1_000, 1_000, 3_600_000);
    terms.agent_token = 4242;
    let id2 = e.set(&t, 4, terms);
    e.pay_now(id2, seller(), payee(), 10).unwrap();
}

#[test]
fn m06_mandate_shape_tamper_expiry() {
    let (mut e, t, _) = Env::standard(4);
    let base = e.terms(1_000, 500, 60_000);
    let mk = |f: &dyn Fn(&mut MandateTerms)| { let mut x = base.clone(); f(&mut x); x };
    for (terms, code) in [
        (mk(&|x| x.allow.clear()), BAD_SHAPE),
        (mk(&|x| x.allow = vec![(seller(), payee()); MAX_ALLOW + 1]), BAD_SHAPE),
        (mk(&|x| x.per_payment_cap = Amount::from_micro_ccd(1_001)), BAD_SHAPE),
        (mk(&|x| x.max_total = Amount::zero()), BAD_SHAPE),
        (mk(&|x| x.agent_token = 0), BAD_SHAPE),
        (mk(&|x| x.allow = vec![(attacker(), owner())]), OWNER_SELLER),
    ] {
        let mp = e.mandate_param(&t, 1, terms);
        assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), code);
    }
    let mut mp = e.mandate_param(&t, 1, base.clone());
    mp.mldsa_hash = [0; 32];
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), BAD_SHAPE);
    // the WOTS+ signature binds the ML-DSA co-signature hash and every term
    let mut mp = e.mandate_param(&t, 1, base.clone());
    mp.mldsa_hash[0] ^= 1;
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), BAD_SIG);
    let mut mp = e.mandate_param(&t, 1, base.clone());
    mp.terms.max_total = Amount::from_micro_ccd(1_000_000);
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), BAD_SIG);
    let mut mp = e.mandate_param(&t, 1, base.clone());
    mp.terms.allow.push((seller_b(), payee_b()));
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), BAD_SIG);
    let mut mp = e.mandate_param(&t, 1, base.clone());
    mp.owner = owner2();
    assert_eq!(reject_code(e.send(owner2(), "set_mandate", &mp)), NO_KEY);
    assert_eq!(e.key(owner()).unwrap().next_leaf, 1);
    // only the owner's own account may submit it (account signature + PQ signature)
    let mp = e.mandate_param(&t, 1, base.clone());
    assert_eq!(reject_code(e.send(attacker(), "set_mandate", &mp)), NOT_OWNER);
    assert_eq!(reject_code(e.send(agent(), "set_mandate", &mp)), NOT_OWNER);
    let id: u64 = e.send(owner(), "set_mandate", &mp).unwrap().parse_return_value::<Option<u64>>().unwrap().unwrap();
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), LEAF_USED);
    // an already expired mandate: valid signature, leaf consumed, refused and logged, nothing set
    let mp = e.mandate_param(&t, 2, mk(&|x| x.expiry = Timestamp::from_timestamp_millis(T0)));
    assert_eq!(e.send(owner(), "set_mandate", &mp).unwrap().parse_return_value::<Option<u64>>().unwrap(), None);
    assert_eq!((e.key(owner()).unwrap().next_leaf, e.info().next_mandate), (3, 1));
    let _ = EXPIRED;
    e.tick(60_001);
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 1)), EXPIRED);
}

#[test]
fn m07_revocation_needs_pq_signature_and_is_scoped() {
    let (mut e, t, _) = Env::standard(4);
    let id = e.set(&t, 1, e.terms(1_000, 1_000, 3_600_000));
    let id2 = e.set(&t, 2, e.terms(1_000, 1_000, 3_600_000));
    let root = e.key(owner()).unwrap().key.root;
    let d = revoke_digest(&Sha, &NET, e.vault, &owner(), &root, 3, id);
    let rp = RevokeParam { mandate_id: id, auth: t.sign(3, &d) };
    let mut forged = rp.clone();
    forged.auth.sig[0][0] ^= 1;
    assert_eq!(reject_code(e.send(owner(), "revoke_mandate", &forged)), BAD_SIG);
    assert_eq!(reject_code(e.send(attacker(), "revoke_mandate", &RevokeParam { mandate_id: id2, auth: rp.auth.clone() })), BAD_SIG);
    e.send(attacker(), "revoke_mandate", &rp).unwrap();
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 1)), INACTIVE);
    assert_eq!(reject_code(e.send(attacker(), "revoke_mandate", &rp)), LEAF_USED);
    // revoking an already revoked mandate: the valid signature is spent and the refusal logged
    let d = revoke_digest(&Sha, &NET, e.vault, &owner(), &root, 4, id);
    e.send(owner(), "revoke_mandate", &RevokeParam { mandate_id: id, auth: t.sign(4, &d) }).unwrap();
    assert_eq!((e.key(owner()).unwrap().next_leaf, e.info().stats.refused_mandates, e.info().stats.revoked), (5, 1, 1));
    e.pay_now(id2, seller(), payee(), 1).unwrap();
}

// ------------------------------------------------------------------ keys: rotation and recovery

fn rotate_param(e: &Env, old: &Tree, leaf: u32, new: &Tree, after: &Tree) -> RotateParam {
    let k = e.key(owner()).unwrap();
    let d = rotate_digest(&Sha, &NET, e.vault, &owner(), &k.key.root, leaf, &new.params(), &after.commit());
    RotateParam { new_key: new.params(), new_next_commit: after.commit(), auth: old.sign(leaf, &d), new_pop: new.pop(e.vault, owner(), after.commit()) }
}

#[test]
fn r01_last_leaf_reserved_so_exhaustion_never_bricks() {
    let (mut e, t, next) = Env::standard(2); // leaf 0 PoP, 1..2 spendable, 3 reserved
    e.set(&t, 1, e.terms(10, 10, 60_000));
    e.set(&t, 2, e.terms(10, 10, 60_000));
    let mp = e.mandate_param(&t, 3, e.terms(10, 10, 60_000));
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), EXHAUSTED);
    let after = Tree::new(3, 2);
    e.send(owner(), "rotate", &rotate_param(&e, &t, 3, &next, &after)).unwrap();
    let k = e.key(owner()).unwrap();
    assert_eq!((k.key.root, k.next_leaf, k.next_commit, k.rotations, k.epoch), (next.root(), 1, after.commit(), 1, 0));
    // a planned rotation keeps existing mandates (same epoch)
    e.pay_now(0, seller(), payee(), 1).unwrap();
    e.set(&next, 1, e.terms(10, 10, 60_000));
    let small = Tree::new(20, 1);
    let rp = register_param(e.vault, owner2(), &small, &Tree::new(21, 2));
    assert_eq!(reject_code(e.send(owner2(), "register_pq_key", &rp)), BAD_KEY);
}

#[test]
fn r02_rotation_reveals_committed_key_and_is_pq_signed() {
    let (mut e, t, next) = Env::standard(3);
    let after = Tree::new(3, 3);
    let rogue = Tree::new(66, 3);
    assert_eq!(reject_code(e.send(owner(), "rotate", &rotate_param(&e, &t, 1, &rogue, &after))), COMMIT);
    let mut rp = rotate_param(&e, &t, 1, &next, &after);
    rp.auth.sig[9][3] ^= 1;
    assert_eq!(reject_code(e.send(owner(), "rotate", &rp)), BAD_SIG);
    let mut rp = rotate_param(&e, &t, 1, &next, &after);
    rp.new_pop.sig[0][0] ^= 1;
    assert_eq!(reject_code(e.send(owner(), "rotate", &rp)), POP);
    let rp = rotate_param(&e, &t, 1, &next, &after);
    assert_eq!(reject_code(e.send(attacker(), "rotate", &rp)), NO_KEY);
    let mut gap = rotate_param(&e, &t, 2, &next, &after);
    gap.auth.leaf = 2;
    assert_eq!(reject_code(e.send(owner(), "rotate", &gap)), OUT_OF_ORDER);
    assert_eq!(e.key(owner()).unwrap().next_leaf, 1);
    e.send(owner(), "rotate", &rp).unwrap();
    let mp = e.mandate_param(&t, 2, e.terms(10, 10, 60_000));
    // the old tree's leaf 2 is meaningless for the new key (next_leaf 1): refused by leaf order
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &mp)), OUT_OF_ORDER);
    let rp2 = register_param(e.vault, owner2(), &t, &after);
    assert_eq!(reject_code(e.send(owner2(), "register_pq_key", &rp2)), PREV_USED);
}

#[test]
fn r03_emergency_recovery_timelock_cancel_epoch() {
    let (mut e, t, next) = Env::standard(4);
    let id = e.set(&t, 1, e.terms(10_000, 10_000, 30 * 24 * 3_600_000));
    let rogue = Tree::new(66, 4);
    assert_eq!(reject_code(e.send(owner(), "begin_recovery", &BeginRecoveryParam { new_key: rogue.params() })), COMMIT);
    assert_eq!(reject_code(e.send(attacker(), "begin_recovery", &BeginRecoveryParam { new_key: next.params() })), NO_KEY);
    e.send(owner(), "begin_recovery", &BeginRecoveryParam { new_key: next.params() }).unwrap();
    assert_eq!(reject_code(e.send(owner(), "begin_recovery", &BeginRecoveryParam { new_key: next.params() })), RECOVERY_STATE);
    let after = Tree::new(3, 4);
    let fin = FinishRecoveryParam { new_next_commit: after.commit(), new_pop: next.pop(e.vault, owner(), after.commit()) };
    assert_eq!(reject_code(e.send(owner(), "finish_recovery", &fin)), TIMELOCKED);
    // the current PQ key cancels a hostile recovery during the timelock
    let k = e.key(owner()).unwrap();
    let d = cancel_digest(&Sha, &NET, e.vault, &owner(), &k.key.root, 2, k.recovery.clone().unwrap().started_at);
    e.send(owner(), "cancel_recovery", &CancelRecoveryParam { auth: t.sign(2, &d) }).unwrap();
    assert!(e.key(owner()).unwrap().recovery.is_none());
    assert_eq!(reject_code(e.send(owner(), "finish_recovery", &fin)), RECOVERY_STATE);
    // keys lost: recovery completes after the timelock; the mandate keeps working meanwhile
    e.send(owner(), "begin_recovery", &BeginRecoveryParam { new_key: next.params() }).unwrap();
    e.pay_now(id, seller(), payee(), 1).unwrap();
    e.tick(DELAY - 1_000);
    assert_eq!(reject_code(e.send(owner(), "finish_recovery", &fin)), TIMELOCKED);
    e.tick(1_000);
    assert_eq!(reject_code(e.send(attacker(), "finish_recovery", &fin)), NO_KEY);
    e.send(owner(), "finish_recovery", &fin).unwrap();
    let k = e.key(owner()).unwrap();
    assert_eq!((k.key.root, k.epoch, k.next_leaf, k.next_commit), (next.root(), 1, 1, after.commit()));
    // old-epoch mandates turn red; the new key issues new ones
    assert_eq!(reject_code(e.pay_now(id, seller(), payee(), 1)), STALE_EPOCH);
    let id2 = e.set(&next, 1, e.terms(10, 10, 60_000));
    e.pay_now(id2, seller(), payee(), 1).unwrap();
}

#[test]
fn r04_compromised_ed25519_account_bounds() {
    let (mut e, t, next) = Env::standard(4);
    let id = e.set(&t, 1, e.terms(1_000, 1_000, 3_600_000));
    let mine = Tree::new(77, 3);
    let rp = register_param(e.vault, owner(), &mine, &Tree::new(78, 3));
    assert_eq!(reject_code(e.send(owner(), "register_pq_key", &rp)), ALREADY);
    // cannot sign a mandate, revoke, rotate, or pay as the agent
    let mut terms = e.terms(1_000_000, 1_000_000, 3_600_000);
    terms.agent = attacker();
    let core = mandate_core(&Sha, &NET, e.vault, &owner(), &terms);
    let d = mandate_digest(&Sha, &core, &mine.root(), 2, &MLDSA);
    let mut forged = SetMandateParam { owner: owner(), terms, mldsa_hash: MLDSA, auth: mine.sign(2, &d) };
    forged.auth.path.push([0; 32]);
    let code = reject_code(e.send(owner(), "set_mandate", &forged));
    assert!(code == AGENT_ACCOUNT || code == BAD_SIG, "{code}");
    assert_eq!(reject_code(e.pay_now_as(owner(), id)), NOT_AGENT);
    // it can start a recovery only to the COMMITTED key (which it does not hold); the PQ key cancels it
    e.send(owner(), "begin_recovery", &BeginRecoveryParam { new_key: next.params() }).unwrap();
    // bootstrap limit (documented): before registration, whoever controls the account registers first
    let rp = register_param(e.vault, owner2(), &mine, &Tree::new(78, 3));
    e.send(owner2(), "register_pq_key", &rp).unwrap();
}

trait PayAs {
    fn pay_now_as(&mut self, who: AccountAddress, id: u64) -> Result<ContractInvokeSuccess, ContractInvokeError>;
}
impl PayAs for Env {
    fn pay_now_as(&mut self, who: AccountAddress, id: u64) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        let i = self.intent(id, RAIL_CCD, seller(), payee(), 1);
        self.pay(who, &i)
    }
}

// ------------------------------------------------------------------ parsing, replay, malleability, events

#[test]
fn a01_exact_parse_everywhere() {
    let (mut e, t, _) = Env::standard(4);
    let id = e.set(&t, 1, e.terms(1_000, 1_000, 3_600_000));
    let i = e.intent(id, RAIL_X402, seller(), payee(), 1);
    let mut bytes = concordium_std::to_bytes(&i);
    bytes.push(0);
    assert_eq!(reject_code(e.call_raw(agent(), "authorize", bytes.clone())), PARSE);
    bytes.truncate(bytes.len() - 2);
    assert_eq!(reject_code(e.call_raw(agent(), "authorize", bytes)), PARSE);
    let mp = e.mandate_param(&t, 2, e.terms(1, 1, 3_600_000));
    let mut mb = concordium_std::to_bytes(&mp);
    mb.extend_from_slice(&[0, 0, 0]);
    assert_eq!(reject_code(e.call_raw(owner(), "set_mandate", mb)), PARSE);
    // a vector length prefix far beyond the data
    let mut lie = concordium_std::to_bytes(&mp);
    // corrupt the length prefix of the auth path vector
    let n = lie.len();
    lie[n - (32 * mp.auth.path.len()) - 4..n - (32 * mp.auth.path.len())].copy_from_slice(&u32::MAX.to_le_bytes());
    assert_eq!(reject_code(e.call_raw(owner(), "set_mandate", lie)), PARSE);
    e.send(owner(), "set_mandate", &mp).unwrap();
}

#[test]
fn a02_cross_instance_and_cross_owner_replay() {
    let (mut e, t, next) = Env::standard(4);
    let other = e.new_instance(e.book);
    let rp = register_param(other, owner(), &t, &next);
    e.call_at(other, Address::Account(owner()), owner(), "register_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero()).unwrap();
    let mp = e.mandate_param(&t, 1, e.terms(1_000, 1_000, 3_600_000));
    // the instance address is inside the mandate core: a mandate for A is not valid in B
    assert_eq!(reject_code(e.call_at(other, Address::Account(owner()), owner(), "set_mandate", OwnedParameter::from_serial(&mp).unwrap(), Amount::zero())), BAD_SIG);
    let rp_a = register_param(e.vault, owner2(), &Tree::new(9, 2), &Tree::new(10, 2));
    assert_eq!(reject_code(e.call_at(other, Address::Account(owner2()), owner2(), "register_pq_key", OwnedParameter::from_serial(&rp_a).unwrap(), Amount::zero())), POP);
    e.send(owner(), "set_mandate", &mp).unwrap();
}

#[test]
fn a03_forward_chaining_malleability_refused() {
    let (mut e, t, _) = Env::standard(4);
    let mp = e.mandate_param(&t, 1, e.terms(1_000, 1_000, 3_600_000));
    let root = e.key(owner()).unwrap().key.root;
    let core = mandate_core(&Sha, &NET, e.vault, &owner(), &mp.terms);
    let m = digits(&mandate_digest(&Sha, &core, &root, 1, &MLDSA));
    for i in 0..LEN {
        if m[i] == W - 1 {
            continue;
        }
        let mut q = mp.clone();
        q.auth.sig[i] = chain(&Sha, &t.seed, 1, i as u32, q.auth.sig[i], m[i], 1);
        assert_eq!(reject_code(e.send(owner(), "set_mandate", &q)), BAD_SIG, "chain {i}");
    }
    let mut short = mp.clone();
    short.auth.path.pop();
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &short)), SHAPE);
    e.send(owner(), "set_mandate", &mp).unwrap();
}

#[test]
fn a04_concurrent_signers_and_stale_backup() {
    let (mut e, t, _) = Env::standard(4);
    // two signer copies sign leaf 1 for different mandates: the first lands, the second is refused
    let a = e.mandate_param(&t, 1, e.terms(1_000, 1_000, 3_600_000));
    let mut tb = e.terms(2_000, 2_000, 3_600_000);
    tb.allow = vec![(seller_b(), payee_b())];
    let b = e.mandate_param(&t, 1, tb);
    e.send(owner(), "set_mandate", &a).unwrap();
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &b)), LEAF_USED);
    // a signer restored from an old backup (leaf 1 again) is refused; skipping ahead is refused too
    let c = e.mandate_param(&t, 3, e.terms(1, 1, 3_600_000));
    assert_eq!(reject_code(e.send(owner(), "set_mandate", &c)), OUT_OF_ORDER);
}

#[test]
fn a05_contract_senders_events_and_non_custody() {
    let (mut e, t, _) = Env::standard(4);
    let v = e.vault;
    let rp = register_param(v, owner2(), &Tree::new(30, 2), &Tree::new(31, 2));
    assert_eq!(reject_code(e.call_at(v, Address::Contract(e.book), admin(), "register_pq_key", OwnedParameter::from_serial(&rp).unwrap(), Amount::zero())), NOT_ACCOUNT);
    assert_eq!(reject_code(e.call_at(v, Address::Contract(e.book), admin(), "begin_recovery", OwnedParameter::from_serial(&BeginRecoveryParam { new_key: t.params() }).unwrap(), Amount::zero())), NOT_ACCOUNT);
    let id = e.set(&t, 1, e.terms(1_000, 1_000, 3_600_000));
    let r = e.pay_now(id, seller(), payee(), 5).unwrap();
    let logs: usize = r.events().filter(|(a, _)| *a == v).map(|(_, evs)| evs.len()).sum();
    assert!(logs <= 1, "events {logs}");
    // no entrypoint other than `pay` accepts CCD, and `pay` keeps nothing
    for ep in ["set_mandate", "authorize", "revoke_mandate", "register_pq_key", "rotate", "begin_recovery"] {
        assert!(e.call(agent(), ep, OwnedParameter::empty(), Amount::from_micro_ccd(1)).is_err(), "{ep}");
    }
    assert_never_custodial(&e);
    assert_eq!(e.info().balance, Amount::zero());
}

#[test]
fn f01_fuzz_random_intents_never_exceed_mandate_and_never_hold_funds() {
    let (mut e, t, _) = Env::standard(4);
    let mut terms = e.terms(50_000, 7_000, 3_600_000);
    terms.allow = vec![(seller(), payee()), (seller_b(), payee_b())];
    let id = e.set(&t, 1, terms);
    let mut x: u64 = 0x9E37_79B9_7F4A_7C15;
    let mut rnd = || { x ^= x << 13; x ^= x >> 7; x ^= x << 17; x };
    let mut green_sum = 0u64;
    for _ in 0..300 {
        let r = rnd();
        let (sl, py) = match r % 5 { 0 => (seller(), payee()), 1 => (seller_b(), payee_b()), 2 => (seller(), payee_b()), 3 => (seller_b(), owner()), _ => (attacker(), payee()) };
        let amount = (rnd() % 9_000) as u64;
        let mut i = e.intent(id, if r & 8 == 0 { RAIL_CCD } else { RAIL_X402 }, sl, py, amount);
        if r % 17 == 0 { i.nonce += 1; }
        let sender = if r % 23 == 0 { attacker() } else { agent() };
        let expected = e.check(&i);
        let ok = if i.rail == RAIL_CCD { e.pay(sender, &i).is_ok() } else { matches!(e.authorize(sender, &i).map(|r| r.parse_return_value::<Verdict>().unwrap()), Ok(Verdict::Green { .. })) };
        if sender == agent() {
            assert_eq!(ok, matches!(expected, Verdict::Green { .. }), "check and execution agree");
        } else {
            assert!(!ok);
        }
        if ok { green_sum += amount; }
        let m = e.mandate(id).unwrap();
        assert_eq!(m.spent.micro_ccd, green_sum);
        assert!(m.spent <= m.max_total);
        assert_never_custodial(&e);
    }
    assert!(green_sum > 0);
}
