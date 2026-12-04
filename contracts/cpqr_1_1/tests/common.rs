#![allow(dead_code)]
//! Shared fixture: the REAL payable_registry_v3 module (verifiable build, live on testnet), the
//! mock CIS-8004 registry (exact `agentOf` byte layout), and the CPQR-1 v1.1 mandate contract under test.
use concordium_smart_contract_testing::*;
use cpqr_v1_1::*;
use concordium_std::{Deserial, Serial};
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
pub const AI_AGENT_TOKEN: u64 = 2001;
pub const ANCHOR: [u8; 32] = [0xA1; 32];
pub const EVIDENCE: [u8; 32] = [0xE5; 32];
pub const MLDSA: [u8; 32] = [0x3D; 32];
pub const DELAY: u64 = 3_600_000;
/// test network id (stands in for a genesis block hash)
pub const NET: [u8; 32] = [0x7E; 32];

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
pub fn agent() -> AccountAddress { acc(10) }
pub fn depositor() -> AccountAddress { acc(11) }

pub fn energy() -> Energy {
    Energy::from(3_000_000)
}

#[derive(Serial)]
pub struct V3Init { pub cis8004: ContractAddress, pub reservation_secs: u64, pub cooling_off_secs: u64 }
#[derive(Serial)]
pub struct V3Propose { pub payee: AccountAddress, pub agent_token: u64, pub identity: BookIdentity }
#[derive(Serial)]
pub struct V3Accept { pub seller: AccountAddress, pub version: u32, pub proof_anchor: [u8; 32] }
#[derive(Serial)]
pub struct V3Ack { pub seller: AccountAddress, pub payee: AccountAddress, pub version: u32, pub verdict: u8, pub evidence_hash: [u8; 32] }
#[derive(Serial)]
pub struct V3Ref { pub seller: AccountAddress, pub payee: AccountAddress }

pub fn identity() -> BookIdentity {
    BookIdentity { kind: 1, idp_index: 2, legal_name_hash: [0x4e; 32], country: *b"DK", proof_anchor: ANCHOR, anchor_tx: None }
}

/// Signer state for one PQ tree (test only; real keys live off chain).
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
    pub fn root(&self) -> [u8; 32] { self.levels[self.height as usize][0] }
    pub fn params(&self) -> KeyParams { KeyParams { alg: ALG_WOTS_SHA256_W16, root: self.root(), seed: self.seed, height: self.height } }
    pub fn commit(&self) -> [u8; 32] { key_commit(&Sha, &self.params()) }
    pub fn sign(&self, leaf: u32, d: &[u8; 32]) -> Sig {
        Sig { leaf, sig: wots_sign(&Sha, &self.sk_seed, &self.seed, leaf, d), path: auth_path(&self.levels, leaf) }
    }
    pub fn pop(&self, vault: ContractAddress, who: AccountAddress, next_commit: [u8; 32]) -> Sig {
        self.sign(0, &pop_digest(&Sha, &NET, vault, &who, &self.params(), &next_commit))
    }
}

pub fn register_param(vault: ContractAddress, who: AccountAddress, t: &Tree, next: &Tree) -> RegisterParam {
    RegisterParam { key: t.params(), next_commit: next.commit(), recovery_delay_ms: DELAY, pop: t.pop(vault, who, next.commit()) }
}

pub struct Env {
    pub chain: Chain,
    pub book: ContractAddress,
    pub vault: ContractAddress,
    pub registry: ContractAddress,
    pub vref: ModuleReference,
}

impl Env {
    pub fn new() -> Self {
        let mut chain = Chain::new_with_time(SlotTime::from_timestamp_millis(T0));
        for n in 1..=12u8 {
            chain.create_account(Account::new(acc(n), Amount::from_ccd(1_000_000)));
        }
        let manifest = std::env::var("CARGO_MANIFEST_DIR").unwrap();
        let mock = module_load_v1(format!("{manifest}/../mock-registry-wallet/mock_cis8004_wallet.wasm.v1")).unwrap();
        let mock_ref = chain.module_deploy_v1(Signer::with_one_key(), admin(), mock).unwrap().module_reference;
        let registry = chain
            .contract_init(Signer::with_one_key(), admin(), energy(), InitContractPayload { mod_ref: mock_ref, init_name: OwnedContractName::new_unchecked("init_mock_cis8004".into()), param: OwnedParameter::empty(), amount: Amount::zero() })
            .unwrap()
            .contract_address;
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
        let vref = chain.module_deploy_v1(Signer::with_one_key(), admin(), module_load_output().unwrap()).unwrap().module_reference;
        let mut e = Env { chain, book, vault: ContractAddress::new(0, 0), registry, vref };
        e.vault = e.new_instance(book);
        e.set_agent(AGENT_SELLER, seller(), 0, None);
        e.set_agent(AGENT_SELLER_B, seller_b(), 0, None);
        // the AI agent: registered by the accountable human (owner), operating from its own wallet
        e.set_agent(AI_AGENT_TOKEN, owner(), 0, Some(agent()));
        e
    }
    pub fn set_agent(&mut self, token: u64, who: AccountAddress, status: u8, wallet: Option<AccountAddress>) {
        self.chain
            .contract_update(Signer::with_one_key(), admin(), Address::Account(admin()), energy(), UpdateContractPayload {
                address: self.registry,
                receive_name: OwnedReceiveName::new_unchecked("mock_cis8004.set_agent".into()),
                message: OwnedParameter::from_serial(&(token, who, status, wallet)).unwrap(),
                amount: Amount::zero(),
            })
            .unwrap();
    }
    pub fn set_registry_broken(&mut self, b: bool) {
        self.chain
            .contract_update(Signer::with_one_key(), admin(), Address::Account(admin()), energy(), UpdateContractPayload {
                address: self.registry,
                receive_name: OwnedReceiveName::new_unchecked("mock_cis8004.set_broken".into()),
                message: OwnedParameter::from_serial(&b).unwrap(),
                amount: Amount::zero(),
            })
            .unwrap();
    }
    pub fn new_instance(&mut self, book: ContractAddress) -> ContractAddress {
        self.new_instance_net(book, NET)
    }
    pub fn new_instance_net(&mut self, book: ContractAddress, network_id: [u8; 32]) -> ContractAddress {
        self.chain
            .contract_init(Signer::with_one_key(), admin(), energy(), InitContractPayload {
                mod_ref: self.vref,
                init_name: OwnedContractName::new_unchecked("init_cpqr_v1_1".into()),
                param: OwnedParameter::from_serial(&InitParam { network_id, book, cis8004: self.registry }).unwrap(),
                amount: Amount::zero(),
            })
            .unwrap()
            .contract_address
    }
    pub fn call_at(&mut self, vault: ContractAddress, sender: Address, invoker: AccountAddress, ep: &str, param: OwnedParameter, amount: Amount) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.chain.contract_update(Signer::with_one_key(), invoker, sender, energy(), UpdateContractPayload {
            address: vault,
            receive_name: OwnedReceiveName::new_unchecked(format!("cpqr_v1_1.{ep}")),
            message: param,
            amount,
        })
    }
    pub fn call(&mut self, sender: AccountAddress, ep: &str, param: OwnedParameter, amount: Amount) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        let v = self.vault;
        self.call_at(v, Address::Account(sender), sender, ep, param, amount)
    }
    pub fn send<P: Serial>(&mut self, sender: AccountAddress, ep: &str, p: &P) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.call(sender, ep, OwnedParameter::from_serial(p).unwrap(), Amount::zero())
    }
    pub fn call_raw(&mut self, sender: AccountAddress, ep: &str, bytes: Vec<u8>) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.call(sender, ep, OwnedParameter::try_from(bytes).unwrap(), Amount::zero())
    }
    pub fn bind(&mut self, seller: AccountAddress, agent: u64, payee: AccountAddress) {
        self.book_call(seller, "propose_payee", OwnedParameter::from_serial(&V3Propose { payee, agent_token: agent, identity: identity() }).unwrap()).unwrap();
        let v = self.payee_version(seller, payee);
        self.book_call(payee, "accept_payee", OwnedParameter::from_serial(&V3Accept { seller, version: v, proof_anchor: ANCHOR }).unwrap()).unwrap();
    }
    pub fn mature(&mut self) { self.tick(COOL_SECS * 1000 + 1000); }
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
    pub fn tick(&mut self, ms: u64) { self.chain.tick_block_time(Duration::from_millis(ms)).unwrap(); }
    pub fn now(&self) -> Timestamp { Timestamp::from_timestamp_millis(self.chain.block_time().timestamp_millis()) }
    pub fn view<T: Deserial>(&self, ep: &str, param: OwnedParameter) -> T {
        self.chain
            .contract_invoke(admin(), Address::Account(admin()), energy(), UpdateContractPayload {
                address: self.vault,
                receive_name: OwnedReceiveName::new_unchecked(format!("cpqr_v1_1.{ep}")),
                message: param,
                amount: Amount::zero(),
            })
            .unwrap()
            .parse_return_value()
            .unwrap()
    }
    pub fn register(&mut self, who: AccountAddress, t: &Tree, next: &Tree) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        let p = register_param(self.vault, who, t, next);
        self.send(who, "register_pq_key", &p)
    }
    pub fn key(&self, who: AccountAddress) -> Option<PqKey> { self.view("get_key", OwnedParameter::from_serial(&who).unwrap()) }
    pub fn mandate(&self, id: u64) -> Option<Mandate> { self.view("get_mandate", OwnedParameter::from_serial(&id).unwrap()) }
    pub fn info(&self) -> MandateView { self.view("view", OwnedParameter::empty()) }
    pub fn balance(&self, a: AccountAddress) -> Amount { self.chain.account_balance_available(a).unwrap() }
    pub fn vault_balance(&self) -> Amount { self.chain.contract_balance(self.vault).unwrap() }

    pub fn terms(&self, max: u64, cap: u64, ttl_ms: u64) -> MandateTerms {
        MandateTerms {
            agent: agent(),
            agent_token: AI_AGENT_TOKEN,
            max_total: Amount::from_micro_ccd(max),
            per_payment_cap: Amount::from_micro_ccd(cap),
            expiry: Timestamp::from_timestamp_millis(self.now().timestamp_millis() + ttl_ms),
            allow: vec![(seller(), payee())],
        }
    }
    pub fn mandate_param(&self, t: &Tree, leaf: u32, terms: MandateTerms) -> SetMandateParam {
        let k = self.key(owner()).unwrap();
        let core = mandate_core(&Sha, &NET, self.vault, &owner(), &terms);
        let d = mandate_digest(&Sha, &core, &k.key.root, leaf, &MLDSA);
        SetMandateParam { owner: owner(), terms, mldsa_hash: MLDSA, auth: t.sign(leaf, &d) }
    }
    pub fn intent(&self, id: u64, rail: u8, seller: AccountAddress, payee: AccountAddress, micro: u64) -> Intent {
        let nonce = self.mandate(id).map(|m| m.nonce).unwrap_or(0);
        Intent { mandate_id: id, nonce, rail, seller, payee, amount: Amount::from_micro_ccd(micro), reference: [0x42; 32] }
    }
    pub fn check(&self, i: &Intent) -> Verdict { self.view("check", OwnedParameter::from_serial(i).unwrap()) }
    pub fn authorize(&mut self, sender: AccountAddress, i: &Intent) -> Result<ContractInvokeSuccess, ContractInvokeError> { self.send(sender, "authorize", i) }
    pub fn auth_verdict(&mut self, sender: AccountAddress, i: &Intent) -> Verdict { self.authorize(sender, i).unwrap().parse_return_value().unwrap() }
    /// CCD rail: the agent pays from its own account through the contract.
    pub fn pay(&mut self, sender: AccountAddress, i: &Intent) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.call(sender, "pay", OwnedParameter::from_serial(i).unwrap(), i.amount)
    }
    /// Pay `micro` to (seller, payee) on the CCD rail with the current nonce.
    pub fn pay_now(&mut self, id: u64, seller: AccountAddress, payee: AccountAddress, micro: u64) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        let i = self.intent(id, RAIL_CCD, seller, payee, micro);
        self.pay(agent(), &i)
    }
    pub fn set(&mut self, t: &Tree, leaf: u32, terms: MandateTerms) -> u64 {
        let mp = self.mandate_param(t, leaf, terms);
        let r: Option<u64> = self.send(owner(), "set_mandate", &mp).unwrap().parse_return_value().unwrap();
        r.expect("mandate refused")
    }
    /// Standard world: owner has tree `t` (height h) with next key committed,
    /// payee bound to seller (and payee_b to seller_b), matured, owner acked Match for both.
    pub fn standard(h: u8) -> (Env, Tree, Tree) {
        let mut e = Env::new();
        let t = Tree::new(1, h);
        let next = Tree::new(2, h);
        e.register(owner(), &t, &next).unwrap();
        e.bind(seller(), AGENT_SELLER, payee());
        e.bind(seller_b(), AGENT_SELLER_B, payee_b());
        e.mature();
        e.ack(owner(), seller(), payee(), 0).unwrap();
        e.ack(owner(), seller_b(), payee_b(), 0).unwrap();
        (e, t, next)
    }
}

pub fn reject_code(r: Result<ContractInvokeSuccess, ContractInvokeError>) -> i32 {
    let e = r.expect_err("expected a rejection");
    match e.kind {
        ContractInvokeErrorKind::ExecutionError { failure_kind: InvokeFailure::ContractReject { code, .. } } => code,
        other => panic!("not a contract reject: {other:?}"),
    }
}

impl Env {
    /// Lock `micro` under the sender's key in the reference vault.
    pub fn lock(&mut self, who: AccountAddress, micro: u64, r: [u8; 32]) -> u64 {
        self.call(who, "lock", OwnedParameter::from_serial(&LockParam { payable_ref: r }).unwrap(), Amount::from_micro_ccd(micro)).unwrap().parse_return_value().unwrap()
    }
    pub fn lock_info(&self, id: u64) -> Option<Lock> { self.view("get_lock", OwnedParameter::from_serial(&id).unwrap()) }
    /// Owner's signature over a release, for instance `at` bound to network `net`.
    pub fn release_param_at(&self, net: &[u8; 32], at: ContractAddress, t: &Tree, leaf: u32, lock_id: u64, seller: AccountAddress, payee: AccountAddress, amount: u64, r: [u8; 32]) -> ReleaseParam {
        let root = t.root();
        let d = release_digest(&Sha, net, at, &owner(), &root, leaf, lock_id, &seller, &payee, Amount::from_micro_ccd(amount), &r);
        ReleaseParam { lock_id, seller, payee, auth: t.sign(leaf, &d) }
    }
    pub fn release_param(&self, t: &Tree, leaf: u32, lock_id: u64, seller: AccountAddress, payee: AccountAddress) -> ReleaseParam {
        let l = self.lock_info(lock_id).unwrap();
        self.release_param_at(&NET, self.vault, t, leaf, lock_id, seller, payee, l.amount.micro_ccd, l.payable_ref)
    }
    pub fn outcome(&mut self, sender: AccountAddress, ep: &str, p: &ReleaseParam) -> AttemptOutcome {
        self.send(sender, ep, p).unwrap().parse_return_value().unwrap()
    }
}
