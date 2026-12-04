//! Cross-implementation check: parameters produced by the JavaScript signer
//! (packages/payonce-pq-verify/src/cpqr-mandate.mjs, test/gen-mandate-vector.mjs) are accepted byte for byte
//! by the real contract, and the JS digests equal the Rust ones.
mod common;
use common::*;
use concordium_smart_contract_testing::*;
use cpqr_v1_1::*;

fn hx(v: &serde_json::Value) -> Vec<u8> {
    hex::decode(v.as_str().unwrap()).unwrap()
}

#[test]
fn v01_js_signer_parameters_accepted_by_contract() {
    let dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
    let fx: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(format!("{dir}/../../packages/payonce-pq-verify/test/cpqr-mandate.vector.json")).unwrap()).unwrap();
    let mut e = Env::new();
    assert_eq!(e.vault, ContractAddress::new(2, 0));
    e.bind(seller(), AGENT_SELLER, payee());
    e.mature();
    e.ack(owner(), seller(), payee(), 0).unwrap();
    e.call_raw(owner(), "register_pq_key", hx(&fx["register_hex"])).unwrap();
    let k = e.key(owner()).unwrap();
    assert_eq!(hex::encode(k.key.root), fx["current_root"].as_str().unwrap());
    assert_eq!(hex::encode(k.next_commit), fx["next_commit"].as_str().unwrap());
    assert_eq!(hex::encode(NET), fx["network"].as_str().unwrap());
    let id: u64 = e.call_raw(owner(), "set_mandate", hx(&fx["mandate_hex"])).unwrap().parse_return_value::<Option<u64>>().unwrap().unwrap();
    let m = e.mandate(id).unwrap();
    assert_eq!(hex::encode(m.core), fx["mandate_core"].as_str().unwrap());
    assert_eq!(hex::encode(m.mldsa_hash), fx["mldsa_hash"].as_str().unwrap());
    assert_eq!(hex::encode(mandate_digest(&Sha, &m.core, &k.key.root, m.leaf, &m.mldsa_hash)), fx["mandate_digest"].as_str().unwrap());
    let before = e.balance(payee());
    e.call(agent(), "pay", OwnedParameter::try_from(hx(&fx["intent_hex"])).unwrap(), Amount::from_micro_ccd(1500)).unwrap();
    assert_eq!(e.balance(payee()), before + Amount::from_micro_ccd(1500));
    e.call_raw(attacker(), "revoke_mandate", hx(&fx["revoke_hex"])).unwrap();
    assert!(!e.mandate(id).unwrap().active);
    // reference vault release signed by the JS signer
    let lock = e.lock(owner(), 100, [0x52; 32]);
    assert_eq!(lock, 0);
    let before = e.balance(payee());
    let out: AttemptOutcome = e.call_raw(attacker(), "release", hx(&fx["release_hex"])).unwrap().parse_return_value().unwrap();
    assert_eq!(out, AttemptOutcome::Released);
    assert_eq!(e.balance(payee()), before + Amount::from_micro_ccd(100));
    assert_eq!(hex::encode(release_digest(&Sha, &NET, e.vault, &owner(), &k.key.root, 3, 0, &seller(), &payee(), Amount::from_micro_ccd(100), &[0x52; 32])), fx["release_digest"].as_str().unwrap());
    e.call_raw(owner(), "rotate", hx(&fx["rotate_hex"])).unwrap();
    assert_eq!(hex::encode(e.key(owner()).unwrap().key.root), fx["next_root"].as_str().unwrap());
}
