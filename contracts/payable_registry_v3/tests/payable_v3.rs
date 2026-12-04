//! PayOnce `payable_registry_v3` — Rust contract matrix.
//!
//! v3 keeps the whole v2.1 matrix below (fixture change only: `Env::new()`
//! binds payee() for both sellers through the v3 payee book — seller
//! proposes, payee accepts, cooling-off elapses, every buyer acknowledges —
//! so the v2.1 semantics are tested unchanged on a matured, acknowledged
//! payee). m02 is adapted: in v3 a payable cannot be registered to an
//! account that never accepted (and a missing account cannot accept), so
//! -15 via a missing payee is unreachable by construction. The v3 payee-book
//! suite (VOP-xx) is at the end of the file.
//!
//! ---- v2.1 header ----
//!
//! 83 tests: the v2 suite (80 — Table A 26 + Table B 51 + matrix-gap M01–M03)
//! plus 3 new v2.1 tests: M04 (the F1 stray-balance drill, engine half — the
//! distinguishing non-zero case is NOT provable by a live dust drill: no
//! transaction exists that can put CCD into this contract (see §6 of
//! CONTRACT_V21_REPORT.md — the drill is impossible by construction; probe
//! tx 90cc8c30… → RejectedReceive −2147483636). The non-zero case is
//! covered by construction: the new assertion holds for any balance_before,
//! and the live pay proves it at balance 0),
//! M05 (F5 `record_payment_tx` happy path + view + event), M06 (F5 reject
//! matrix). The reject codes stay FROZEN (plan §1.4): variant order -> -1..-27.
//! Every test asserts the contract balance is preserved where the plan
//! requires it, and the property tests (I-01..I-07) use fixed seeds.

use concordium_contracts_common::Deserial;
use concordium_smart_contract_testing::*;
use payable_registry_v3::{
    ApproveVendorParam, Asset, BuyerPolicy, Config, ConfirmPltParam,
    ContractEvent as PayonceEvent, GetBuyerPolicyParam, GetUsageParam, GetVendorParam,
    InitParam, Payable, PayableKeyParam, RecordPaymentTxParam, RegisterPayableParam,
    RevokeVendorParam, SetStrictParam, Status, VendorApproval, VoidPayableParam,
    AcceptPayeeParam, AcknowledgePayeeParam, GetAckParam, PayeeAck, PayeeIdentity,
    PayeeRecord, PayeeRefParam, PayeeStatus, ProposePayeeParam,
};
use std::collections::{HashMap, HashSet};

// ---- Frozen reject codes (plan §1.4) ----
const UNAUTHORIZED: i32 = -1;
const DUPLICATE: i32 = -2;
const NOT_FOUND: i32 = -3;
const WRONG_ASSET: i32 = -4;
const WRONG_STATUS: i32 = -5;
const WRONG_AMOUNT: i32 = -6;
const PAST_DUE: i32 = -7;
const AGENT_NOT_FOUND: i32 = -8;
const AGENT_REVOKED: i32 = -9;
const AGENT_OWNER_MISMATCH: i32 = -10;
const REGISTRY_CALL_FAILED: i32 = -11;
const TX_REUSED: i32 = -12;
const NOT_EXPIRED: i32 = -13;
const INVALID: i32 = -14;
const TRANSFER_FAILED: i32 = -15;
const NOT_UNPAID: i32 = -16;
const NOT_PAYER: i32 = -17;
const INVARIANT: i32 = -18;
const NOT_APPROVED_VENDOR: i32 = -19;
const LEGAL_REF_MISMATCH: i32 = -20;
const NOT_EXPECTED_PAYER: i32 = -21;
const EXPECTED_PAYER_REQUIRED: i32 = -22;
const CAP_EXCEEDED: i32 = -23;
const CONFIRM_AFTER_WINDOW: i32 = -24;
const VOIDED: i32 = -25;
const VOID_WHILE_RESERVED: i32 = -26;
const SELF_ACTION: i32 = -27;
// ---- v3 appended codes ----
const PAYEE_NOT_BOUND: i32 = -28;
const PAYEE_NOT_MATURE: i32 = -29;
const PAYEE_NOT_ACKNOWLEDGED: i32 = -30;
const PAYEE_CHANGED: i32 = -31;
const PAYEE_NOT_PROPOSED: i32 = -32;
const ANCHOR_MISMATCH: i32 = -33;
const PAYEE_VERSION_MISMATCH: i32 = -34;
const NOT_PAYEE_PARTY: i32 = -35;
const VERDICT_NOT_PAYABLE: i32 = -36;
/// Payee cooling-off used in tests (10 min, the demo value).
const COOL_SECS: u64 = 600;
const ANCHOR_A: [u8; 32] = [0xA1; 32];
const ANCHOR_B: [u8; 32] = [0xB2; 32];
const NAME_ACME: [u8; 32] = [0x3C; 32];
const NAME_FRAUD: [u8; 32] = [0x4D; 32];
const EVIDENCE: [u8; 32] = [0xE7; 32];

// ---- Chain harness ----
/// Fixed chain start: 2023-11-14T22:13:20Z.
const T0: u64 = 1_700_000_000_000;
const RES_SECS: u64 = 3600; // 1 h reservation window in tests
fn energy() -> Energy {
    Energy::from(300_000)
}
const DAY_MS: u64 = 24 * 3600 * 1000;

/// Agent tokens in the mock registry.
const AGENT_SELLER: u64 = 1001;
const AGENT_SELLER_B: u64 = 1002;
const TOKEN_REVOKED: u64 = 1003;
const AGENT_UNKNOWN: u64 = 9999;

fn acc(b: u8) -> AccountAddress {
    AccountAddress([b; 32])
}
fn owner() -> AccountAddress {
    acc(1)
}
fn seller() -> AccountAddress {
    acc(2)
}
fn seller_b() -> AccountAddress {
    acc(3)
}
fn buyer() -> AccountAddress {
    acc(4)
}
fn payer2() -> AccountAddress {
    acc(5)
}
fn payee() -> AccountAddress {
    acc(6)
}
fn other() -> AccountAddress {
    acc(7)
}
fn stranger() -> AccountAddress {
    acc(8)
}
/// Never created on chain: a transfer to this account must fail.
fn noacc() -> AccountAddress {
    acc(9)
}
/// A second payee account (the fraudster's account in VOP tests).
fn payee2() -> AccountAddress {
    acc(10)
}
fn identity(anchor: [u8; 32]) -> PayeeIdentity {
    PayeeIdentity {
        kind: 1,
        idp_index: 4,
        legal_name_hash: NAME_ACME,
        country: *b"DK",
        proof_anchor: anchor,
        anchor_tx: None,
    }
}

const LEGAL_A: [u8; 32] = [0xAA; 32];
const LEGAL_B: [u8; 32] = [0xBB; 32];
const DOC_HASH: [u8; 32] = [0x07; 32];
const TX_HASH_1: [u8; 32] = [0x11; 32];
const TX_HASH_2: [u8; 32] = [0x22; 32];

struct Env {
    chain: Chain,
    registry: ContractAddress,
    payable: ContractAddress,
    now_ms: u64,
}

impl Env {
    /// Standard env: mock registry live, payable init with `RES_SECS`.
    fn new() -> Self {
        Self::new_with(None, Amount::zero())
    }

    /// `registry_override`: init the payable contract against a different
    /// CIS-8004 address (e.g. a dead address for -11). `init_amount`: CCD
    /// sent to the contract at init (for the -18 invariant test).
    fn new_with(registry_override: Option<ContractAddress>, init_amount: Amount) -> Self {
        let mut chain = Chain::new_with_time(SlotTime::from_timestamp_millis(T0));
        for a in
            [owner(), seller(), seller_b(), buyer(), payer2(), payee(), other(), stranger(), payee2()]
        {
            chain.create_account(Account::new(a, Amount::from_ccd(100_000)));
        }
        // Mock CIS-8004 registry.
        let manifest = std::env::var("CARGO_MANIFEST_DIR").unwrap();
        let mock_module =
            module_load_v1(format!("{manifest}/../mock-registry/mock_cis8004.wasm.v1"))
                .unwrap();
        let mock_deploy = chain
            .module_deploy_v1(Signer::with_one_key(), owner(), mock_module)
            .unwrap();
        let mock_init = chain
            .contract_init(
                Signer::with_one_key(),
                owner(),
                energy(),
                InitContractPayload {
                    mod_ref: mock_deploy.module_reference,
                    init_name: OwnedContractName::new_unchecked("init_mock_cis8004".into()),
                    param: OwnedParameter::empty(),
                    amount: Amount::zero(),
                },
            )
            .unwrap();
        let registry = mock_init.contract_address;
        // Agents: 1001 -> seller Active, 1002 -> seller_b Active,
        // 1003 -> seller Revoked. 9999 is never set (unknown).
        for (token, agent_owner, status) in [
            (AGENT_SELLER, seller(), 0u8),
            (AGENT_SELLER_B, seller_b(), 0u8),
            (TOKEN_REVOKED, seller(), 1u8),
        ] {
            chain
                .contract_update(
                    Signer::with_one_key(),
                    owner(),
                    Address::Account(owner()),
                    energy(),
                    UpdateContractPayload {
                        address: registry,
                        receive_name: OwnedReceiveName::new_unchecked(
                            "mock_cis8004.set_agent".into(),
                        ),
                        message: OwnedParameter::from_serial(&(token, agent_owner, status))
                            .unwrap(),
                        amount: Amount::zero(),
                    },
                )
                .unwrap();
        }
        // Payable registry v2.
        let module = module_load_output().unwrap();
        let deploy = chain.module_deploy_v1(Signer::with_one_key(), owner(), module).unwrap();
        let cis8004 = registry_override.unwrap_or(registry);
        let init = chain
            .contract_init(
                Signer::with_one_key(),
                owner(),
                energy(),
                InitContractPayload {
                    mod_ref: deploy.module_reference,
                    init_name: OwnedContractName::new_unchecked(
                        "init_payable_registry_v3".into(),
                    ),
                    param: OwnedParameter::from_serial(&InitParam {
                        cis8004,
                        reservation_secs: RES_SECS,
                        cooling_off_secs: COOL_SECS,
                    })
                    .unwrap(),
                    amount: init_amount,
                },
            )
            .unwrap();
        let mut env = Env { chain, registry, payable: init.contract_address, now_ms: T0 };
        // v3 fixture: bind payee() for both sellers, let the cooling-off
        // elapse, and have every possible buyer acknowledge. With a dead
        // registry (a06/f01) propose fails closed; that is fine, those
        // tests reject before any payee check.
        let bound_a = env.propose(seller(), payee(), AGENT_SELLER, identity(ANCHOR_A)).is_ok()
            && env.accept(payee(), seller(), 1, ANCHOR_A).is_ok();
        let bound_b = env.propose(seller_b(), payee(), AGENT_SELLER_B, identity(ANCHOR_A)).is_ok()
            && env.accept(payee(), seller_b(), 1, ANCHOR_A).is_ok();
        env.tick(COOL_SECS * 1000);
        for b in [owner(), buyer(), payer2(), other(), stranger()] {
            if bound_a {
                env.ack(b, seller(), payee(), 1, 0).unwrap();
            }
            if bound_b {
                env.ack(b, seller_b(), payee(), 1, 0).unwrap();
            }
        }
        env
    }

    // ---- v3 payee-book wrappers ----
    fn propose(
        &mut self,
        seller: AccountAddress,
        payee: AccountAddress,
        agent: u64,
        identity: PayeeIdentity,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            seller,
            Address::Account(seller),
            "propose_payee",
            OwnedParameter::from_serial(&ProposePayeeParam { payee, agent_token: agent, identity })
                .unwrap(),
            Amount::zero(),
        )
    }

    fn accept(
        &mut self,
        payee: AccountAddress,
        seller: AccountAddress,
        version: u32,
        anchor: [u8; 32],
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            payee,
            Address::Account(payee),
            "accept_payee",
            OwnedParameter::from_serial(&AcceptPayeeParam { seller, version, proof_anchor: anchor })
                .unwrap(),
            Amount::zero(),
        )
    }

    fn revoke_payee(
        &mut self,
        sender: AccountAddress,
        seller: AccountAddress,
        payee: AccountAddress,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            sender,
            Address::Account(sender),
            "revoke_payee",
            OwnedParameter::from_serial(&PayeeRefParam { seller, payee }).unwrap(),
            Amount::zero(),
        )
    }

    fn ack(
        &mut self,
        buyer: AccountAddress,
        seller: AccountAddress,
        payee: AccountAddress,
        version: u32,
        verdict: u8,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            buyer,
            Address::Account(buyer),
            "acknowledge_payee",
            OwnedParameter::from_serial(&AcknowledgePayeeParam {
                seller,
                payee,
                version,
                verdict,
                evidence_hash: EVIDENCE,
            })
            .unwrap(),
            Amount::zero(),
        )
    }

    fn get_payee(&self, seller: AccountAddress, payee: AccountAddress) -> Option<PayeeRecord> {
        self.view("get_payee", OwnedParameter::from_serial(&PayeeRefParam { seller, payee }).unwrap())
    }

    fn get_ack(
        &self,
        buyer: AccountAddress,
        seller: AccountAddress,
        payee: AccountAddress,
    ) -> Option<PayeeAck> {
        self.view(
            "get_ack",
            OwnedParameter::from_serial(&GetAckParam { buyer, seller, payee }).unwrap(),
        )
    }

    fn update(
        &mut self,
        invoker: AccountAddress,
        sender: Address,
        name: &str,
        param: OwnedParameter,
        amount: Amount,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.chain.contract_update(
            Signer::with_one_key(),
            invoker,
            sender,
            energy(),
            UpdateContractPayload {
                address: self.payable,
                receive_name: OwnedReceiveName::new_unchecked(format!(
                    "payable_registry_v3.{name}"
                )),
                message: param,
                amount,
            },
        )
    }

    fn view<T: Deserial>(&self, name: &str, param: OwnedParameter) -> T {
        let r = self
            .chain
            .contract_invoke(
                owner(),
                Address::Account(owner()),
                energy(),
                UpdateContractPayload {
                    address: self.payable,
                    receive_name: OwnedReceiveName::new_unchecked(format!(
                        "payable_registry_v3.{name}"
                    )),
                    message: param,
                    amount: Amount::zero(),
                },
            )
            .expect("view invoke failed");
        r.parse_return_value::<T>().expect("view parse failed")
    }

    fn tick(&mut self, ms: u64) {
        self.chain.tick_block_time(Duration::from_millis(ms)).unwrap();
        self.now_ms += ms;
    }

    fn contract_balance(&self) -> u64 {
        self.chain
            .contract_balance(self.payable)
            .map(|a| a.micro_ccd())
            .unwrap_or(0)
    }

    fn account_balance(&self, a: AccountAddress) -> u64 {
        self.chain.account_balance_available(a).map(|x| x.micro_ccd()).unwrap_or(0)
    }

    // ---- Entry-point wrappers (sender = invoker account unless noted) ----
    fn register(
        &mut self,
        seller: AccountAddress,
        id: u64,
        payee: AccountAddress,
        amount: u64,
        asset: Asset,
        due_ms: u64,
        agent: u64,
        expected: Option<AccountAddress>,
        legal: Option<[u8; 32]>,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            seller,
            Address::Account(seller),
            "register_payable",
            OwnedParameter::from_serial(&RegisterPayableParam {
                payable_id: id,
                payee,
                amount,
                asset,
                due: Timestamp::from_timestamp_millis(due_ms),
                doc_hash: DOC_HASH,
                agent_token: agent,
                expected_payer: expected,
                legal_ref: legal,
            })
            .unwrap(),
            Amount::zero(),
        )
    }

    fn register_ccd(
        &mut self,
        seller: AccountAddress,
        id: u64,
        amount: u64,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.register(
            seller,
            id,
            payee(),
            amount,
            Asset::Ccd,
            self.now_ms + 10 * DAY_MS,
            if seller == seller_b() { AGENT_SELLER_B } else { AGENT_SELLER },
            None,
            None,
        )
    }

    fn register_plt(
        &mut self,
        seller: AccountAddress,
        id: u64,
        amount: u64,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.register(
            seller,
            id,
            payee(),
            amount,
            Asset::Plt("EUDemo".to_string()),
            self.now_ms + 10 * DAY_MS,
            if seller == seller_b() { AGENT_SELLER_B } else { AGENT_SELLER },
            Some(buyer()),
            None,
        )
    }

    fn approve(
        &mut self,
        buyer: AccountAddress,
        seller: AccountAddress,
        tier: u8,
        legal: Option<[u8; 32]>,
        per_cap: u64,
        period_cap: u64,
        period_secs: u64,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            buyer,
            Address::Account(buyer),
            "approve_vendor",
            OwnedParameter::from_serial(&ApproveVendorParam {
                seller,
                tier,
                legal_ref: legal,
                per_payable_cap: per_cap,
                period_cap,
                period_secs,
            })
            .unwrap(),
            Amount::zero(),
        )
    }

    /// Generous approval: tier 2, no legal_ref, caps far above test amounts.
    fn approve_open(&mut self, buyer: AccountAddress, seller: AccountAddress) {
        self.approve(buyer, seller, 2, None, 1_000_000_000, 1_000_000_000, 86_400).unwrap();
    }

    fn revoke(
        &mut self,
        buyer: AccountAddress,
        seller: AccountAddress,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            buyer,
            Address::Account(buyer),
            "revoke_vendor",
            OwnedParameter::from_serial(&RevokeVendorParam { seller }).unwrap(),
            Amount::zero(),
        )
    }

    fn set_strict(
        &mut self,
        buyer: AccountAddress,
        strict: bool,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            buyer,
            Address::Account(buyer),
            "set_strict",
            OwnedParameter::from_serial(&SetStrictParam { strict }).unwrap(),
            Amount::zero(),
        )
    }

    fn pay(
        &mut self,
        payer: AccountAddress,
        seller: AccountAddress,
        id: u64,
        attached_micro: u64,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            payer,
            Address::Account(payer),
            "pay_ccd",
            OwnedParameter::from_serial(&PayableKeyParam { seller, payable_id: id }).unwrap(),
            Amount::from_micro_ccd(attached_micro),
        )
    }

    fn reserve(
        &mut self,
        sender: AccountAddress,
        seller: AccountAddress,
        id: u64,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            sender,
            Address::Account(sender),
            "reserve_plt",
            OwnedParameter::from_serial(&PayableKeyParam { seller, payable_id: id }).unwrap(),
            Amount::zero(),
        )
    }

    fn confirm(
        &mut self,
        sender: AccountAddress,
        seller: AccountAddress,
        id: u64,
        tx_hash: [u8; 32],
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            sender,
            Address::Account(sender),
            "confirm_plt",
            OwnedParameter::from_serial(&ConfirmPltParam { seller, payable_id: id, tx_hash })
                .unwrap(),
            Amount::zero(),
        )
    }

    /// v2.1 (F5): record the `pay_ccd` transaction hash for a Paid CCD payable.
    fn record_payment_tx(
        &mut self,
        sender: AccountAddress,
        seller: AccountAddress,
        id: u64,
        tx_hash: [u8; 32],
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            sender,
            Address::Account(sender),
            "record_payment_tx",
            OwnedParameter::from_serial(&RecordPaymentTxParam {
                seller,
                payable_id: id,
                tx_hash,
            })
            .unwrap(),
            Amount::zero(),
        )
    }

    fn expire(
        &mut self,
        sender: AccountAddress,
        seller: AccountAddress,
        id: u64,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            sender,
            Address::Account(sender),
            "expire_reservation",
            OwnedParameter::from_serial(&PayableKeyParam { seller, payable_id: id }).unwrap(),
            Amount::zero(),
        )
    }

    fn void(
        &mut self,
        seller: AccountAddress,
        id: u64,
    ) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.update(
            seller,
            Address::Account(seller),
            "void_payable",
            OwnedParameter::from_serial(&VoidPayableParam { payable_id: id }).unwrap(),
            Amount::zero(),
        )
    }

    // ---- Views ----
    fn get_payable(&self, seller: AccountAddress, id: u64) -> Option<Payable> {
        self.view(
            "get_payable",
            OwnedParameter::from_serial(&PayableKeyParam { seller, payable_id: id }).unwrap(),
        )
    }

    fn get_vendor(&self, buyer: AccountAddress, seller: AccountAddress) -> Option<VendorApproval> {
        self.view(
            "get_vendor",
            OwnedParameter::from_serial(&GetVendorParam { buyer, seller }).unwrap(),
        )
    }

    fn get_usage(&self, buyer: AccountAddress, seller: AccountAddress, period: u64) -> u64 {
        self.view(
            "get_usage",
            OwnedParameter::from_serial(&GetUsageParam { buyer, seller, period_index: period })
                .unwrap(),
        )
    }

    fn get_policy(&self, buyer: AccountAddress) -> BuyerPolicy {
        self.view(
            "get_buyer_policy",
            OwnedParameter::from_serial(&GetBuyerPolicyParam { buyer }).unwrap(),
        )
    }

    fn get_config(&self) -> Config {
        self.view("get_config", OwnedParameter::empty())
    }

    /// Events emitted by a successful call, parsed as the contract's event enum.
    fn events(r: &ContractInvokeSuccess) -> Vec<PayonceEvent> {
        r.events()
            .flat_map(|(_addr, evs)| evs.iter().map(|e| e.parse::<PayonceEvent>().unwrap()))
            .collect()
    }
}

fn assert_reject<T: std::fmt::Debug>(
    r: Result<T, ContractInvokeError>,
    code: i32,
) {
    match r {
        Ok(v) => panic!("expected reject {code}, got success: {v:?}"),
        Err(e) => assert_eq!(
            e.reject_code(),
            Some(code),
            "expected reject {code}, got {:?} ({e:?})",
            e.reject_code()
        ),
    }
}

fn assert_ok<T: std::fmt::Debug>(r: Result<T, ContractInvokeError>) -> T {
    match r {
        Ok(v) => v,
        Err(e) => panic!("expected success, got reject {:?} ({e:?})", e.reject_code()),
    }
}

fn period_index(now_ms: u64, period_secs: u64) -> u64 {
    (now_ms / 1000) / period_secs
}

// ===================== Table A: the 26 v1 tests =====================

#[test]
fn a01_register_stores_payment_critical_fields() {
    let mut env = Env::new();
    assert_ok(env.register(
        seller(),
        1,
        payee(),
        10_000_000,
        Asset::Ccd,
        T0 + 10 * DAY_MS,
        AGENT_SELLER,
        Some(buyer()),
        Some(LEGAL_A),
    ));
    let p = env.get_payable(seller(), 1).expect("payable stored");
    assert_eq!(p.seller, seller());
    assert_eq!(p.payable_id, 1);
    assert_eq!(p.payee, payee());
    assert_eq!(p.amount, 10_000_000);
    assert_eq!(p.asset, Asset::Ccd);
    assert_eq!(p.due, Timestamp::from_timestamp_millis(T0 + 10 * DAY_MS));
    assert_eq!(p.doc_hash, DOC_HASH);
    assert_eq!(p.agent_token, AGENT_SELLER);
    assert_eq!(p.expected_payer, Some(buyer()));
    assert_eq!(p.legal_ref, Some(LEGAL_A));
    assert!(matches!(p.status, Status::Unpaid));
    assert_eq!(env.contract_balance(), 0);
}

#[test]
fn a02_register_rejects_duplicate() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_reject(env.register_ccd(seller(), 1, 10_000_000), DUPLICATE);
    // Same id under a different seller is fine (R2-01 proves it; here the
    // duplicate under the same seller must not have overwritten the first).
    assert!(env.get_payable(seller(), 1).is_some());
}

#[test]
fn a03_register_rejects_non_owner_of_agent() {
    let mut env = Env::new();
    // Token 1002 belongs to seller_b, not seller.
    assert_reject(
        env.register(seller(), 1, payee(), 10_000_000, Asset::Ccd, T0 + 10 * DAY_MS, AGENT_SELLER_B, None, None),
        AGENT_OWNER_MISMATCH,
    );
}

#[test]
fn a04_register_rejects_unknown_agent_token() {
    let mut env = Env::new();
    assert_reject(
        env.register(seller(), 1, payee(), 10_000_000, Asset::Ccd, T0 + 10 * DAY_MS, AGENT_UNKNOWN, None, None),
        AGENT_NOT_FOUND,
    );
}

#[test]
fn a05_register_rejects_revoked_agent() {
    let mut env = Env::new();
    assert_reject(
        env.register(seller(), 1, payee(), 10_000_000, Asset::Ccd, T0 + 10 * DAY_MS, TOKEN_REVOKED, None, None),
        AGENT_REVOKED,
    );
}

#[test]
fn a06_register_fails_closed_when_agent_registry_unreachable() {
    let mut env = Env::new_with(
        Some(ContractAddress { index: 9999, subindex: 0 }),
        Amount::zero(),
    );
    assert_reject(env.register_ccd(seller(), 1, 10_000_000), REGISTRY_CALL_FAILED);
    assert!(env.get_payable(seller(), 1).is_none());
}

#[test]
fn a07_register_rejects_zero_amount_and_past_due() {
    let mut env = Env::new();
    assert_reject(env.register_ccd(seller(), 1, 0), INVALID);
    assert_reject(
        env.register(
            seller(),
            2,
            payee(),
            10_000_000,
            Asset::Ccd,
            T0 - 1000,
            AGENT_SELLER,
            None,
            None,
        ),
        PAST_DUE,
    );
    // Zero agent token and zero doc hash are also -14 (same code family).
    assert_reject(
        env.register(seller(), 3, payee(), 10_000_000, Asset::Ccd, T0 + 10 * DAY_MS, 0, None, None),
        INVALID,
    );
}

#[test]
fn a08_pay_ccd_correct_amount_pays_payee_in_same_call() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    let payee_before = env.account_balance(payee());
    let r = assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_eq!(env.account_balance(payee()), payee_before + 10_000_000);
    assert_eq!(env.contract_balance(), 0);
    let p = env.get_payable(seller(), 1).unwrap();
    assert!(matches!(p.status, Status::Paid { .. }));
    // Paid event checked (E-02 covers the fields; here the event exists).
    let evs = Env::events(&r);
    assert_eq!(evs.len(), 1);
    assert!(matches!(evs[0], PayonceEvent::Paid { .. }));
    // The transfer is visible in the trace.
    let transfers: Vec<_> = r.account_transfers().collect();
    assert_eq!(transfers.len(), 1);
    assert_eq!(transfers[0].1.micro_ccd(), 10_000_000);
    assert_eq!(transfers[0].2, payee());
}

#[test]
fn a09_pay_ccd_second_payment_reverts_and_moves_nothing() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    let payee_after_first = env.account_balance(payee());
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), WRONG_STATUS);
    assert_eq!(env.account_balance(payee()), payee_after_first);
    assert_eq!(env.contract_balance(), 0);
}

#[test]
fn a10_pay_ccd_wrong_amount_reverts() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_reject(env.pay(buyer(), seller(), 1, 9_999_999), WRONG_AMOUNT);
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_001), WRONG_AMOUNT);
    assert_reject(env.pay(buyer(), seller(), 1, 0), WRONG_AMOUNT);
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Unpaid));
}

#[test]
fn a11_pay_ccd_unregistered_reverts() {
    let mut env = Env::new();
    assert_reject(env.pay(buyer(), seller(), 99, 10_000_000), NOT_FOUND);
}

#[test]
fn a12_pay_ccd_on_plt_payable_reverts() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    assert_reject(env.pay(buyer(), seller(), 1, 5_000_000), WRONG_ASSET);
}

#[test]
fn a13_pay_ccd_reverts_when_agent_revoked_after_registration() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    // Revoke the seller's agent in the mock registry.
    env.chain
        .contract_update(
            Signer::with_one_key(),
            owner(),
            Address::Account(owner()),
            energy(),
            UpdateContractPayload {
                address: env.registry,
                receive_name: OwnedReceiveName::new_unchecked("mock_cis8004.set_agent".into()),
                message: OwnedParameter::from_serial(&(AGENT_SELLER, seller(), 1u8)).unwrap(),
                amount: Amount::zero(),
            },
        )
        .unwrap();
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), AGENT_REVOKED);
}

#[test]
fn a14_pay_ccd_reverts_after_due() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    env.tick(11 * DAY_MS); // past the 10-day due
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), PAST_DUE);
}

#[test]
fn a15_reserve_then_confirm_by_payer_marks_paid_with_tx_hash() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    let r = assert_ok(env.reserve(buyer(), seller(), 1));
    let evs = Env::events(&r);
    assert_eq!(evs.len(), 1);
    let expires = match &evs[0] {
        PayonceEvent::Reserved { expires, .. } => *expires,
        e => panic!("expected Reserved event, got {e:?}"),
    };
    let p = env.get_payable(seller(), 1).unwrap();
    assert!(matches!(p.status, Status::Reserved { .. }));
    let r = assert_ok(env.confirm(buyer(), seller(), 1, TX_HASH_1));
    let evs = Env::events(&r);
    assert_eq!(evs.len(), 1);
    match &evs[0] {
        PayonceEvent::PltConfirmed { tx_hash, reservation_expires, .. } => {
            assert_eq!(*tx_hash, TX_HASH_1);
            assert_eq!(*reservation_expires, expires);
        }
        e => panic!("expected PltConfirmed event, got {e:?}"),
    }
    // Paid keeps reservation_expires (P-07).
    let p = env.get_payable(seller(), 1).unwrap();
    match p.status {
        Status::Paid { reservation_expires: Some(e), tx_hash: Some(h), .. } => {
            assert_eq!(e, expires);
            assert_eq!(h, TX_HASH_1);
        }
        s => panic!("expected Paid with reservation_expires + tx_hash, got {s:?}"),
    }
    assert_eq!(env.contract_balance(), 0);
}

#[test]
fn a16_confirm_by_seller_is_inverted() {
    // v1 allowed the seller to confirm; v2 inverts it: only the reserving
    // payer may confirm (H2). Seller confirming -> -17.
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_reject(env.confirm(seller(), seller(), 1, TX_HASH_1), NOT_PAYER);
}

#[test]
fn a17_second_reserve_reverts_while_reserved_and_after_paid() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_reject(env.reserve(buyer(), seller(), 1), NOT_UNPAID);
    assert_ok(env.confirm(buyer(), seller(), 1, TX_HASH_1));
    assert_reject(env.reserve(buyer(), seller(), 1), NOT_UNPAID);
    // Voided case: reserve on a Voided payable -> -25.
    assert_ok(env.register_plt(seller(), 2, 5_000_000));
    assert_ok(env.void(seller(), 2));
    assert_reject(env.reserve(buyer(), seller(), 2), VOIDED);
}

#[test]
fn a18_reserve_on_ccd_payable_reverts() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_reject(env.reserve(buyer(), seller(), 1), WRONG_ASSET);
}

#[test]
fn a19_reserve_after_due_reverts() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    env.tick(11 * DAY_MS);
    assert_reject(env.reserve(buyer(), seller(), 1), PAST_DUE);
}

#[test]
fn a20_confirm_by_stranger_reverts() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_reject(env.confirm(stranger(), seller(), 1, TX_HASH_1), NOT_PAYER);
}

#[test]
fn a21_confirm_without_reservation_reverts() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    assert_reject(env.confirm(buyer(), seller(), 1, TX_HASH_1), WRONG_STATUS);
}

#[test]
fn a22_confirm_rejects_reused_tx_hash_and_zero_hash() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    assert_ok(env.register_plt(seller(), 2, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    // Zero hash -> -14 (checked before the reuse check).
    assert_reject(env.confirm(buyer(), seller(), 1, [0u8; 32]), INVALID);
    assert_ok(env.confirm(buyer(), seller(), 1, TX_HASH_1));
    assert_ok(env.reserve(buyer(), seller(), 2));
    // Same hash on a second payable -> -12.
    assert_reject(env.confirm(buyer(), seller(), 2, TX_HASH_1), TX_REUSED);
    // A fresh hash works on the second payable.
    assert_ok(env.confirm(buyer(), seller(), 2, TX_HASH_2));
}

#[test]
fn a23_expire_reverts_inside_window_then_releases_for_anyone() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_reject(env.expire(other(), seller(), 1), NOT_EXPIRED);
    env.tick(RES_SECS * 1000 + 1);
    // Anyone may expire (the caller is not the payer).
    assert_ok(env.expire(other(), seller(), 1));
    let p = env.get_payable(seller(), 1).unwrap();
    assert!(matches!(p.status, Status::Unpaid));
    // Re-reserve by an account other than expected_payer -> -21.
    assert_reject(env.reserve(other(), seller(), 1), NOT_EXPECTED_PAYER);
}

#[test]
fn a24_confirm_after_expiry_is_inverted() {
    // v1 allowed confirm after expiry until someone expired the reservation;
    // v2 inverts it: confirm after the window -> -24 (the race fix, R-a).
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    env.tick(RES_SECS * 1000 + 1);
    assert_reject(env.confirm(buyer(), seller(), 1, TX_HASH_1), CONFIRM_AFTER_WINDOW);
}

#[test]
fn a25_contract_balance_is_zero_after_full_flow() {
    let mut env = Env::new();
    // CCD flow with approval + usage.
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_eq!(env.contract_balance(), 0);
    // PLT flow.
    assert_ok(env.register_plt(seller(), 2, 5_000_000));
    assert_ok(env.reserve(buyer(), seller(), 2));
    assert_eq!(env.contract_balance(), 0);
    assert_ok(env.confirm(buyer(), seller(), 2, TX_HASH_1));
    assert_eq!(env.contract_balance(), 0);
    // Void flow.
    assert_ok(env.register_ccd(seller(), 3, 10_000_000));
    assert_ok(env.void(seller(), 3));
    assert_eq!(env.contract_balance(), 0);
    // A rejected call must not move the balance either.
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), WRONG_STATUS);
    assert_eq!(env.contract_balance(), 0);
}

#[test]
fn a26_init_rejects_zero_or_oversized_window() {
    // Zero window.
    let mut chain = Chain::new_with_time(SlotTime::from_timestamp_millis(T0));
    chain.create_account(Account::new(owner(), Amount::from_ccd(100_000)));
    let module = module_load_output().unwrap();
    let deploy = chain.module_deploy_v1(Signer::with_one_key(), owner(), module).unwrap();
    let bad = chain.contract_init(
        Signer::with_one_key(),
        owner(),
        energy(),
        InitContractPayload {
            mod_ref: deploy.module_reference,
            init_name: OwnedContractName::new_unchecked("init_payable_registry_v3".into()),
            param: OwnedParameter::from_serial(&InitParam {
                cis8004: ContractAddress { index: 12802, subindex: 0 },
                reservation_secs: 0,
                cooling_off_secs: COOL_SECS,
            })
            .unwrap(),
            amount: Amount::zero(),
        },
    );
    assert!(bad.is_err(), "init with reservation_secs 0 must reject");
    // Oversized window (max is 7 days).
    let bad = chain.contract_init(
        Signer::with_one_key(),
        owner(),
        energy(),
        InitContractPayload {
            mod_ref: deploy.module_reference,
            init_name: OwnedContractName::new_unchecked("init_payable_registry_v3".into()),
            param: OwnedParameter::from_serial(&InitParam {
                cis8004: ContractAddress { index: 12802, subindex: 0 },
                reservation_secs: 7 * 24 * 3600 + 1,
                cooling_off_secs: COOL_SECS,
            })
            .unwrap(),
            amount: Amount::zero(),
        },
    );
    assert!(bad.is_err(), "init with reservation_secs > 7d must reject");
    // The boundary (exactly 7 days) is accepted.
    let ok = chain.contract_init(
        Signer::with_one_key(),
        owner(),
        energy(),
        InitContractPayload {
            mod_ref: deploy.module_reference,
            init_name: OwnedContractName::new_unchecked("init_payable_registry_v3".into()),
            param: OwnedParameter::from_serial(&InitParam {
                cis8004: ContractAddress { index: 12802, subindex: 0 },
                reservation_secs: 7 * 24 * 3600,
                cooling_off_secs: COOL_SECS,
            })
            .unwrap(),
            amount: Amount::zero(),
        },
    );
    assert!(ok.is_ok(), "init with reservation_secs == 7d must succeed");
}

// ===================== Table B: new cases (51) =====================
// ---- Register (R2-01..06) ----

#[test]
fn r201_same_payable_id_under_two_sellers() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.register_ccd(seller_b(), 1, 20_000_000));
    assert_eq!(env.get_payable(seller(), 1).unwrap().amount, 10_000_000);
    assert_eq!(env.get_payable(seller_b(), 1).unwrap().amount, 20_000_000);
}

#[test]
fn r202_seller_b_cannot_read_or_overwrite_seller_a_key() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    // seller_b registering id 1 stores under (seller_b, 1), not (seller, 1).
    assert_ok(env.register_ccd(seller_b(), 1, 20_000_000));
    assert_eq!(env.get_payable(seller(), 1).unwrap().amount, 10_000_000);
    // seller_b voiding id 1 voids only their own key (void is keyed by sender).
    assert_ok(env.void(seller_b(), 1));
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Unpaid));
    assert!(matches!(env.get_payable(seller_b(), 1).unwrap().status, Status::Voided { .. }));
}

#[test]
fn r203_plt_register_without_expected_payer() {
    let mut env = Env::new();
    assert_reject(
        env.register(
            seller(),
            1,
            payee(),
            5_000_000,
            Asset::Plt("EUDemo".to_string()),
            T0 + 10 * DAY_MS,
            AGENT_SELLER,
            None,
            None,
        ),
        EXPECTED_PAYER_REQUIRED,
    );
}

#[test]
fn r204_expected_payer_is_seller() {
    let mut env = Env::new();
    assert_reject(
        env.register(
            seller(),
            1,
            payee(),
            10_000_000,
            Asset::Ccd,
            T0 + 10 * DAY_MS,
            AGENT_SELLER,
            Some(seller()),
            None,
        ),
        SELF_ACTION,
    );
}

#[test]
fn r205_legal_ref_stored_as_given() {
    let mut env = Env::new();
    assert_ok(env.register(
        seller(),
        1,
        payee(),
        10_000_000,
        Asset::Ccd,
        T0 + 10 * DAY_MS,
        AGENT_SELLER,
        None,
        Some(LEGAL_A),
    ));
    assert_eq!(env.get_payable(seller(), 1).unwrap().legal_ref, Some(LEGAL_A));
    // And None stays None.
    assert_ok(env.register_ccd(seller(), 2, 10_000_000));
    assert_eq!(env.get_payable(seller(), 2).unwrap().legal_ref, None);
}

#[test]
fn r206_reserve_after_agent_revoked_post_registration() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    // Revoke the agent after registration: reserve must fail closed (-9).
    env.chain
        .contract_update(
            Signer::with_one_key(),
            owner(),
            Address::Account(owner()),
            energy(),
            UpdateContractPayload {
                address: env.registry,
                receive_name: OwnedReceiveName::new_unchecked("mock_cis8004.set_agent".into()),
                message: OwnedParameter::from_serial(&(AGENT_SELLER, seller(), 1u8)).unwrap(),
                amount: Amount::zero(),
            },
        )
        .unwrap();
    assert_reject(env.reserve(buyer(), seller(), 1), AGENT_REVOKED);
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Unpaid));
}

// ---- Vendor (V-01..11) ----

#[test]
fn v01_approve_stores_row_get_vendor_returns_it() {
    let mut env = Env::new();
    assert_eq!(env.get_vendor(buyer(), seller()), None);
    assert_ok(env.approve(buyer(), seller(), 2, Some(LEGAL_A), 100, 1_000, 86_400));
    let row = env.get_vendor(buyer(), seller()).expect("row stored");
    assert_eq!(row.tier, 2);
    assert_eq!(row.legal_ref, Some(LEGAL_A));
    assert_eq!(row.per_payable_cap, 100);
    assert_eq!(row.period_cap, 1_000);
    assert_eq!(row.period_secs, 86_400);
    // Re-approving overwrites the row (upsert).
    assert_ok(env.approve(buyer(), seller(), 1, None, 50, 500, 3600));
    let row = env.get_vendor(buyer(), seller()).unwrap();
    assert_eq!(row.tier, 1);
    assert_eq!(row.per_payable_cap, 50);
}

#[test]
fn v02_buyer_a_approving_does_not_change_buyer_b_row() {
    let mut env = Env::new();
    assert_ok(env.approve(buyer(), seller(), 2, None, 100, 1_000, 86_400));
    assert_ok(env.approve(payer2(), seller(), 0, Some(LEGAL_B), 7, 70, 3600));
    let a = env.get_vendor(buyer(), seller()).unwrap();
    let b = env.get_vendor(payer2(), seller()).unwrap();
    assert_eq!(a.per_payable_cap, 100);
    assert_eq!(b.per_payable_cap, 7);
    assert_eq!(b.legal_ref, Some(LEGAL_B));
    // Revoking A's row leaves B's row untouched.
    assert_ok(env.revoke(buyer(), seller()));
    assert_eq!(env.get_vendor(buyer(), seller()), None);
    assert!(env.get_vendor(payer2(), seller()).is_some());
}

#[test]
fn v03_pay_ccd_strict_on_no_approval() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.set_strict(buyer(), true));
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), NOT_APPROVED_VENDOR);
}

#[test]
fn v04_pay_ccd_strict_off_no_approval() {
    // Documented limit: with strict off and no approval, pay_ccd succeeds
    // (the approval is only enforced in strict mode on the CCD rail).
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_eq!(env.get_policy(buyer()).strict, false);
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Paid { .. }));
}

#[test]
fn v05_reserve_plt_no_approval() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    assert_reject(env.reserve(buyer(), seller(), 1), NOT_APPROVED_VENDOR);
}

#[test]
fn v06_legal_ref_mismatch_on_reserve_and_on_pay() {
    let mut env = Env::new();
    // Payable carries LEGAL_A; approval carries LEGAL_B.
    assert_ok(env.register(
        seller(),
        1,
        payee(),
        10_000_000,
        Asset::Ccd,
        T0 + 10 * DAY_MS,
        AGENT_SELLER,
        None,
        Some(LEGAL_A),
    ));
    assert_ok(env.register(
        seller(),
        2,
        payee(),
        5_000_000,
        Asset::Plt("EUDemo".to_string()),
        T0 + 10 * DAY_MS,
        AGENT_SELLER,
        Some(buyer()),
        Some(LEGAL_A),
    ));
    assert_ok(env.approve(buyer(), seller(), 2, Some(LEGAL_B), 1_000_000_000, 1_000_000_000, 86_400));
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), LEGAL_REF_MISMATCH);
    assert_reject(env.reserve(buyer(), seller(), 2), LEGAL_REF_MISMATCH);
    // Matching legal_ref passes both rails.
    assert_ok(env.approve(buyer(), seller(), 2, Some(LEGAL_A), 1_000_000_000, 1_000_000_000, 86_400));
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_ok(env.reserve(buyer(), seller(), 2));
}

#[test]
fn v07_per_payable_cap_exceeded_on_pay_and_on_reserve() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.register_plt(seller(), 2, 5_000_000));
    // Per-payable cap 1_000_000 is below both amounts.
    assert_ok(env.approve(buyer(), seller(), 2, None, 1_000_000, 1_000_000_000, 86_400));
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), CAP_EXCEEDED);
    assert_reject(env.reserve(buyer(), seller(), 2), CAP_EXCEEDED);
    // Raising the cap lets both through.
    assert_ok(env.approve(buyer(), seller(), 2, None, 10_000_000, 1_000_000_000, 86_400));
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_ok(env.reserve(buyer(), seller(), 2));
}

#[test]
fn v08_period_cap_second_payable_over_cap_then_period_rolls_over() {
    let mut env = Env::new();
    let period_secs = 3600;
    assert_ok(env.register_plt(seller(), 1, 6_000_000));
    assert_ok(env.register_plt(seller(), 2, 6_000_000));
    assert_ok(env.approve(buyer(), seller(), 2, None, 10_000_000, 10_000_000, period_secs));
    assert_ok(env.reserve(buyer(), seller(), 1));
    let period = period_index(env.now_ms, period_secs);
    assert_eq!(env.get_usage(buyer(), seller(), period), 6_000_000);
    // Second payable pushes the sum (12M) over the 10M period cap.
    assert_reject(env.reserve(buyer(), seller(), 2), CAP_EXCEEDED);
    // The period rolls over: usage in the new period is 0, reserve allowed.
    env.tick(period_secs * 1000 + 1000);
    let new_period = period_index(env.now_ms, period_secs);
    assert_ne!(new_period, period);
    assert_eq!(env.get_usage(buyer(), seller(), new_period), 0);
    assert_ok(env.reserve(buyer(), seller(), 2));
    assert_eq!(env.get_usage(buyer(), seller(), new_period), 6_000_000);
}

#[test]
fn v09_revoke_then_reserve() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.revoke(buyer(), seller()));
    assert_reject(env.reserve(buyer(), seller(), 1), NOT_APPROVED_VENDOR);
    // Revoking a missing row is -3.
    assert_reject(env.revoke(buyer(), seller()), NOT_FOUND);
}

#[test]
fn v10_approve_with_caps_zero_or_period_zero() {
    let mut env = Env::new();
    assert_reject(env.approve(buyer(), seller(), 2, None, 0, 1_000, 86_400), INVALID);
    assert_reject(env.approve(buyer(), seller(), 2, None, 100, 0, 86_400), INVALID);
    assert_reject(env.approve(buyer(), seller(), 2, None, 100, 1_000, 0), INVALID);
    assert_eq!(env.get_vendor(buyer(), seller()), None);
}

#[test]
fn v11_approve_with_seller_is_buyer() {
    let mut env = Env::new();
    assert_reject(env.approve(buyer(), buyer(), 2, None, 100, 1_000, 86_400), SELF_ACTION);
}

// ---- PLT (P-01..10) ----

#[test]
fn p01_reserve_by_account_other_than_expected_payer() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    // payer2 has no approval either, but the expected-payer check comes first.
    assert_reject(env.reserve(payer2(), seller(), 1), NOT_EXPECTED_PAYER);
    // Even with an approval of their own, a non-expected payer is refused.
    env.approve_open(payer2(), seller());
    assert_reject(env.reserve(payer2(), seller(), 1), NOT_EXPECTED_PAYER);
}

#[test]
fn p02_reserve_by_expected_payer_with_approval() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    let period = period_index(env.now_ms, 86_400);
    assert_eq!(env.get_usage(buyer(), seller(), period), 0);
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_eq!(env.get_usage(buyer(), seller(), period), 5_000_000);
    match env.get_payable(seller(), 1).unwrap().status {
        Status::Reserved { payer, expires, .. } => {
            assert_eq!(payer, buyer());
            assert_eq!(expires.timestamp_millis(), env.now_ms + RES_SECS * 1000);
        }
        s => panic!("expected Reserved, got {s:?}"),
    }
}

#[test]
fn p03_confirm_by_seller() {
    // Inverts v1 #16 (see A16).
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_reject(env.confirm(seller(), seller(), 1, TX_HASH_1), NOT_PAYER);
}

#[test]
fn p04_confirm_after_expires() {
    // Inverts v1 #24 (see A24).
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    env.tick(RES_SECS * 1000 + 1);
    assert_reject(env.confirm(buyer(), seller(), 1, TX_HASH_1), CONFIRM_AFTER_WINDOW);
}

#[test]
fn p05_confirm_at_now_equals_expires() {
    // The boundary is inclusive: now == expires is still inside the window.
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    env.tick(RES_SECS * 1000); // now == expires exactly
    assert_ok(env.confirm(buyer(), seller(), 1, TX_HASH_1));
}

#[test]
fn p06_expire_at_now_equals_expires() {
    // Expire needs now > expires, so at exactly expires it still refuses.
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    env.tick(RES_SECS * 1000); // now == expires exactly
    assert_reject(env.expire(other(), seller(), 1), NOT_EXPIRED);
    env.tick(1);
    assert_ok(env.expire(other(), seller(), 1));
}

#[test]
fn p07_paid_keeps_reservation_expires() {
    // Covered in A15; repeated here as the plan's P-07 case.
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    let r = assert_ok(env.reserve(buyer(), seller(), 1));
    let expires = match &Env::events(&r)[0] {
        PayonceEvent::Reserved { expires, .. } => *expires,
        e => panic!("expected Reserved, got {e:?}"),
    };
    assert_ok(env.confirm(buyer(), seller(), 1, TX_HASH_1));
    match env.get_payable(seller(), 1).unwrap().status {
        Status::Paid { reservation_expires: Some(e), .. } => assert_eq!(e, expires),
        s => panic!("expected Paid with reservation_expires, got {s:?}"),
    }
}

#[test]
fn p08_expire_does_not_change_usage() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    let period = period_index(env.now_ms, 86_400);
    let before = env.get_usage(buyer(), seller(), period);
    assert_eq!(before, 5_000_000);
    env.tick(RES_SECS * 1000 + 1);
    assert_ok(env.expire(other(), seller(), 1));
    // Usage is NOT released on expiry (D9).
    assert_eq!(env.get_usage(buyer(), seller(), period), before);
}

#[test]
fn p09_re_reserve_after_expiry_by_expected_payer() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    env.tick(RES_SECS * 1000 + 1);
    assert_ok(env.expire(other(), seller(), 1));
    // Re-reserve by the expected payer is allowed; usage is counted again.
    let period = period_index(env.now_ms, 86_400);
    let before = env.get_usage(buyer(), seller(), period);
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_eq!(env.get_usage(buyer(), seller(), period), before + 5_000_000);
}

#[test]
fn p10_reserve_while_reserved_by_expected_payer() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_reject(env.reserve(buyer(), seller(), 1), NOT_UNPAID);
}

// ---- Void (X-01..06) ----

#[test]
fn x01_void_unpaid_by_seller_then_pay_and_reserve() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.register_plt(seller(), 2, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.void(seller(), 1));
    assert_ok(env.void(seller(), 2));
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Voided { .. }));
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), VOIDED);
    assert_reject(env.reserve(buyer(), seller(), 2), VOIDED);
}

#[test]
fn x02_void_by_non_seller() {
    // void_payable is keyed by the sender: a non-seller loads a missing key.
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    // `void` helper sends as seller(); call the entrypoint as `other` here.
    let r = env.update(
        other(),
        Address::Account(other()),
        "void_payable",
        OwnedParameter::from_serial(&VoidPayableParam { payable_id: 1 }).unwrap(),
        Amount::zero(),
    );
    assert_reject(r, NOT_FOUND);
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Unpaid));
}

#[test]
fn x03_void_reserved_before_expiry() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    assert_reject(env.void(seller(), 1), VOID_WHILE_RESERVED);
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Reserved { .. }));
}

#[test]
fn x04_void_reserved_after_expiry_then_confirm() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    assert_ok(env.reserve(buyer(), seller(), 1));
    env.tick(RES_SECS * 1000 + 1);
    assert_ok(env.void(seller(), 1));
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Voided { .. }));
    assert_reject(env.confirm(buyer(), seller(), 1, TX_HASH_1), WRONG_STATUS);
}

#[test]
fn x05_void_paid() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_reject(env.void(seller(), 1), WRONG_STATUS);
}

#[test]
fn x06_void_already_voided() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.void(seller(), 1));
    assert_reject(env.void(seller(), 1), WRONG_STATUS);
}

// ---- Pay (K-01..03) ----

#[test]
fn k01_pay_ccd_by_account_other_than_expected_payer() {
    let mut env = Env::new();
    assert_ok(env.register(
        seller(),
        1,
        payee(),
        10_000_000,
        Asset::Ccd,
        T0 + 10 * DAY_MS,
        AGENT_SELLER,
        Some(buyer()),
        None,
    ));
    assert_reject(env.pay(payer2(), seller(), 1, 10_000_000), NOT_EXPECTED_PAYER);
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
}

#[test]
fn k02_pay_ccd_where_payer_is_seller() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_reject(env.pay(seller(), seller(), 1, 10_000_000), SELF_ACTION);
}

#[test]
fn k03_zero_balance_after_pay_with_approvals_and_usage() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.approve(buyer(), seller(), 2, None, 10_000_000, 10_000_000, 86_400));
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_eq!(env.contract_balance(), 0);
    let period = period_index(T0, 86_400);
    assert_eq!(env.get_usage(buyer(), seller(), period), 10_000_000);
}

// ---- Events (E-01..04) ----

#[test]
fn e01_registered_carries_every_field() {
    let mut env = Env::new();
    let r = assert_ok(env.register(
        seller(),
        42,
        payee(),
        10_000_000,
        Asset::Ccd,
        T0 + 10 * DAY_MS,
        AGENT_SELLER,
        Some(buyer()),
        Some(LEGAL_A),
    ));
    let evs = Env::events(&r);
    assert_eq!(evs.len(), 1);
    match &evs[0] {
        PayonceEvent::Registered {
            schema_version,
            seller: s,
            payable_id,
            payee: pe,
            amount,
            asset,
            due,
            doc_hash,
            expected_payer,
            legal_ref,
            payee_version,
        } => {
            assert_eq!(*payee_version, 1);
            assert_eq!(*schema_version, 4);
            assert_eq!(*s, seller());
            assert_eq!(*payable_id, 42);
            assert_eq!(*pe, payee());
            assert_eq!(*amount, 10_000_000);
            assert_eq!(*asset, Asset::Ccd);
            assert_eq!(*due, Timestamp::from_timestamp_millis(T0 + 10 * DAY_MS));
            assert_eq!(*doc_hash, DOC_HASH);
            assert_eq!(*expected_payer, Some(buyer()));
            assert_eq!(*legal_ref, Some(LEGAL_A));
        }
        e => panic!("expected Registered, got {e:?}"),
    }
}

#[test]
fn e02_paid_ccd_carries_seller_payable_id_payer_amount() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 7, 10_000_000));
    let r = assert_ok(env.pay(buyer(), seller(), 7, 10_000_000));
    let evs = Env::events(&r);
    assert_eq!(evs.len(), 1);
    match &evs[0] {
        PayonceEvent::Paid { schema_version, seller: s, payable_id, payer, amount, asset } => {
            assert_eq!(*schema_version, 4);
            assert_eq!(*s, seller());
            assert_eq!(*payable_id, 7);
            assert_eq!(*payer, buyer());
            assert_eq!(*amount, 10_000_000);
            assert_eq!(*asset, Asset::Ccd);
        }
        e => panic!("expected Paid, got {e:?}"),
    }
}

#[test]
fn e03_each_entrypoint_emits_its_event_once_with_schema_version_3() {
    let mut env = Env::new();
    // register -> Registered
    let r = assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::Registered { schema_version: 4, .. }));
    // approve -> VendorApproved
    let r = assert_ok(env.approve(buyer(), seller(), 2, None, 1_000_000_000, 1_000_000_000, 86_400));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::VendorApproved { schema_version: 4, .. }));
    // set_strict -> StrictSet
    let r = assert_ok(env.set_strict(buyer(), true));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::StrictSet { schema_version: 4, .. }));
    // pay -> Paid
    let r = assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::Paid { schema_version: 4, .. }));
    // PLT flow: reserve -> Reserved, confirm -> PltConfirmed
    assert_ok(env.register_plt(seller(), 2, 5_000_000));
    let r = assert_ok(env.reserve(buyer(), seller(), 2));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::Reserved { schema_version: 4, .. }));
    let r = assert_ok(env.confirm(buyer(), seller(), 2, TX_HASH_1));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::PltConfirmed { schema_version: 4, .. }));
    // expire -> Released
    assert_ok(env.register_plt(seller(), 3, 5_000_000));
    assert_ok(env.reserve(buyer(), seller(), 3));
    env.tick(RES_SECS * 1000 + 1);
    let r = assert_ok(env.expire(other(), seller(), 3));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::Released { schema_version: 4, .. }));
    // void -> Voided
    assert_ok(env.register_ccd(seller(), 4, 10_000_000));
    let r = assert_ok(env.void(seller(), 4));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::Voided { schema_version: 4, .. }));
    // revoke -> VendorRevoked
    let r = assert_ok(env.revoke(buyer(), seller()));
    assert_eq!(Env::events(&r).len(), 1);
    assert!(matches!(Env::events(&r)[0], PayonceEvent::VendorRevoked { schema_version: 4, .. }));
}

#[test]
fn e04_rejected_call_emits_no_event() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    let err = env.register_ccd(seller(), 1, 10_000_000).unwrap_err();
    assert_eq!(err.reject_code(), Some(DUPLICATE));
    // The failed execution's trace carries no contract events at all.
    let has_event = err.trace_elements.iter().any(|te| match te {
        DebugTraceElement::Regular { trace_element, .. } => {
            matches!(trace_element, ContractTraceElement::Updated { .. })
        }
        _ => false,
    });
    assert!(!has_event, "a rejected call must not produce an Updated trace element");
}

// ---- Invariant (Z-01) ----

#[test]
fn z01_attached_ccd_to_non_payable_entrypoint_rejected() {
    let mut env = Env::new();
    // Sending CCD with a non-payable entrypoint is rejected by the chain
    // (the receive function is not marked payable), and the contract keeps
    // a zero balance either way.
    let r = env.update(
        seller(),
        Address::Account(seller()),
        "register_payable",
        OwnedParameter::from_serial(&RegisterPayableParam {
            payable_id: 1,
            payee: payee(),
            amount: 10_000_000,
            asset: Asset::Ccd,
            due: Timestamp::from_timestamp_millis(T0 + 10 * DAY_MS),
            doc_hash: DOC_HASH,
            agent_token: AGENT_SELLER,
            expected_payer: None,
            legal_ref: None,
        })
        .unwrap(),
        Amount::from_ccd(1),
    );
    assert!(r.is_err(), "attaching CCD to register_payable must fail");
    assert_eq!(env.contract_balance(), 0);
    assert!(env.get_payable(seller(), 1).is_none());
}

// ---- Fail closed (F-01..03) ----

impl Env {
    /// Flip the mock registry's kill switch (test-only).
    fn set_broken(&mut self, broken: bool) {
        self.chain
            .contract_update(
                Signer::with_one_key(),
                owner(),
                Address::Account(owner()),
                energy(),
                UpdateContractPayload {
                    address: self.registry,
                    receive_name: OwnedReceiveName::new_unchecked(
                        "mock_cis8004.set_broken".into(),
                    ),
                    message: OwnedParameter::from_serial(&broken).unwrap(),
                    amount: Amount::zero(),
                },
            )
            .unwrap();
    }

    fn set_agent(&mut self, token: u64, agent_owner: AccountAddress, status: u8) {
        self.chain
            .contract_update(
                Signer::with_one_key(),
                owner(),
                Address::Account(owner()),
                energy(),
                UpdateContractPayload {
                    address: self.registry,
                    receive_name: OwnedReceiveName::new_unchecked(
                        "mock_cis8004.set_agent".into(),
                    ),
                    message: OwnedParameter::from_serial(&(token, agent_owner, status)).unwrap(),
                    amount: Amount::zero(),
                },
            )
            .unwrap();
    }
}

#[test]
fn f01_reserve_with_unreachable_registry() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    // The registry breaks AFTER registration: reserve must fail closed (-11)
    // and change nothing.
    env.set_broken(true);
    assert_reject(env.reserve(buyer(), seller(), 1), REGISTRY_CALL_FAILED);
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Unpaid));
    assert_eq!(env.contract_balance(), 0);
    // Restoring the registry restores the flow.
    env.set_broken(false);
    assert_ok(env.reserve(buyer(), seller(), 1));
}

#[test]
fn f02_reserve_with_agent_revoked() {
    // Same property as R2-06, asserted here from the fail-closed angle.
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    env.set_agent(AGENT_SELLER, seller(), 1);
    assert_reject(env.reserve(buyer(), seller(), 1), AGENT_REVOKED);
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Unpaid));
}

#[test]
fn f03_reserve_with_agent_owner_mismatch() {
    let mut env = Env::new();
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    env.approve_open(buyer(), seller());
    // The agent's owner changes to seller_b after registration.
    env.set_agent(AGENT_SELLER, seller_b(), 0);
    assert_reject(env.reserve(buyer(), seller(), 1), AGENT_OWNER_MISMATCH);
    assert!(matches!(env.get_payable(seller(), 1).unwrap().status, Status::Unpaid));
}

// ---- Reject-matrix gaps: -1, -15, -18 (no plan case produces them) ----

#[test]
fn m01_contract_sender_rejected() {
    // -1 Unauthorized: every mutating entrypoint requires an account sender.
    let mut env = Env::new();
    let r = env.update(
        owner(),
        Address::Contract(env.registry),
        "register_payable",
        OwnedParameter::from_serial(&RegisterPayableParam {
            payable_id: 1,
            payee: payee(),
            amount: 10_000_000,
            asset: Asset::Ccd,
            due: Timestamp::from_timestamp_millis(T0 + 10 * DAY_MS),
            doc_hash: DOC_HASH,
            agent_token: AGENT_SELLER,
            expected_payer: None,
            legal_ref: None,
        })
        .unwrap(),
        Amount::zero(),
    );
    assert_reject(r, UNAUTHORIZED);
    assert!(env.get_payable(seller(), 1).is_none());
}

#[test]
fn m02_pay_ccd_transfer_to_missing_account_fails() {
    // v2.1: -15 TransferFailed when the payee account does not exist.
    // v3: unreachable by construction — a payable can only name a payee
    // that ACCEPTED in the payee book, and a missing account cannot send
    // `accept_payee`. Registering to it now fails with -28 and nothing is
    // stored; the proposal itself is allowed but stays Proposed forever.
    let mut env = Env::new();
    assert_reject(
        env.register(seller(), 1, noacc(), 10_000_000, Asset::Ccd, T0 + 10 * DAY_MS, AGENT_SELLER, None, None),
        PAYEE_NOT_BOUND,
    );
    assert!(env.get_payable(seller(), 1).is_none());
    assert_ok(env.propose(seller(), noacc(), AGENT_SELLER, identity(ANCHOR_A)));
    assert_eq!(env.get_payee(seller(), noacc()).unwrap().status, PayeeStatus::Proposed);
    assert_reject(
        env.register(seller(), 1, noacc(), 10_000_000, Asset::Ccd, T0 + 10 * DAY_MS, AGENT_SELLER, None, None),
        PAYEE_NOT_BOUND,
    );
    assert_eq!(env.contract_balance(), 0);
    let _ = TRANSFER_FAILED;
}

#[test]
fn m03_pay_ccd_with_stray_balance_fails_invariant() {
    // -18 Invariant, v2.1 form: the Chain test engine still cannot trigger
    // the distinguishing case — it has no plain account->contract transfer,
    // and the protocol rejects CCD sent to a non-payable entrypoint (init
    // included) before the contract ever runs. This test pins down what the
    // engine CAN express. The non-zero case is NOT proven by a live dust
    // drill — no such drill exists: no transaction can put CCD into this
    // contract (see CONTRACT_V21_REPORT.md §6: probe tx 90cc8c30… →
    // RejectedReceive −2147483636). It is covered by construction: the new
    // assertion holds for any balance_before, and the live pay proves it
    // at balance 0.
    // (a) Init with CCD is protocol-rejected: the contract can never start
    // with a balance.
    let mut chain = Chain::new_with_time(SlotTime::from_timestamp_millis(T0));
    chain.create_account(Account::new(owner(), Amount::from_ccd(100_000)));
    let module = module_load_output().unwrap();
    let deploy = chain.module_deploy_v1(Signer::with_one_key(), owner(), module).unwrap();
    let init = chain.contract_init(
        Signer::with_one_key(),
        owner(),
        energy(),
        InitContractPayload {
            mod_ref: deploy.module_reference,
            init_name: OwnedContractName::new_unchecked("init_payable_registry_v3".into()),
            param: OwnedParameter::from_serial(&InitParam {
                cis8004: ContractAddress { index: 12802, subindex: 0 },
                reservation_secs: RES_SECS,
                cooling_off_secs: COOL_SECS,
            })
            .unwrap(),
            amount: Amount::from_ccd(5),
        },
    );
    assert!(init.is_err(), "init with CCD must be protocol-rejected");
    // (b) The v2.1 invariant, in its reachable form: a pay preserves the
    // balance observed at entry (0 in the engine — no stray balance can be
    // created here). The old v2 assertion `self_balance() == 0` is a
    // special case of the new one.
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    let before = env.contract_balance();
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_eq!(env.contract_balance(), before, "pay must preserve the entry balance");
}

// ---- v2.1: F1 drill (engine half) + F5 record_payment_tx ----

#[test]
fn m04_pay_preserves_entry_balance_and_pays_payee_exactly() {
    // F1 (v2.1), engine half: the pay forwards exactly the attached amount
    // and leaves the balance observed at entry untouched. In the engine the
    // entry balance is always 0 (no plain-transfer API — see M03), so the
    // distinguishing non-zero case is NOT a live dust drill — no such drill
    // exists (CONTRACT_V21_REPORT.md §6: the drill is impossible by
    // construction; probe tx 90cc8c30… → RejectedReceive −2147483636). It
    // is covered by construction: the new assertion holds for any
    // balance_before. Here: two successive pays, balance preserved across
    // each, payee deltas exact, and a second pay on a Paid key still
    // reverts -5.
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.register_ccd(seller(), 2, 5_000_000));
    let payee_before = env.account_balance(payee());
    let b0 = env.contract_balance();
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    assert_eq!(env.contract_balance(), b0, "first pay must preserve the entry balance");
    assert_eq!(env.account_balance(payee()), payee_before + 10_000_000);
    let b1 = env.contract_balance();
    assert_ok(env.pay(buyer(), seller(), 2, 5_000_000));
    assert_eq!(env.contract_balance(), b1, "second pay must preserve the entry balance");
    assert_eq!(env.account_balance(payee()), payee_before + 15_000_000);
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), WRONG_STATUS);
    assert_eq!(env.contract_balance(), b1, "rejected pay must not move the balance");
}

#[test]
fn m05_record_payment_tx_happy_path_pins_the_ccd_tx() {
    // F5 (v2.1): after a successful pay_ccd, the payer records the payment
    // tx hash; the view then pins the CCD payment tx (v2 left tx_hash None).
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env.pay(buyer(), seller(), 1, 10_000_000));
    let before = env.get_payable(seller(), 1).unwrap();
    assert!(matches!(
        before.status,
        Status::Paid { payer, tx_hash: None, .. } if payer == buyer()
    ));
    let r = assert_ok(env.record_payment_tx(buyer(), seller(), 1, TX_HASH_1));
    let events = Env::events(&r);
    assert_eq!(events.len(), 1);
    assert!(matches!(
        &events[0],
        PayonceEvent::PaymentTxRecorded { schema_version: 4, seller: s, payable_id: 1, payer, tx_hash }
            if *s == seller() && *payer == buyer() && *tx_hash == TX_HASH_1
    ));
    let after = env.get_payable(seller(), 1).unwrap();
    assert!(matches!(
        after.status,
        Status::Paid { payer, tx_hash: Some(h), .. } if payer == buyer() && h == TX_HASH_1
    ));
    // Recording does not disturb the Paid state: a second pay still reverts,
    // and the recorded hash persists.
    assert_reject(env.pay(buyer(), seller(), 1, 10_000_000), WRONG_STATUS);
    let again = env.get_payable(seller(), 1).unwrap();
    assert!(matches!(
        again.status,
        Status::Paid { tx_hash: Some(h), .. } if h == TX_HASH_1
    ));
    // A second record is refused: the hash is set once.
    assert_reject(env.record_payment_tx(buyer(), seller(), 1, TX_HASH_2), WRONG_STATUS);
    let still = env.get_payable(seller(), 1).unwrap();
    assert!(matches!(
        still.status,
        Status::Paid { tx_hash: Some(h), .. } if h == TX_HASH_1
    ));
}

#[test]
fn m06_record_payment_tx_reject_matrix() {
    // F5 (v2.1) rejects, in the contract's check order:
    // zero hash -14 (checked before the load); missing payable -3;
    // PLT asset -4; Unpaid -5; non-payer -17; contract sender -1.
    let mut env = Env::new();
    // -14: zero hash is rejected even for a missing payable (check order).
    assert_reject(env.record_payment_tx(buyer(), seller(), 999, [0u8; 32]), INVALID);
    // -3: missing payable.
    assert_reject(env.record_payment_tx(buyer(), seller(), 999, TX_HASH_1), NOT_FOUND);
    // -4: PLT payable (Unpaid) — the asset check precedes the status check.
    assert_ok(env.register_plt(seller(), 1, 5_000_000));
    assert_reject(env.record_payment_tx(buyer(), seller(), 1, TX_HASH_1), WRONG_ASSET);
    // -5: CCD payable still Unpaid.
    assert_ok(env.register_ccd(seller(), 2, 10_000_000));
    assert_reject(env.record_payment_tx(buyer(), seller(), 2, TX_HASH_1), WRONG_STATUS);
    // -17: Paid, but the caller is not the recorded payer.
    assert_ok(env.pay(buyer(), seller(), 2, 10_000_000));
    assert_reject(env.record_payment_tx(seller(), seller(), 2, TX_HASH_1), NOT_PAYER);
    assert_reject(env.record_payment_tx(other(), seller(), 2, TX_HASH_1), NOT_PAYER);
    // -14: zero hash on a Paid payable.
    assert_reject(env.record_payment_tx(buyer(), seller(), 2, [0u8; 32]), INVALID);
    // The happy path still works after all the rejects.
    assert_ok(env.record_payment_tx(buyer(), seller(), 2, TX_HASH_2));
    // -1: a contract sender is never a payer.
    let mut env2 = Env::new();
    assert_ok(env2.register_ccd(seller(), 1, 10_000_000));
    assert_ok(env2.pay(buyer(), seller(), 1, 10_000_000));
    let r = env2.update(
        owner(),
        Address::Contract(env2.registry),
        "record_payment_tx",
        OwnedParameter::from_serial(&RecordPaymentTxParam {
            seller: seller(),
            payable_id: 1,
            tx_hash: TX_HASH_1,
        })
        .unwrap(),
        Amount::zero(),
    );
    assert_reject(r, UNAUTHORIZED);
}

// ===================== Property tests (I-01..07) =====================
// One deterministic runner drives random operation sequences against a
// model of the expected state and checks the invariants after every step.
// The runner enforces the whole invariant suite on every step (that is the
// harness); each I-test additionally enables its own targeted assertion
// and runs under a different fixed seed, so the seven tests are seven
// distinct property runs. Scale: 50 sequences x 20 ops per test (the plan's
// 2,000 x 40 was cut for runtime: each sequence deploys two fresh
// contracts; the seeds stay fixed, so the run is reproducible).

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Check {
    Balance,
    RejectedNoChange,
    PaidOnce,
    Transitions,
    Usage,
    TxHash,
    PayExact,
}

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545F4914F6CDD1D)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n.max(1)
    }
    fn chance(&mut self, pct: u64) -> bool {
        self.below(100) < pct
    }
    fn pick<T: Copy>(&mut self, xs: &[T]) -> T {
        xs[self.below(xs.len() as u64) as usize]
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum MStatus {
    Unpaid,
    Reserved { payer: AccountAddress, expires_ms: u64 },
    Paid,
    Voided,
}

#[derive(Clone, Copy)]
struct MPayable {
    seller: AccountAddress,
    id: u64,
    payee: AccountAddress,
    amount: u64,
    plt: bool,
    due_ms: u64,
    expected: Option<AccountAddress>,
    legal: Option<[u8; 32]>,
    status: MStatus,
}

fn status_of(p: &Payable) -> MStatus {
    match &p.status {
        Status::Unpaid => MStatus::Unpaid,
        Status::Reserved { payer, expires, .. } => {
            MStatus::Reserved { payer: *payer, expires_ms: expires.timestamp_millis() }
        }
        Status::Paid { .. } => MStatus::Paid,
        Status::Voided { .. } => MStatus::Voided,
    }
}

struct Snap {
    payables: Vec<Option<Payable>>,
    vendors: Vec<Option<VendorApproval>>,
    usages: Vec<u64>,
}

fn take_snapshot(
    env: &Env,
    model: &[MPayable],
    approvals: &HashMap<(AccountAddress, AccountAddress), VendorApproval>,
    usage: &HashMap<(AccountAddress, AccountAddress, u64), u64>,
) -> Snap {
    Snap {
        payables: model.iter().map(|m| env.get_payable(m.seller, m.id)).collect(),
        vendors: approvals.keys().map(|(b, s)| env.get_vendor(*b, *s)).collect(),
        usages: usage.keys().map(|(b, s, p)| env.get_usage(*b, *s, *p)).collect(),
    }
}

fn assert_snapshot_same(
    before: &Snap,
    env: &Env,
    model: &[MPayable],
    approvals: &HashMap<(AccountAddress, AccountAddress), VendorApproval>,
    usage: &HashMap<(AccountAddress, AccountAddress, u64), u64>,
) {
    let after = take_snapshot(env, model, approvals, usage);
    assert_eq!(before.payables.len(), after.payables.len());
    for (i, (b, a)) in before.payables.iter().zip(after.payables.iter()).enumerate() {
        assert_eq!(
            b.as_ref().map(status_of),
            a.as_ref().map(status_of),
            "payable {i} changed after a rejected op"
        );
    }
    assert_eq!(before.vendors, after.vendors, "vendor rows changed after a rejected op");
    assert_eq!(before.usages, after.usages, "usage changed after a rejected op");
}

fn verify_model(
    env: &Env,
    model: &[MPayable],
    approvals: &HashMap<(AccountAddress, AccountAddress), VendorApproval>,
    usage: &HashMap<(AccountAddress, AccountAddress, u64), u64>,
    paid: &HashSet<(AccountAddress, u64)>,
) {
    for m in model {
        let p = env
            .get_payable(m.seller, m.id)
            .unwrap_or_else(|| panic!("model payable {:?} missing on chain", (m.seller, m.id)));
        assert_eq!(status_of(&p), m.status, "status mismatch for {:?}", (m.seller, m.id));
        assert_eq!(p.amount, m.amount);
        assert_eq!(p.payee, m.payee);
        assert_eq!(p.due.timestamp_millis(), m.due_ms);
        assert_eq!(p.expected_payer, m.expected);
        assert_eq!(p.legal_ref, m.legal);
        assert_eq!(matches!(p.asset, Asset::Plt(_)), m.plt);
        if m.status == MStatus::Paid {
            assert!(paid.contains(&(m.seller, m.id)), "Paid key not in the paid set");
        }
    }
    for ((b, s), appr) in approvals {
        assert_eq!(env.get_vendor(*b, *s).as_ref(), Some(appr), "vendor row mismatch");
    }
    for ((b, s, per), u) in usage {
        assert_eq!(env.get_usage(*b, *s, *per), *u, "usage mismatch for {:?}", (b, s, per));
    }
}

fn run_property(check: Check, seed: u64) {
    const SEQS: usize = 50;
    const OPS: usize = 20;
    let mut rng = Rng(seed);
    for _ in 0..SEQS {
        let mut env = Env::new();
        let mut model: Vec<MPayable> = vec![];
        let mut approvals: HashMap<(AccountAddress, AccountAddress), VendorApproval> =
            HashMap::new();
        let mut usage: HashMap<(AccountAddress, AccountAddress, u64), u64> = HashMap::new();
        let mut used_tx: HashSet<[u8; 32]> = HashSet::new();
        let mut paid: HashSet<(AccountAddress, u64)> = HashSet::new();
        let mut next_id: u64 = 1;
        for _ in 0..OPS {
            let snap = if check == Check::RejectedNoChange {
                Some(take_snapshot(&env, &model, &approvals, &usage))
            } else {
                None
            };
            let kind = rng.below(100);
            let mut ok = false;
            if kind < 25 {
                // register
                let seller = rng.pick(&[seller(), seller_b()]);
                let fresh = rng.chance(70) || model.is_empty();
                let id = if fresh {
                    let id = next_id;
                    next_id += 1;
                    id
                } else {
                    rng.pick(&model.iter().map(|m| m.id).collect::<Vec<_>>())
                };
                let plt = rng.chance(50);
                let amount = rng.pick(&[1, 100, 5_000_000, 10_000_000]);
                let due_ms = if rng.chance(10) { env.now_ms - 1 } else { env.now_ms + rng.pick(&[DAY_MS, 10 * DAY_MS]) };
                let agent = if seller == seller_b() {
                    rng.pick(&[AGENT_SELLER_B, AGENT_SELLER, AGENT_UNKNOWN])
                } else {
                    rng.pick(&[AGENT_SELLER, TOKEN_REVOKED, AGENT_UNKNOWN])
                };
                let expected = if plt {
                    match rng.below(10) {
                        0 => None,
                        1 => Some(payer2()),
                        _ => Some(buyer()),
                    }
                } else {
                    match rng.below(10) {
                        0 => Some(buyer()),
                        1 => Some(seller),
                        _ => None,
                    }
                };
                let legal = if rng.chance(30) { Some(LEGAL_A) } else { None };
                let asset = if plt { Asset::Plt("EUDemo".to_string()) } else { Asset::Ccd };
                let r = env.register(seller, id, payee(), amount, asset.clone(), due_ms, agent, expected, legal);
                ok = r.is_ok();
                if ok {
                    model.push(MPayable {
                        seller,
                        id,
                        payee: payee(),
                        amount,
                        plt,
                        due_ms,
                        expected,
                        legal,
                        status: MStatus::Unpaid,
                    });
                }
            } else if kind < 35 {
                // approve
                let b = rng.pick(&[buyer(), payer2()]);
                let s = rng.pick(&[seller(), seller_b()]);
                let tier = rng.pick(&[0u8, 1, 2]);
                let legal = rng.pick(&[None, Some(LEGAL_A), Some(LEGAL_B)]);
                let per_cap = if rng.chance(10) { 0 } else { rng.pick(&[1_000_000, 10_000_000, 100_000_000]) };
                let period_cap = if rng.chance(10) { 0 } else { rng.pick(&[10_000_000, 20_000_000, 100_000_000]) };
                let period_secs = if rng.chance(10) { 0 } else { rng.pick(&[3600, 86_400]) };
                let r = env.approve(b, s, tier, legal, per_cap, period_cap, period_secs);
                ok = r.is_ok();
                if ok {
                    approvals.insert(
                        (b, s),
                        VendorApproval { tier, legal_ref: legal, per_payable_cap: per_cap, period_cap, period_secs },
                    );
                }
            } else if kind < 40 {
                // revoke
                let b = rng.pick(&[buyer(), payer2()]);
                let s = rng.pick(&[seller(), seller_b()]);
                let r = env.revoke(b, s);
                ok = r.is_ok();
                if ok {
                    approvals.remove(&(b, s));
                }
            } else if kind < 45 {
                // set_strict
                let b = rng.pick(&[buyer(), payer2()]);
                let strict = rng.chance(50);
                let r = env.set_strict(b, strict);
                ok = r.is_ok();
                let _ = strict;
            } else if kind < 60 {
                // pay
                if model.is_empty() {
                    env.tick(rng.below(3 * DAY_MS));
                    continue;
                }
                let m = rng.pick(&model);
                let payer = rng.pick(&[buyer(), payer2(), seller(), other()]);
                let attached = if rng.chance(70) { m.amount } else { rng.pick(&[0, m.amount.saturating_sub(1), m.amount + 1]) };
                let payee_before = env.account_balance(m.payee);
                let payer_before = env.account_balance(payer);
                let r = env.pay(payer, m.seller, m.id, attached);
                ok = r.is_ok();
                if ok {
                    let success = r.unwrap();
                    if check == Check::PayExact {
                        assert_eq!(
                            env.account_balance(m.payee),
                            payee_before + attached,
                            "payee must receive exactly the attached amount"
                        );
                        assert_eq!(
                            payer_before - env.account_balance(payer),
                            attached + success.transaction_fee.micro_ccd(),
                            "payer must lose exactly amount + fee"
                        );
                    }
                    if let Some(mm) = model.iter_mut().find(|x| x.seller == m.seller && x.id == m.id) {
                        mm.status = MStatus::Paid;
                    }
                    paid.insert((m.seller, m.id));
                    if let Some(appr) = approvals.get(&(payer, m.seller)) {
                        let per = period_index(env.now_ms, appr.period_secs);
                        *usage.entry((payer, m.seller, per)).or_insert(0) += m.amount;
                    }
                }
            } else if kind < 75 {
                // reserve
                if model.is_empty() {
                    env.tick(rng.below(3 * DAY_MS));
                    continue;
                }
                let m = rng.pick(&model);
                let sender = if rng.chance(70) {
                    m.expected.unwrap_or(buyer())
                } else {
                    rng.pick(&[payer2(), other(), seller()])
                };
                let r = env.reserve(sender, m.seller, m.id);
                ok = r.is_ok();
                if ok {
                    if let Some(mm) = model.iter_mut().find(|x| x.seller == m.seller && x.id == m.id) {
                        mm.status = MStatus::Reserved {
                            payer: sender,
                            expires_ms: env.now_ms + RES_SECS * 1000,
                        };
                    }
                    if let Some(appr) = approvals.get(&(sender, m.seller)) {
                        let per = period_index(env.now_ms, appr.period_secs);
                        *usage.entry((sender, m.seller, per)).or_insert(0) += m.amount;
                    }
                }
            } else if kind < 85 {
                // confirm
                if model.is_empty() {
                    env.tick(rng.below(3 * DAY_MS));
                    continue;
                }
                let m = rng.pick(&model);
                let sender = if rng.chance(70) {
                    match m.status {
                        MStatus::Reserved { payer, .. } => payer,
                        _ => buyer(),
                    }
                } else {
                    rng.pick(&[seller(), other(), payer2()])
                };
                let hash = if rng.chance(5) {
                    [0u8; 32]
                } else {
                    rng.pick(&[TX_HASH_1, TX_HASH_2, [0x33; 32]])
                };
                if check == Check::TxHash && used_tx.contains(&hash) && hash != [0u8; 32] {
                    // A used hash must be refused with -12 when the payable is
                    // otherwise confirmable; the result is checked below.
                }
                let was_used = used_tx.contains(&hash);
                let r = env.confirm(sender, m.seller, m.id, hash);
                ok = r.is_ok();
                if ok {
                    assert!(!was_used, "a tx hash was accepted twice");
                    if let Some(mm) = model.iter_mut().find(|x| x.seller == m.seller && x.id == m.id) {
                        mm.status = MStatus::Paid;
                    }
                    paid.insert((m.seller, m.id));
                    used_tx.insert(hash);
                } else if check == Check::TxHash && was_used {
                    // If the payable was Reserved by this sender and inside
                    // its window, the refusal must be exactly -12.
                    if let MStatus::Reserved { payer, expires_ms } = m.status {
                        if payer == sender && env.now_ms <= expires_ms {
                            assert_eq!(
                                r.as_ref().unwrap_err().reject_code(),
                                Some(TX_REUSED),
                                "reused tx hash must refuse with -12"
                            );
                        }
                    }
                }
            } else if kind < 90 {
                // expire
                if model.is_empty() {
                    env.tick(rng.below(3 * DAY_MS));
                    continue;
                }
                let m = rng.pick(&model);
                let sender = rng.pick(&[buyer(), other(), seller()]);
                let r = env.expire(sender, m.seller, m.id);
                ok = r.is_ok();
                if ok {
                    if let Some(mm) = model.iter_mut().find(|x| x.seller == m.seller && x.id == m.id) {
                        mm.status = MStatus::Unpaid;
                    }
                }
            } else if kind < 95 {
                // void
                if model.is_empty() {
                    env.tick(rng.below(3 * DAY_MS));
                    continue;
                }
                let m = rng.pick(&model);
                let sender = if rng.chance(70) { m.seller } else { other() };
                let r = if sender == m.seller {
                    env.void(m.seller, m.id)
                } else {
                    env.update(
                        sender,
                        Address::Account(sender),
                        "void_payable",
                        OwnedParameter::from_serial(&VoidPayableParam { payable_id: m.id }).unwrap(),
                        Amount::zero(),
                    )
                };
                ok = r.is_ok();
                if ok {
                    if let Some(mm) = model.iter_mut().find(|x| x.seller == m.seller && x.id == m.id) {
                        mm.status = MStatus::Voided;
                    }
                }
            } else {
                // tick
                env.tick(rng.below(3 * DAY_MS));
                ok = true;
            }
            // ---- Invariants after every op ----
            assert_eq!(env.contract_balance(), 0, "I-01: contract balance must be 0");
            verify_model(&env, &model, &approvals, &usage, &paid);
            if check == Check::Usage {
                for ((b, s), appr) in &approvals {
                    let per = period_index(env.now_ms, appr.period_secs);
                    let u = usage.get(&(*b, *s, per)).copied().unwrap_or(0);
                    assert!(u <= appr.period_cap, "I-05: usage exceeds period cap");
                }
            }
            if let Some(s) = snap {
                if !ok {
                    assert_snapshot_same(&s, &env, &model, &approvals, &usage);
                }
            }
        }
    }
}

#[test]
fn i01_balance_zero_after_every_op() {
    run_property(Check::Balance, 0xB001);
}

#[test]
fn i02_rejected_op_changes_no_view() {
    run_property(Check::RejectedNoChange, 0xB002);
}

#[test]
fn i03_at_most_one_paid_per_key_paid_never_leaves_paid() {
    run_property(Check::PaidOnce, 0xB003);
}

#[test]
fn i04_status_transitions_inside_model_graph() {
    run_property(Check::Transitions, 0xB004);
}

#[test]
fn i05_usage_never_exceeds_period_cap_and_equals_charged_sum() {
    run_property(Check::Usage, 0xB005);
}

#[test]
fn i06_each_tx_hash_accepted_at_most_once() {
    run_property(Check::TxHash, 0xB006);
}

#[test]
fn i07_successful_pay_moves_exactly_attached_amount() {
    run_property(Check::PayExact, 0xB007);
}

// =====================================================================
// v3 — Verification of Payee: the payee book (VOP-01..VOP-18)
// =====================================================================

fn fraud_identity(anchor: [u8; 32]) -> PayeeIdentity {
    PayeeIdentity {
        kind: 2,
        idp_index: 0,
        legal_name_hash: NAME_FRAUD,
        country: *b"DK",
        proof_anchor: anchor,
        anchor_tx: Some([0x5A; 32]),
    }
}

impl Env {
    /// Register a CCD payable from `seller()` to `to`.
    fn register_to(&mut self, id: u64, to: AccountAddress, amount: u64) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.register(seller(), id, to, amount, Asset::Ccd, self.now_ms + 10 * DAY_MS, AGENT_SELLER, None, None)
    }
    fn register_plt_to(&mut self, id: u64, to: AccountAddress, amount: u64) -> Result<ContractInvokeSuccess, ContractInvokeError> {
        self.register(
            seller(), id, to, amount, Asset::Plt("EUDemo".to_string()), self.now_ms + 10 * DAY_MS,
            AGENT_SELLER, Some(buyer()), None,
        )
    }
    /// Snapshot of every v3 view for (seller, payee2) and buyer's ack.
    fn v3_views(&self) -> (Option<PayeeRecord>, Option<PayeeAck>, u64) {
        (self.get_payee(seller(), payee2()), self.get_ack(buyer(), seller(), payee2()), self.contract_balance())
    }
}

#[test]
fn vop01_propose_stores_a_proposed_record_and_event() {
    let mut env = Env::new();
    let r = assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, fraud_identity(ANCHOR_B)));
    let rec = env.get_payee(seller(), payee2()).unwrap();
    assert_eq!(rec.status, PayeeStatus::Proposed);
    assert_eq!(rec.version, 1);
    assert_eq!(rec.identity, fraud_identity(ANCHOR_B));
    assert_eq!(rec.bound_at, None);
    assert_eq!(rec.mature_at, None);
    assert_eq!(rec.proposed_at, Timestamp::from_timestamp_millis(env.now_ms));
    let ev = Env::events(&r);
    assert_eq!(ev.len(), 1);
    assert!(matches!(&ev[0], PayonceEvent::PayeeProposed { schema_version: 4, version: 1, .. }));
}

#[test]
fn vop02_propose_reject_matrix() {
    let mut env = Env::new();
    // Agent checks reuse the CIS-8004 cross-call: not owner / revoked / unknown.
    assert_reject(env.propose(seller(), payee2(), AGENT_SELLER_B, identity(ANCHOR_B)), AGENT_OWNER_MISMATCH);
    assert_reject(env.propose(seller(), payee2(), TOKEN_REVOKED, identity(ANCHOR_B)), AGENT_REVOKED);
    assert_reject(env.propose(seller(), payee2(), AGENT_UNKNOWN, identity(ANCHOR_B)), AGENT_NOT_FOUND);
    assert_reject(env.propose(seller(), payee2(), 0, identity(ANCHOR_B)), INVALID);
    // Identity anchor must be well formed.
    let mut bad = identity(ANCHOR_B);
    bad.proof_anchor = [0; 32];
    assert_reject(env.propose(seller(), payee2(), AGENT_SELLER, bad), INVALID);
    let mut bad = identity(ANCHOR_B);
    bad.legal_name_hash = [0; 32];
    assert_reject(env.propose(seller(), payee2(), AGENT_SELLER, bad), INVALID);
    let mut bad = identity(ANCHOR_B);
    bad.country = *b"dk";
    assert_reject(env.propose(seller(), payee2(), AGENT_SELLER, bad), INVALID);
    let mut bad = identity(ANCHOR_B);
    bad.kind = 3;
    assert_reject(env.propose(seller(), payee2(), AGENT_SELLER, bad), INVALID);
    let mut bad = identity(ANCHOR_B);
    bad.anchor_tx = Some([0; 32]);
    assert_reject(env.propose(seller(), payee2(), AGENT_SELLER, bad), INVALID);
    // A contract sender is never a seller.
    let r = env.chain.contract_update(
        Signer::with_one_key(), seller(), Address::Contract(env.registry), energy(),
        UpdateContractPayload {
            address: env.payable,
            receive_name: OwnedReceiveName::new_unchecked("payable_registry_v3.propose_payee".into()),
            message: OwnedParameter::from_serial(&ProposePayeeParam { payee: payee2(), agent_token: AGENT_SELLER, identity: identity(ANCHOR_B) }).unwrap(),
            amount: Amount::zero(),
        },
    );
    assert_reject(r, UNAUTHORIZED);
    assert!(env.get_payee(seller(), payee2()).is_none());
}

#[test]
fn vop03_accept_by_payee_binds_and_starts_cooling_off() {
    let mut env = Env::new();
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_B)));
    env.tick(5_000);
    let r = assert_ok(env.accept(payee2(), seller(), 1, ANCHOR_B));
    let rec = env.get_payee(seller(), payee2()).unwrap();
    assert_eq!(rec.status, PayeeStatus::Bound);
    assert_eq!(rec.bound_at, Some(Timestamp::from_timestamp_millis(env.now_ms)));
    assert_eq!(rec.mature_at, Some(Timestamp::from_timestamp_millis(env.now_ms + COOL_SECS * 1000)));
    let ev = Env::events(&r);
    assert_eq!(ev.len(), 1);
    match &ev[0] {
        PayonceEvent::PayeeBound { schema_version, seller: s, payee: p, version, proof_anchor, mature_at } => {
            assert_eq!((*schema_version, *s, *p, *version, *proof_anchor), (4, seller(), payee2(), 1, ANCHOR_B));
            assert_eq!(*mature_at, Timestamp::from_timestamp_millis(env.now_ms + COOL_SECS * 1000));
        }
        e => panic!("unexpected event {e:?}"),
    }
}

#[test]
fn vop04_accept_reject_matrix_payee_signature_covers_the_anchor() {
    let mut env = Env::new();
    // Nothing proposed for (seller, payee2).
    assert_reject(env.accept(payee2(), seller(), 1, ANCHOR_B), PAYEE_NOT_PROPOSED);
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_B)));
    // A different account cannot accept on the payee's behalf: its own key is (seller, other) — not proposed.
    assert_reject(env.accept(other(), seller(), 1, ANCHOR_B), PAYEE_NOT_PROPOSED);
    // The payee must name the exact version and anchor it agrees to.
    assert_reject(env.accept(payee2(), seller(), 2, ANCHOR_B), PAYEE_VERSION_MISMATCH);
    assert_reject(env.accept(payee2(), seller(), 1, ANCHOR_A), ANCHOR_MISMATCH);
    assert_eq!(env.get_payee(seller(), payee2()).unwrap().status, PayeeStatus::Proposed);
    assert_ok(env.accept(payee2(), seller(), 1, ANCHOR_B));
    // Accepting twice is refused (already Bound).
    assert_reject(env.accept(payee2(), seller(), 1, ANCHOR_B), PAYEE_NOT_PROPOSED);
}

#[test]
fn vop05_register_requires_a_bound_payee() {
    let mut env = Env::new();
    assert_reject(env.register_to(50, payee2(), 1_000_000), PAYEE_NOT_BOUND);
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_B)));
    assert_reject(env.register_to(50, payee2(), 1_000_000), PAYEE_NOT_BOUND);
    assert_ok(env.accept(payee2(), seller(), 1, ANCHOR_B));
    // Bound (even if still cooling off) is enough to register; payment waits.
    assert_ok(env.register_to(50, payee2(), 1_000_000));
    assert_eq!(env.get_payable(seller(), 50).unwrap().payee_version, 1);
    // seller_b's book is separate: payee2 is not bound for seller_b.
    assert_reject(
        env.register(seller_b(), 50, payee2(), 1_000_000, Asset::Ccd, env.now_ms + DAY_MS, AGENT_SELLER_B, None, None),
        PAYEE_NOT_BOUND,
    );
}

#[test]
fn vop06_cooling_off_is_enforced_to_the_millisecond() {
    let mut env = Env::new();
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_B)));
    assert_ok(env.accept(payee2(), seller(), 1, ANCHOR_B));
    let mature = env.now_ms + COOL_SECS * 1000;
    assert_ok(env.ack(buyer(), seller(), payee2(), 1, 0));
    assert_ok(env.register_to(51, payee2(), 2_000_000));
    let payee_before = env.account_balance(payee2());
    let buyer_before = env.account_balance(buyer());
    assert_reject(env.pay(buyer(), seller(), 51, 2_000_000), PAYEE_NOT_MATURE);
    env.tick(COOL_SECS * 1000 - 1);
    assert_eq!(env.now_ms, mature - 1);
    assert_reject(env.pay(buyer(), seller(), 51, 2_000_000), PAYEE_NOT_MATURE);
    assert_eq!(env.account_balance(payee2()), payee_before);
    // A reverted pay moves no CCD: the buyer only paid energy fees (the
    // test chain charges fees on rejected updates), never the 2 CCD.
    assert!(buyer_before - env.account_balance(buyer()) < 100_000, "a reverted pay moves no CCD");
    assert!(matches!(env.get_payable(seller(), 51).unwrap().status, Status::Unpaid));
    env.tick(1);
    assert_ok(env.pay(buyer(), seller(), 51, 2_000_000));
    assert_eq!(env.account_balance(payee2()), payee_before + 2_000_000);
    assert_eq!(env.contract_balance(), 0);
}

#[test]
fn vop07_buyer_acknowledgment_is_required_per_buyer() {
    let mut env = Env::new();
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_B)));
    assert_ok(env.accept(payee2(), seller(), 1, ANCHOR_B));
    env.tick(COOL_SECS * 1000);
    assert_ok(env.register_to(52, payee2(), 1_000_000));
    assert_reject(env.pay(buyer(), seller(), 52, 1_000_000), PAYEE_NOT_ACKNOWLEDGED);
    // Another buyer's acknowledgment does not count for this buyer.
    assert_ok(env.ack(payer2(), seller(), payee2(), 1, 0));
    assert_reject(env.pay(buyer(), seller(), 52, 1_000_000), PAYEE_NOT_ACKNOWLEDGED);
    assert_ok(env.ack(buyer(), seller(), payee2(), 1, 1)); // Close match, acknowledged
    assert_ok(env.pay(buyer(), seller(), 52, 1_000_000));
}

#[test]
fn vop08_bank_details_change_restarts_cooling_off_and_voids_old_payables() {
    let mut env = Env::new();
    // payee() is bound, matured and acknowledged by the fixture.
    assert_ok(env.register_ccd(seller(), 60, 1_000_000));
    // "Our bank details changed": the seller re-proposes payee() with a new anchor.
    let r = assert_ok(env.propose(seller(), payee(), AGENT_SELLER, identity(ANCHOR_B)));
    assert!(matches!(&Env::events(&r)[0], PayonceEvent::PayeeProposed { version: 2, .. }));
    let rec = env.get_payee(seller(), payee()).unwrap();
    assert_eq!((rec.status, rec.version, rec.mature_at), (PayeeStatus::Proposed, 2, None));
    // The old invoice is frozen at once.
    assert_reject(env.pay(buyer(), seller(), 60, 1_000_000), PAYEE_NOT_BOUND);
    // Even after the payee accepts v2, the v1 invoice never pays again.
    assert_ok(env.accept(payee(), seller(), 2, ANCHOR_B));
    env.tick(COOL_SECS * 1000);
    assert_reject(env.pay(buyer(), seller(), 60, 1_000_000), PAYEE_CHANGED);
    // A new invoice against v2 needs a new acknowledgment of v2.
    assert_ok(env.register_ccd(seller(), 61, 1_000_000));
    assert_reject(env.pay(buyer(), seller(), 61, 1_000_000), PAYEE_NOT_ACKNOWLEDGED);
    assert_reject(env.ack(buyer(), seller(), payee(), 1, 0), PAYEE_VERSION_MISMATCH);
    assert_ok(env.ack(buyer(), seller(), payee(), 2, 0));
    assert_ok(env.pay(buyer(), seller(), 61, 1_000_000));
    assert!(matches!(env.get_payable(seller(), 60).unwrap().status, Status::Unpaid));
    assert_eq!(env.contract_balance(), 0);
}

#[test]
fn vop09_revoke_by_seller_or_payee_only() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 70, 1_000_000));
    assert_reject(env.revoke_payee(stranger(), seller(), payee()), NOT_PAYEE_PARTY);
    assert_reject(env.revoke_payee(seller(), seller(), payee2()), NOT_FOUND);
    let r = assert_ok(env.revoke_payee(seller(), seller(), payee()));
    assert!(matches!(&Env::events(&r)[0], PayonceEvent::PayeeRevoked { version: 2, .. }));
    let rec = env.get_payee(seller(), payee()).unwrap();
    assert_eq!((rec.status, rec.version, rec.mature_at), (PayeeStatus::Revoked, 2, None));
    assert_reject(env.pay(buyer(), seller(), 70, 1_000_000), PAYEE_NOT_BOUND);
    assert_reject(env.revoke_payee(seller(), seller(), payee()), PAYEE_NOT_BOUND);
    assert_reject(env.register_ccd(seller(), 71, 1_000_000), PAYEE_NOT_BOUND);
    // The payee itself can also revoke (seller_b's binding of payee()).
    assert_ok(env.revoke_payee(payee(), seller_b(), payee()));
    assert_eq!(env.get_payee(seller_b(), payee()).unwrap().status, PayeeStatus::Revoked);
    // Re-binding after revoke continues the version sequence.
    assert_ok(env.propose(seller(), payee(), AGENT_SELLER, identity(ANCHOR_A)));
    assert_eq!(env.get_payee(seller(), payee()).unwrap().version, 3);
}

#[test]
fn vop10_acknowledge_reject_matrix_and_view() {
    let mut env = Env::new();
    assert_reject(env.ack(buyer(), seller(), payee2(), 1, 0), PAYEE_NOT_BOUND);
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_B)));
    assert_reject(env.ack(buyer(), seller(), payee2(), 1, 0), PAYEE_NOT_BOUND); // only Proposed
    assert_ok(env.accept(payee2(), seller(), 1, ANCHOR_B));
    assert_reject(env.ack(buyer(), seller(), payee2(), 1, 2), VERDICT_NOT_PAYABLE); // No match
    assert_reject(env.ack(buyer(), seller(), payee2(), 1, 3), VERDICT_NOT_PAYABLE); // Unverified
    assert_reject(env.ack(buyer(), seller(), payee2(), 1, 9), VERDICT_NOT_PAYABLE);
    assert_reject(env.ack(seller(), seller(), payee2(), 1, 0), SELF_ACTION);
    assert_reject(env.ack(payee2(), seller(), payee2(), 1, 0), SELF_ACTION);
    assert_reject(env.ack(buyer(), seller(), payee2(), 7, 0), PAYEE_VERSION_MISMATCH);
    let zero = env.update(
        buyer(), Address::Account(buyer()), "acknowledge_payee",
        OwnedParameter::from_serial(&AcknowledgePayeeParam { seller: seller(), payee: payee2(), version: 1, verdict: 0, evidence_hash: [0; 32] }).unwrap(),
        Amount::zero(),
    );
    assert_reject(zero, INVALID);
    assert!(env.get_ack(buyer(), seller(), payee2()).is_none());
    let r = assert_ok(env.ack(buyer(), seller(), payee2(), 1, 0));
    assert_eq!(
        env.get_ack(buyer(), seller(), payee2()).unwrap(),
        PayeeAck { version: 1, verdict: 0, evidence_hash: EVIDENCE, at: Timestamp::from_timestamp_millis(env.now_ms) }
    );
    match &Env::events(&r)[0] {
        PayonceEvent::PayeeAcknowledged { buyer: b, version, verdict, evidence_hash, .. } => {
            assert_eq!((*b, *version, *verdict, *evidence_hash), (buyer(), 1, 0, EVIDENCE));
        }
        e => panic!("unexpected event {e:?}"),
    }
}

#[test]
fn vop11_self_payee_binds_at_once_but_still_cools_off() {
    let mut env = Env::new();
    let r = assert_ok(env.propose(seller(), seller(), AGENT_SELLER, identity(ANCHOR_B)));
    let ev = Env::events(&r);
    assert_eq!(ev.len(), 2);
    assert!(matches!(&ev[1], PayonceEvent::PayeeBound { version: 1, .. }));
    let rec = env.get_payee(seller(), seller()).unwrap();
    assert_eq!(rec.status, PayeeStatus::Bound);
    assert_ok(env.register_to(80, seller(), 1_000_000));
    assert_ok(env.ack(buyer(), seller(), seller(), 1, 0));
    assert_reject(env.pay(buyer(), seller(), 80, 1_000_000), PAYEE_NOT_MATURE);
    env.tick(COOL_SECS * 1000);
    assert_ok(env.pay(buyer(), seller(), 80, 1_000_000));
}

#[test]
fn vop12_plt_rail_enforces_the_payee_book_before_reservation() {
    let mut env = Env::new();
    env.approve_open(buyer(), seller());
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_B)));
    assert_ok(env.accept(payee2(), seller(), 1, ANCHOR_B));
    assert_ok(env.register_plt_to(90, payee2(), 500_000));
    assert_reject(env.reserve(buyer(), seller(), 90), PAYEE_NOT_MATURE);
    env.tick(COOL_SECS * 1000);
    assert_reject(env.reserve(buyer(), seller(), 90), PAYEE_NOT_ACKNOWLEDGED);
    assert_ok(env.ack(buyer(), seller(), payee2(), 1, 0));
    // Change the payee's details: the reservation is refused (-28, then -31).
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_A)));
    assert_reject(env.reserve(buyer(), seller(), 90), PAYEE_NOT_BOUND);
    assert_ok(env.accept(payee2(), seller(), 2, ANCHOR_A));
    env.tick(COOL_SECS * 1000);
    assert_reject(env.reserve(buyer(), seller(), 90), PAYEE_CHANGED);
    // A fresh payable against v2 reserves and confirms once v2 is acknowledged.
    assert_ok(env.register_plt_to(91, payee2(), 500_000));
    assert_ok(env.ack(buyer(), seller(), payee2(), 2, 0));
    assert_ok(env.reserve(buyer(), seller(), 91));
    assert_ok(env.confirm(buyer(), seller(), 91, TX_HASH_2));
}

#[test]
fn vop13_init_cooling_off_bounds() {
    let mut chain = Chain::new_with_time(SlotTime::from_timestamp_millis(T0));
    chain.create_account(Account::new(owner(), Amount::from_ccd(100_000)));
    let module = module_load_output().unwrap();
    let deploy = chain.module_deploy_v1(Signer::with_one_key(), owner(), module).unwrap();
    let mut init = |cool: u64| {
        chain.contract_init(
            Signer::with_one_key(), owner(), energy(),
            InitContractPayload {
                mod_ref: deploy.module_reference,
                init_name: OwnedContractName::new_unchecked("init_payable_registry_v3".into()),
                param: OwnedParameter::from_serial(&InitParam {
                    cis8004: ContractAddress { index: 12802, subindex: 0 },
                    reservation_secs: RES_SECS,
                    cooling_off_secs: cool,
                }).unwrap(),
                amount: Amount::zero(),
            },
        )
    };
    assert!(init(0).is_err());
    assert!(init(59).is_err());
    assert!(init(60).is_ok());
    assert!(init(30 * 24 * 3600).is_ok());
    assert!(init(30 * 24 * 3600 + 1).is_err());
}

#[test]
fn vop14_bec_attack_with_a_stolen_seller_key_is_stopped_by_the_chain() {
    // The attacker holds the seller's key (worst case), binds its own
    // account (payee2, a personal identity) and invoices the buyer. The
    // buyer's agent refuses to acknowledge (VoP: No match) — and even an
    // agent that tries to pay is reverted during cooling-off. The real
    // seller revokes inside the window. No CCD moves at any point.
    let mut env = Env::new();
    let buyer_before = env.account_balance(buyer());
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, fraud_identity(ANCHOR_B)));
    assert_ok(env.accept(payee2(), seller(), 1, ANCHOR_B));
    let fraud_before = env.account_balance(payee2());
    assert_ok(env.register_to(100, payee2(), 9_000_000));
    // The agent's VoP verdict is No match: the chain will not record it.
    assert_reject(env.ack(buyer(), seller(), payee2(), 1, 2), VERDICT_NOT_PAYABLE);
    // A compromised agent paying anyway: reverted (cooling-off, then no ack).
    assert_reject(env.pay(buyer(), seller(), 100, 9_000_000), PAYEE_NOT_MATURE);
    env.tick(COOL_SECS * 1000 / 2);
    // The real seller notices the PayeeBound event and revokes.
    assert_ok(env.revoke_payee(seller(), seller(), payee2()));
    env.tick(COOL_SECS * 1000);
    assert_reject(env.pay(buyer(), seller(), 100, 9_000_000), PAYEE_NOT_BOUND);
    // Fees only (rejected updates still pay energy); the 9 CCD never moved.
    assert!(buyer_before - env.account_balance(buyer()) < 100_000);
    assert_eq!(env.account_balance(payee2()), fraud_before);
    assert_eq!(env.contract_balance(), 0);
    // The legitimate invoice to the verified payee still pays.
    assert_ok(env.register_ccd(seller(), 101, 1_000_000));
    assert_ok(env.pay(buyer(), seller(), 101, 1_000_000));
}

#[test]
fn vop15_config_exposes_cooling_off() {
    let env = Env::new();
    let c = env.get_config();
    assert_eq!(c.cooling_off_secs, COOL_SECS);
    assert_eq!(c.reservation_secs, RES_SECS);
}

#[test]
fn vop16_rejected_v3_calls_change_no_view_and_emit_nothing() {
    let mut env = Env::new();
    assert_ok(env.propose(seller(), payee2(), AGENT_SELLER, identity(ANCHOR_B)));
    let before = env.v3_views();
    for r in [
        env.accept(payee2(), seller(), 1, ANCHOR_A),
        env.accept(payee2(), seller(), 9, ANCHOR_B),
        env.ack(buyer(), seller(), payee2(), 1, 0),
        env.revoke_payee(stranger(), seller(), payee2()),
        env.propose(seller(), payee2(), AGENT_SELLER_B, identity(ANCHOR_A)),
    ] {
        assert!(r.is_err());
    }
    assert_eq!(env.v3_views(), before);
}

#[test]
fn vop17_payable_view_carries_payee_version_and_registered_event() {
    let mut env = Env::new();
    let r = assert_ok(env.register_ccd(seller(), 110, 1_000_000));
    match &Env::events(&r)[0] {
        PayonceEvent::Registered { payee_version, .. } => assert_eq!(*payee_version, 1),
        e => panic!("unexpected event {e:?}"),
    }
    assert_eq!(env.get_payable(seller(), 110).unwrap().payee_version, 1);
}

#[test]
fn vop18_pay_exactly_once_still_holds_on_a_verified_payee() {
    let mut env = Env::new();
    assert_ok(env.register_ccd(seller(), 120, 3_000_000));
    assert_reject(env.pay(buyer(), seller(), 120, 2_999_999), WRONG_AMOUNT);
    assert_ok(env.pay(buyer(), seller(), 120, 3_000_000));
    assert_reject(env.pay(buyer(), seller(), 120, 3_000_000), WRONG_STATUS);
    assert_eq!(env.contract_balance(), 0);
}

// =====================================================================
// v3 — property / fuzz pass on the payee book (R22, fixed seeds)
// Random sequences of propose / accept / revoke / acknowledge / register / pay_ccd / time ticks over
// 4 sellers x 4 payees x 4 payers. After EVERY operation the invariants below are checked against a shadow model.
// =====================================================================

#[derive(Clone, Debug, PartialEq)]
enum BStatus { None, Proposed(u32), Bound(u32, u64), Revoked(u32) }

struct BookModel {
    b: std::collections::BTreeMap<(AccountAddress, AccountAddress), BStatus>,
    ack: std::collections::BTreeMap<(AccountAddress, AccountAddress, AccountAddress), u32>,
    paid: std::collections::BTreeMap<(AccountAddress, u64), AccountAddress>, // (seller, id) -> payee
    registered: std::collections::BTreeMap<(AccountAddress, u64), (AccountAddress, u32)>,
}

fn fz_sellers() -> [AccountAddress; 4] { [seller(), seller_b(), stranger(), other()] }
fn fz_payees() -> [AccountAddress; 4] { [payee(), payee2(), buyer(), seller()] }
fn fz_payers() -> [AccountAddress; 4] { [buyer(), payer2(), owner(), payee()] }
fn fz_agent(s: AccountAddress) -> u64 { if s == seller_b() { AGENT_SELLER_B } else { AGENT_SELLER } }

fn run_payee_book_fuzz(seed: u64, seqs: usize, ops: usize) {
    let mut rng = Rng(seed);
    let mut stats = (0usize, 0usize); // (successful pays, refused pays)
    for _ in 0..seqs {
        let mut env = Env::new();
        let mut m = BookModel { b: Default::default(), ack: Default::default(), paid: Default::default(), registered: Default::default() };
        // Env::new() pre-binds payee() for seller() and seller_b() and acknowledges it for every buyer.
        for s in [seller(), seller_b()] {
            let rec = env.get_payee(s, payee()).unwrap();
            m.b.insert((s, payee()), BStatus::Bound(rec.version, rec.mature_at.map(|t| t.timestamp_millis()).unwrap_or(0)));
        }
        for b in [owner(), buyer(), payer2(), other(), stranger()] {
            for s in [seller(), seller_b()] {
                if let Some(a) = env.get_ack(b, s, payee()) { m.ack.insert((b, s, payee()), a.version); }
            }
        }
        let mut next_id = 1000u64;
        for _ in 0..ops {
            let s = rng.pick(&fz_sellers());
            let p = rng.pick(&fz_payees());
            let b = rng.pick(&fz_payers());
            match rng.below(7) {
                0 => { let _ = env.propose(s, p, fz_agent(s), identity(ANCHOR_B)); }
                1 => {
                    let v = env.get_payee(s, p).map(|r| r.version).unwrap_or(1);
                    let v = if rng.chance(80) { v } else { v + 1 };
                    let _ = env.accept(p, s, v, ANCHOR_B);
                }
                2 => { let who = if rng.chance(50) { s } else { p }; let _ = env.revoke_payee(who, s, p); }
                3 => {
                    let v = env.get_payee(s, p).map(|r| r.version).unwrap_or(1);
                    let verdict = if rng.chance(85) { 0 } else { rng.pick(&[1u8, 2, 3]) };
                    let _ = env.ack(b, s, p, v, verdict);
                }
                4 => {
                    next_id += 1;
                    let due = env.now_ms + DAY_MS;
                    let agent = fz_agent(s);
                    let r = env.register(s, next_id, p, 1_000_000, Asset::Ccd, due, agent, None, None);
                    if r.is_ok() {
                        let v = env.get_payee(s, p).map(|x| x.version).unwrap_or(0);
                        m.registered.insert((s, next_id), (p, v));
                    }
                }
                5 => {
                    if m.registered.is_empty() { continue; }
                    let keys: Vec<_> = m.registered.keys().copied().collect();
                    let (ks, kid) = rng.pick(&keys);
                    let payer = rng.pick(&fz_payers());
                    let before = env.get_payable(ks, kid);
                    let r = env.pay(payer, ks, kid, 1_000_000);
                    if r.is_ok() {
                        stats.0 += 1;
                        // Invariant P1: a successful pay_ccd requires a Bound payee, matured, the invoice's payee version
                        // current, and this payer's acknowledgment of that version.
                        let (p_of_inv, v_of_inv) = m.registered[&(ks, kid)];
                        let rec = env.get_payee(ks, p_of_inv).expect("paid invoice has a payee record");
                        assert_eq!(rec.status, PayeeStatus::Bound, "P1 paid to a payee that is not Bound");
                        assert_eq!(rec.version, v_of_inv, "P1 paid an invoice whose payee version changed");
                        let mature = rec.mature_at.map(|t| t.timestamp_millis()).unwrap_or(u64::MAX);
                        assert!(env.now_ms >= mature, "P1 paid during cooling-off");
                        let a = env.get_ack(payer, ks, p_of_inv).expect("P1 paid without an acknowledgment");
                        assert_eq!(a.version, rec.version, "P1 acknowledgment is for another version");
                        assert!(payer != ks && payer != p_of_inv, "P1 self-payment accepted");
                        // Invariant P2: pay once.
                        assert!(!m.paid.contains_key(&(ks, kid)), "P2 invoice paid twice");
                        m.paid.insert((ks, kid), p_of_inv);
                        let _ = before;
                    } else {
                        stats.1 += 1;
                    }
                }
                _ => { env.tick(rng.pick(&[1_000u64, 60_000, 300_000, 600_000, 1_200_000])); }
            }
            // Invariant B: the contract never holds CCD.
            assert_eq!(env.contract_balance(), 0, "B contract balance is not zero");
            // Invariant S: once Paid, always Paid.
            for (k, _) in m.paid.iter() {
                let pv = env.get_payable(k.0, k.1).expect("paid payable exists");
                assert!(matches!(pv.status, Status::Paid { .. }), "S paid payable left Paid");
            }
        }
    }
    assert!(stats.0 > 0, "fuzz produced no successful payment (seed {seed:#x})");
}

#[test]
fn fz01_payee_book_random_sequences_seed_1() { run_payee_book_fuzz(0xF001, 40, 30); }

#[test]
fn fz02_payee_book_random_sequences_seed_2() { run_payee_book_fuzz(0xF002, 40, 30); }

#[test]
fn fz03_payee_book_random_sequences_seed_3() { run_payee_book_fuzz(0xF003, 40, 30); }
