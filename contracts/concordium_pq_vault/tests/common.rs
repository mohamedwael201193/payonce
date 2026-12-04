#![allow(dead_code)]
//! Shared fixture: the REAL payable_registry_v3 module (verifiable build, the one live on
//! testnet) + the mock CIS-8004 registry, and the vault under test.
use concordium_smart_contract_testing::*;
use concordium_std::{Deserial, Serial};
use concordium_pq_vault::*;
use sha2::Digest;

pub struct Sha;
impl Sha256 for Sha {
    fn sha256(&self, data: &[u8]) -> [u8; 32] {
        sha2::Sha256::digest(data).into()
    }
}

pub const T0: u64 = 1_700_000_000_000;
pub const COOL_SECS: u64 = 600;
pub const AGENT_SELLER: u64 = 1001;
pub const AGENT_SELLER_B: u64 = 1002;
pub const ANCHOR: [u8; 32] = [0xA1; 32];
pub const EVIDENCE: [u8; 32] = [0xE5; 32];

pub fn acc(n: u8) -> AccountAddress {
    AccountAddress([n; 32])
}
pub fn admin() -> AccountAddress { acc(1) }
pub fn owner() -> AccountAddress { acc(2) }
pub fn seller() -> AccountAddress { acc(3) }
pub fn payee() -> AccountAddress { acc(4) }
pub fn seller_b() -> AccountAddress { acc(5) }
pub fn payee_b() -> AccountAddress { acc(6) }
pub fn attacker() -> AccountAddress { acc(7) }
pub fn owner2() -> AccountAddress { acc(8) }
pub fn unbound() -> AccountAddress { acc(9) }

pub fn energy() -> Energy {
    Energy::from(3_000_000)
}

// ---- v3 parameter mirrors (same Serial layout as payable_registry_v3) ----
#[derive(Serial)]
pub struct V3Init {
    pub cis8004: ContractAddress,
    pub reservation_secs: u64,
    pub cooling_off_secs: u64,
}
#[derive(Serial)]
pub struct V3Propose {
    pub payee: AccountAddress,
    pub agent_token: u64,
    pub identity: BookIdentity,
}
#[derive(Serial)]
pub struct V3Accept {
    pub seller: AccountAddress,
    pub version: u32,
    pub proof_anchor: [u8; 32],
}
#[derive(Serial)]
pub struct V3Ack {
    pub seller: AccountAddress,
    pub payee: AccountAddress,
    pub version: u32,
    pub verdict: u8,
    pub evidence_hash: [u8; 32],
}
#[derive(Serial)]
pub struct V3Ref {
    pub seller: AccountAddress,
    pub payee: AccountAddress,
}

/// RegisterParam with a valid proof of possession (leaf 0 of `t`).
pub fn register_param(vault: ContractAddress, who: AccountAddress, t: &Tree) -> RegisterParam {
    let d = pop_digest(&Sha, vault, &who, ALG_WOTS_SHA256_W16, &t.root(), &t.seed, t.height);
    let (pop_sig, pop_path) = t.sign(0, &d);
    RegisterParam { alg: ALG_WOTS_SHA256_W16, root: t.root(), seed: t.seed, height: t.height, pop_sig, pop_path }
}

pub fn identity() -> BookIdentity {
    BookIdentity { kind: 1, idp_index: 2, legal_name_hash: [0x4e; 32], country: *b"DK", proof_anchor: ANCHOR, anchor_tx: None }
}

/// Owner-side signer state for one PQ tree (test only; real keys live off chain).
pub struct Tree {
    pub sk_seed: [u8; 32],
    pub seed: [u8; 32],
    pub height: u8,
    pub levels: Vec<Vec<[u8; 32]>>,
}
impl Tree {
    pub fn new(tag: u8, height: u8) -> Self {
        let sk_seed = Sha.sha256(&[b"sk".as_slice(), &[tag]].concat());
        let seed = Sha.sha256(&[b"pk".as_slice(), &[tag]].concat());
        let levels = tree(&Sha, &sk_seed, &seed, height);
        Tree { sk_seed, seed, height, levels }
    }
    pub fn root(&self) -> [u8; 32] {
        self.levels[self.height as usize][0]
    }
    pub fn sign(&self, leaf: u32, d: &[u8; 32]) -> (Vec<[u8; 32]>, Vec<[u8; 32]>) {
        (wots_sign(&Sha, &self.sk_seed, &self.seed, leaf, d), auth_path(&self.levels, leaf))
    }
}

pub struct Env {
    pub chain: Chain,
    pub book: ContractAddress,
    pub vault: ContractAddress,
    pub registry: ContractAddress,
    pub vref: ModuleReference,
    pub v3_ref: ModuleReference,
}

impl Env {
    pub fn new() -> Self {
        let mut chain = Chain::new_with_time(SlotTime::from_timestamp_millis(T0));
        for n in 1..=12u8 {
            chain.create_account(Account::new(acc(n), Amount::from_ccd(1_000_000)));
        }
        let manifest = std::env::var("CARGO_MANIFEST_DIR").unwrap();
        let mock = module_load_v1(format!("{manifest}/../mock-registry/mock_cis8004.wasm.v1")).unwrap();
        let mock_ref = chain.module_deploy_v1(Signer::with_one_key(), admin(), mock).unwrap().module_reference;
        let registry = chain
            .contract_init(Signer::with_one_key(), admin(), energy(), InitContractPayload {
                mod_ref: mock_ref,
                init_name: OwnedContractName::new_unchecked("init_mock_cis8004".into()),
                param: OwnedParameter::empty(),
                amount: Amount::zero(),
            })
            .unwrap()
            .contract_address;
        for (token, who) in [(AGENT_SELLER, seller()), (AGENT_SELLER_B, seller_b())] {
            chain
                .contract_update(Signer::with_one_key(), admin(), Address::Account(admin()), energy(), UpdateContractPayload {
                    address: registry,
                    receive_name: OwnedReceiveName::new_unchecked("mock_cis8004.set_agent".into()),
                    message: OwnedParameter::from_serial(&(token, who, 0u8)).unwrap(),
                    amount: Amount::zero(),
                })
                .unwrap();
        }
        // The real v3 module, byte for byte the one deployed on testnet.
        let v3 = module_load_v1(format!("{manifest}/../payable_registry_v3/verifiable/payable_registry_v3.wasm.v1")).unwrap();
        let v3_ref = chain.module_deploy_v1(Signer::with_one_key(), admin(), v3).unwrap().module_reference;
        let book = chain
            .contract_init(Signer::with_one_key(), admin(), energy(), InitContractPayload {
                mod_ref: v3_ref,
                init_name: OwnedContractName::new_unchecked("init_payable_registry_v3".into()),
                param: OwnedParameter::from_serial(&V3Init { cis8004: registry, reservation_secs: 3600, cooling_off_secs: COOL_SECS }).unwrap(),
                amount: Amount::zero(),
            })
            .unwrap()
            .contract_address;
        let vm = module_load_output().unwrap();
        let vref = chain.module_deploy_v1(Signer::with_one_key(), admin(), vm).unwrap().module_reference;
        let vault = chain
            .contract_init(Signer::with_one_key(), admin(), energy(), InitContractPayload {
                mod_ref: vref,
                init_name: OwnedContractName::new_unchecked("init_concordium_pq_vault".into()),
                param: OwnedParameter::from_serial(&InitParam { book }).unwrap(),
                amount: Amount::zero(),
            })
            .unwrap()
            .contract_address;
        Env { chain, book, vault, registry, vref, v3_ref }
    }

    /// Another vault instance of the same module, gated by `book`.
    pub fn new_vault(&mut self, book: ContractAddress) -> ContractAddress {
        self.chain
            .contract_init(Signer::with_one_key(), admin(), energy(), InitContractPayload {
                mod_ref: self.vref,
                init_name: OwnedContractName::new_unchecked("init_concordium_pq_vault".into()),
                param: OwnedParameter::from_serial(&InitParam { book }).unwrap(),
                amount: Amount::zero(),
            })
            .unwrap()
            .contract_address
    }
    /// Another v3 book instance (e.g. an attacker-run book).
    pub fn new_book(&mut self) -> ContractAddress {
        self.chain
            .contract_init(Signer::with_one_key(), admin(), energy(), InitContractPayload {
                mod_ref: self.v3_ref,
                init_name: OwnedContractName::new_unchecked("init_payable_registry_v3".into()),
                param: OwnedParameter::from_serial(&V3Init { cis8004: self.registry, reservation_secs: 3600, cooling_off_secs: COOL_SECS }).unwrap(),
                amount: Amount::zero(),
            })
            .unwrap()
            .contract_address
    }
    /// Call any vault instance.
    pub fn call_at(&mut self, vault: ContractAddress, sender: Address, invoker: AccountAddress, ep: &str, param: OwnedParameter, amount: Amount) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.chain.contract_update(Signer::with_one_key(), invoker, sender, energy(), UpdateContractPayload {
            address: vault,
            receive_name: OwnedReceiveName::new_unchecked(format!("concordium_pq_vault.{ep}")),
            message: param,
            amount,
        })
    }
    pub fn call_raw(&mut self, sender: AccountAddress, ep: &str, bytes: Vec<u8>, amount: Amount) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.call(sender, ep, OwnedParameter::try_from(bytes).unwrap(), amount)
    }
    /// Bind (seller -> payee) in the book, let the cooling-off pass, and have `buyer` acknowledge `verdict`.
    pub fn bind(&mut self, seller: AccountAddress, agent: u64, payee: AccountAddress) {
        self.book_call(seller, "propose_payee", OwnedParameter::from_serial(&V3Propose { payee, agent_token: agent, identity: identity() }).unwrap()).unwrap();
        let v = self.payee_version(seller, payee);
        self.book_call(payee, "accept_payee", OwnedParameter::from_serial(&V3Accept { seller, version: v, proof_anchor: ANCHOR }).unwrap()).unwrap();
    }
    pub fn mature(&mut self) {
        self.tick(COOL_SECS * 1000 + 1000);
    }
    pub fn ack(&mut self, buyer: AccountAddress, seller: AccountAddress, payee: AccountAddress, verdict: u8) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        let version = self.payee_version(seller, payee);
        self.book_call(buyer, "acknowledge_payee", OwnedParameter::from_serial(&V3Ack { seller, payee, version, verdict, evidence_hash: EVIDENCE }).unwrap())
    }
    pub fn payee_version(&self, seller: AccountAddress, payee: AccountAddress) -> u32 {
        let r = self
            .chain
            .contract_invoke(admin(), Address::Account(admin()), energy(), UpdateContractPayload {
                address: self.book,
                receive_name: OwnedReceiveName::new_unchecked("payable_registry_v3.get_payee".into()),
                message: OwnedParameter::from_serial(&V3Ref { seller, payee }).unwrap(),
                amount: Amount::zero(),
            })
            .unwrap();
        let rec: Option<BookPayeeRecord> = r.parse_return_value().unwrap();
        rec.map(|r| r.version).unwrap_or(0)
    }
    pub fn book_call(&mut self, sender: AccountAddress, ep: &str, param: OwnedParameter) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.chain.contract_update(Signer::with_one_key(), sender, Address::Account(sender), energy(), UpdateContractPayload {
            address: self.book,
            receive_name: OwnedReceiveName::new_unchecked(format!("payable_registry_v3.{ep}")),
            message: param,
            amount: Amount::zero(),
        })
    }
    pub fn tick(&mut self, ms: u64) {
        let now = self.chain.block_time().timestamp_millis();
        self.chain.tick_block_time(Duration::from_millis(ms)).unwrap();
        assert!(self.chain.block_time().timestamp_millis() >= now + ms);
    }
    pub fn call(&mut self, sender: AccountAddress, ep: &str, param: OwnedParameter, amount: Amount) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.chain.contract_update(Signer::with_one_key(), sender, Address::Account(sender), energy(), UpdateContractPayload {
            address: self.vault,
            receive_name: OwnedReceiveName::new_unchecked(format!("concordium_pq_vault.{ep}")),
            message: param,
            amount,
        })
    }
    pub fn view<T: Deserial>(&self, ep: &str, param: OwnedParameter) -> T {
        self.chain
            .contract_invoke(admin(), Address::Account(admin()), energy(), UpdateContractPayload {
                address: self.vault,
                receive_name: OwnedReceiveName::new_unchecked(format!("concordium_pq_vault.{ep}")),
                message: param,
                amount: Amount::zero(),
            })
            .unwrap()
            .parse_return_value()
            .unwrap()
    }
    pub fn register(&mut self, who: AccountAddress, t: &Tree) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        let p = register_param(self.vault, who, t);
        self.call(who, "register_pq_key", OwnedParameter::from_serial(&p).unwrap(), Amount::zero())
    }
    pub fn lock(&mut self, who: AccountAddress, micro: u64, r: [u8; 32]) -> u64 {
        let res = self.call(who, "lock", OwnedParameter::from_serial(&LockParam { payable_ref: r }).unwrap(), Amount::from_micro_ccd(micro)).unwrap();
        res.parse_return_value().unwrap()
    }
    pub fn key(&self, who: AccountAddress) -> Option<PqKey> {
        self.view("get_key", OwnedParameter::from_serial(&who).unwrap())
    }
    pub fn lock_info(&self, id: u64) -> Option<Lock> {
        self.view("get_lock", OwnedParameter::from_serial(&id).unwrap())
    }
    pub fn vault_view(&self) -> VaultView {
        self.view("view", OwnedParameter::empty())
    }
    /// Digest the way an off-chain signer computes it.
    pub fn digest(&self, id: u64, seller: AccountAddress, payee: AccountAddress, leaf: u32) -> [u8; 32] {
        let l = self.lock_info(id).unwrap();
        let k = self.key(l.owner).unwrap();
        release_digest(&Sha, self.vault, &l.owner, &k.root, leaf, id, &seller, &payee, l.amount, &l.payable_ref)
    }
    pub fn signed(&self, t: &Tree, id: u64, seller: AccountAddress, payee: AccountAddress, leaf: u32) -> ReleaseParam {
        let d = self.digest(id, seller, payee, leaf);
        let (sig, path) = t.sign(leaf, &d);
        ReleaseParam { lock_id: id, seller, payee, leaf, sig, path }
    }
    pub fn release(&mut self, sender: AccountAddress, p: &ReleaseParam) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.call(sender, "release", OwnedParameter::from_serial(p).unwrap(), Amount::zero())
    }
    pub fn attempt(&mut self, sender: AccountAddress, p: &ReleaseParam) -> AttemptOutcomeT {
        let r = self.call(sender, "attempt_release", OwnedParameter::from_serial(p).unwrap(), Amount::zero()).unwrap();
        r.parse_return_value().unwrap()
    }
    pub fn balance(&self, a: AccountAddress) -> Amount {
        self.chain.account_balance_available(a).unwrap()
    }
    pub fn vault_balance(&self) -> Amount {
        self.chain.contract_balance(self.vault).unwrap()
    }
    /// Standard world: owner has a PQ tree (height h), payee bound to seller, matured, owner acked Match.
    pub fn standard(h: u8) -> (Env, Tree) {
        let mut e = Env::new();
        let t = Tree::new(1, h);
        e.register(owner(), &t).unwrap();
        e.bind(seller(), AGENT_SELLER, payee());
        e.bind(seller_b(), AGENT_SELLER_B, payee_b());
        e.mature();
        e.ack(owner(), seller(), payee(), 0).unwrap();
        e.ack(owner(), seller_b(), payee_b(), 0).unwrap();
        (e, t)
    }
}

#[derive(Debug, PartialEq, Eq, concordium_std::Deserial)]
pub enum AttemptOutcomeT {
    Released,
    Refused { code: i32 },
}

pub fn reject_code(r: Result<ContractInvokeSuccess, ContractInvokeError>) -> i32 {
    let e = r.expect_err("expected a rejection");
    match e.kind {
        ContractInvokeErrorKind::ExecutionError { failure_kind: InvokeFailure::ContractReject { code, .. } } => code,
        other => panic!("not a contract reject: {other:?}"),
    }
}
