use concordium_smart_contract_testing::*;
use concordium_pq_vault::*;
use pq_bench::{LamportParam, WotsParam};
use sha2::Digest;

struct S;
impl Sha256 for S {
    fn sha256(&self, d: &[u8]) -> [u8; 32] { sha2::Sha256::digest(d).into() }
}
const A: AccountAddress = AccountAddress([1; 32]);

fn setup() -> (Chain, ContractAddress) {
    let mut chain = Chain::new();
    chain.create_account(Account::new(A, Amount::from_ccd(1_000_000)));
    let m = chain.module_deploy_v1(Signer::with_one_key(), A, module_load_output().unwrap()).unwrap();
    let c = chain.contract_init(Signer::with_one_key(), A, Energy::from(100_000), InitContractPayload {
        mod_ref: m.module_reference, init_name: OwnedContractName::new_unchecked("init_pq_bench".into()),
        param: OwnedParameter::empty(), amount: Amount::zero() }).unwrap();
    (chain, c.contract_address)
}

fn run(chain: &mut Chain, c: ContractAddress, ep: &str, p: OwnedParameter) -> (u64, usize) {
    let len = p.as_ref().len();
    let r = chain.contract_update(Signer::with_one_key(), A, Address::Account(A), Energy::from(3_000_000), UpdateContractPayload {
        address: c, receive_name: OwnedReceiveName::new_unchecked(format!("pq_bench.{ep}")), message: p, amount: Amount::zero() })
        .unwrap_or_else(|e| panic!("{ep}: {e:?}"));
    (r.energy_used.energy, len)
}

fn steps(d: &[u8; 32]) -> u32 { digits(d).iter().map(|m| 15 - *m as u32).sum() }

#[test]
fn bench_all() {
    let (mut chain, c) = setup();
    let mut out = String::new();
    let (e0, _) = run(&mut chain, c, "sha_n", OwnedParameter::from_serial(&0u32).unwrap());
    let (e1k, _) = run(&mut chain, c, "sha_n", OwnedParameter::from_serial(&1000u32).unwrap());
    out += &format!("sha_n: 0 calls {e0} NRG, 1000 x 80-byte SHA-256 {e1k} NRG -> {:.2} NRG per chain step\n", (e1k - e0) as f64 / 1000.0);
    let (b0, _) = run(&mut chain, c, "sha_big", OwnedParameter::from_serial(&0u32).unwrap());
    let (b16, _) = run(&mut chain, c, "sha_big", OwnedParameter::from_serial(&16_432u32).unwrap());
    out += &format!("sha_big: one SHA-256 over 16432 bytes costs {} NRG over the empty call\n", b16 - b0);

    // WOTS+ h=10: average, best and worst digests (worst = most chain steps).
    let sk = S.sha256(b"bench-sk");
    let seed = S.sha256(b"bench-seed");
    let h = 10u8;
    let levels = tree(&S, &sk, &seed, h);
    let root = levels[h as usize][0];
    let mut cands: Vec<[u8; 32]> = (0..20_000u32).map(|i| S.sha256(&i.to_be_bytes())).collect();
    cands.sort_by_key(steps);
    let picks = [("best", cands[0]), ("median", cands[10_000]), ("worst-of-20k", cands[19_999])];
    for (name, d) in picks {
        let leaf = 5u32;
        let p = WotsParam { seed, root, height: h, leaf, digest: d, sig: wots_sign(&S, &sk, &seed, leaf, &d), path: auth_path(&levels, leaf) };
        let (e, len) = run(&mut chain, c, "wots", OwnedParameter::from_serial(&p).unwrap());
        out += &format!("WOTS+ w=16 h=10 {name}: {} chain steps, param {len} B, {e} NRG\n", steps(&d));
    }
    let max_steps = 64 * 15 + 30; // all-zero message digits: 960 + checksum digits 3,12,0 -> 12+3+15
    out += &format!("WOTS+ theoretical max chain steps: {max_steps}\n");

    // Lamport-SHA256, same Merkle height.
    let d = cands[10_000];
    let xs: Vec<[[u8; 32]; 2]> = (0..256u32).map(|i| [S.sha256(&[b"l0".as_slice(), &i.to_be_bytes()].concat()), S.sha256(&[b"l1".as_slice(), &i.to_be_bytes()].concat())]).collect();
    let mut reveal = vec![]; let mut other = vec![];
    let mut pk = Vec::new(); pk.extend_from_slice(&seed); pk.extend_from_slice(&[1u8; 16]);
    for i in 0..256 {
        let bit = ((d[i / 8] >> (7 - (i % 8))) & 1) as usize;
        reveal.push(xs[i][bit]);
        other.push(S.sha256(&xs[i][1 - bit]));
        pk.extend_from_slice(&S.sha256(&xs[i][0])); pk.extend_from_slice(&S.sha256(&xs[i][1]));
    }
    let leaf_h = S.sha256(&pk);
    // Build a path of 10 arbitrary siblings and derive the root it implies.
    let path: Vec<[u8; 32]> = (0..10u8).map(|i| [i; 32]).collect();
    let lroot = root_from_path(&S, &seed, 5, leaf_h, &path);
    let lp = LamportParam { seed, root: lroot, leaf: 5, digest: d, reveal, other, path };
    let (e, len) = run(&mut chain, c, "lamport", OwnedParameter::from_serial(&lp).unwrap());
    out += &format!("Lamport-SHA256 h=10: param {len} B, {e} NRG\n");
    println!("{out}");
    let dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
    std::fs::write(format!("{dir}/BENCH_RESULTS.txt"), out).unwrap();
}
