//! Cross-implementation check: the JavaScript signer (packages/payonce-pq-verify/src/cpqr.mjs)
//! and this crate produce the same root, digest and signature, and each verifies the other's.
mod common;
use common::Sha;
use concordium_smart_contract_testing::*;
use concordium_pq_vault::*;

fn h32(v: &serde_json::Value) -> [u8; 32] {
    hex::decode(v.as_str().unwrap()).unwrap().try_into().unwrap()
}

#[test]
fn v01_js_vector_matches_rust() {
    let dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
    let fx: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(format!("{dir}/../../packages/payonce-pq-verify/test/cpqr.vector.json")).unwrap()).unwrap();
    let (sk, seed) = (h32(&fx["sk_seed"]), h32(&fx["seed"]));
    let height = fx["height"].as_u64().unwrap() as u8;
    let levels = tree(&Sha, &sk, &seed, height);
    assert_eq!(hex::encode(levels[height as usize][0]), fx["root"].as_str().unwrap());
    let r = &fx["release"];
    let leaf = r["leaf"].as_u64().unwrap() as u32;
    let owner = AccountAddress(h32(&fx["owner_bytes"]));
    let payee = AccountAddress(h32(&fx["payee_bytes"]));
    let d = release_digest(&Sha, ContractAddress::new(13300, 0), &owner, &h32(&r["root"]), leaf, r["lockId"].as_str().unwrap().parse().unwrap(), &payee, &payee, Amount::from_micro_ccd(r["amountMicroCcd"].as_str().unwrap().parse().unwrap()), &h32(&r["payableRef"]));
    assert_eq!(hex::encode(d), fx["digest"].as_str().unwrap());
    let sig: Vec<[u8; 32]> = fx["sig"].as_array().unwrap().iter().map(h32).collect();
    let path: Vec<[u8; 32]> = fx["path"].as_array().unwrap().iter().map(h32).collect();
    assert_eq!(sig, wots_sign(&Sha, &sk, &seed, leaf, &d));
    assert_eq!(path, auth_path(&levels, leaf));
    assert!(verify(&Sha, &seed, &levels[height as usize][0], height, leaf, &d, &sig, &path));
    // ReleaseParam wire format == the JS encoder.
    let rp = ReleaseParam { lock_id: 7, seller: payee, payee, leaf, sig, path };
    assert_eq!(hex::encode(concordium_std::to_bytes(&rp)), fx["param_hex"].as_str().unwrap());
    // Rotate digest.
    let ro = &fx["rotate"];
    let rd = rotate_digest(&Sha, ContractAddress::new(13300, 0), &owner, &h32(&ro["root"]), ro["leaf"].as_u64().unwrap() as u32, ro["newAlg"].as_u64().unwrap() as u8, &h32(&ro["newRoot"]), &h32(&ro["newSeed"]), ro["newHeight"].as_u64().unwrap() as u8);
    assert_eq!(hex::encode(rd), fx["rotate_digest"].as_str().unwrap());
    // Proof-of-possession digest and the full RegisterParam encoding.
    let pp = &fx["pop"];
    let pd = pop_digest(&Sha, ContractAddress::new(13300, 0), &owner, 1, &h32(&fx["root"]), &seed, height);
    assert_eq!(hex::encode(pd), pp["digest"].as_str().unwrap());
    let (ps, ppath) = (wots_sign(&Sha, &sk, &seed, 0, &pd), auth_path(&levels, 0));
    let reg = RegisterParam { alg: 1, root: h32(&fx["root"]), seed, height, pop_sig: ps, pop_path: ppath };
    assert_eq!(hex::encode(concordium_std::to_bytes(&reg)), pp["register_param_hex"].as_str().unwrap());
    // Domain tags are the CPQR-1 names.
    assert_eq!(TAG_RELEASE, b"Concordium/CPQR1/release");
    assert_eq!(&TAG_ROTATE[..23], b"Concordium/CPQR1/rotate");
    assert_eq!(&TAG_POP[..23], b"Concordium/CPQR1/keypop");
}
