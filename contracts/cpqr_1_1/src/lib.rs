#![no_std]
//! `cpqr_v1_1`: reference implementation of **CPQR-1 v1.1** on Concordium (TESTNET).
//! Reference implementation by PayOnce, built by devmo: https://github.com/mohamedwael201193/payonce
//! Spec: docs/CPQR-1.md. One module, two uses of the same post-quantum signed yes/no:
//!
//! 1. **Reference vault (public break-it challenge).** `lock` holds a testnet bounty; `release` /
//!    `attempt_release` pay it out only on a valid CPQR-1 signature over the exact release AND a VoP
//!    Match on the payee. In production the vault goes away: the same verdict becomes the true/false
//!    condition of a Protocol-Level Lock on a PLT (docs/CPQR-1.md §10).
//! 2. **PQ Agent Mandate (non-custodial).** The verified human, from its own identity-backed account,
//!    gives an AI agent a scoped spend mandate with ONE post-quantum signature. Every payment then gets
//!    a green or red verdict before execution (CIS-8004 agent identity, caps, budget, allowlist, VoP
//!    Match, expiry, key epoch, nonce).
//!     - `pay`       CCD from the agent's OWN account, forwarded in the same transaction on green,
//!                   rejected on red. The only path where the chain itself enforces the limits.
//!     - `authorize` records a decision under the human's post-quantum signed mandate (green consumes
//!                   budget, red is logged). It does not settle or enforce the x402 / PLT payment; there,
//!                   enforcement is the agent's small balance plus the sponsor refusing to co-sign
//!                   without a green verdict, until Protocol-Level Locks ship.
//!
//! v1.1 rules (from the v1 red-team review):
//! * **A valid signature always consumes its leaf**, whether or not the gate then allows the action
//!   (release, mandate, revoke). State- or time-dependent gates run AFTER the signature check and the
//!   leaf consumption; a refusal there is logged and the transaction succeeds, so a signed parameter
//!   can never sit in a refused transaction and be replayed later when the gate turns green.
//! * The last leaf of every tree is reserved for `rotate`, so a key can always be rotated.
//! * Every digest binds the network (`network_id`, the genesis block hash) and this instance.
//! * Parameters are parsed exactly (no trailing bytes). No admin, no upgrade.
//!
//! Key management: `rotate` reveals the committed next key, signed by the current key;
//! `begin_recovery` reveals it without a signature (keys lost or exhausted) and takes effect only
//! after the human's timelock, during which the current key can cancel it. Recovery starts a new
//! epoch: mandates from older epochs turn red.

mod wots;
pub use wots::*;

use concordium_std::*;

pub const TAG_MANDATE: &[u8; 24] = b"Concordium/CPQR1/mandate";
pub const TAG_REVOKE: &[u8; 24] = b"Concordium/CPQR1/revoke\0";
pub const TAG_ROTATE: &[u8; 24] = b"Concordium/CPQR1/rotate2";
pub const TAG_POP: &[u8; 24] = b"Concordium/CPQR1/keypop2";
pub const TAG_COMMIT: &[u8; 24] = b"Concordium/CPQR1/nextkey";
pub const TAG_CANCEL: &[u8; 24] = b"Concordium/CPQR1/cancel\0";
pub const TAG_RELEASE: &[u8; 24] = b"Concordium/CPQR1/release";
pub const ALG_WOTS_SHA256_W16: u8 = 1;
pub const VERDICT_MATCH: u8 = 0;
pub const MIN_HEIGHT: u8 = 2;
pub const MAX_ALLOW: usize = 8;
/// Shortest allowed recovery timelock (testnet). The spec recommends days on mainnet.
pub const MIN_RECOVERY_DELAY_MS: u64 = 60_000;
pub const RAIL_CCD: u8 = 0;
pub const RAIL_X402: u8 = 1;
pub const RAIL_PLT: u8 = 2;
pub const IMPL: &str = "PayOnce CPQR-1 v1.1 (reference vault + PQ Agent Mandate)";
pub const SPEC: &str = "CPQR-1 v1.1 (Concordium PQ Release, PQ Agent Mandate) https://github.com/mohamedwael201193/payonce/blob/main/docs/CPQR-1.md";

// ---------------------------------------------------------------- book mirror (v3 layout)

#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct BookIdentity {
    pub kind: u8,
    pub idp_index: u32,
    pub legal_name_hash: [u8; 32],
    pub country: [u8; 2],
    pub proof_anchor: [u8; 32],
    pub anchor_tx: Option<[u8; 32]>,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub enum BookPayeeStatus {
    Proposed,
    Bound,
    Revoked,
}
#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct BookPayeeRecord {
    pub seller: AccountAddress,
    pub payee: AccountAddress,
    pub identity: BookIdentity,
    pub status: BookPayeeStatus,
    pub version: u32,
    pub proposed_at: Timestamp,
    pub bound_at: Option<Timestamp>,
    pub mature_at: Option<Timestamp>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct BookAck {
    pub version: u32,
    pub verdict: u8,
    pub evidence_hash: [u8; 32],
    pub at: Timestamp,
}
#[derive(Serial)]
struct BookPayeeRef {
    seller: AccountAddress,
    payee: AccountAddress,
}
#[derive(Serial)]
struct BookAckRef {
    buyer: AccountAddress,
    seller: AccountAddress,
    payee: AccountAddress,
}

// ---------------------------------------------------------------- state

#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct KeyParams {
    pub alg: u8,
    pub root: [u8; 32],
    pub seed: [u8; 32],
    pub height: u8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct Recovery {
    pub key: KeyParams,
    pub unlock_at: Timestamp,
    pub started_at: Timestamp,
}

#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct PqKey {
    pub key: KeyParams,
    pub next_leaf: u32,
    /// SHA-256(TAG_COMMIT || alg || root || seed || height) of the human's next key.
    pub next_commit: [u8; 32],
    pub recovery_delay_ms: u64,
    pub recovery: Option<Recovery>,
    pub epoch: u32,
    pub registered_at: Timestamp,
    pub rotations: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct Mandate {
    /// the accountable human (identity-backed Concordium account holding the CPQR-1 key)
    pub owner: AccountAddress,
    pub agent: AccountAddress,
    pub agent_token: u64,
    pub max_total: Amount,
    pub per_payment_cap: Amount,
    pub expiry: Timestamp,
    pub allow: Vec<(AccountAddress, AccountAddress)>,
    pub spent: Amount,
    /// next decision nonce = number of green decisions so far
    pub nonce: u32,
    pub refused: u32,
    pub active: bool,
    pub epoch: u32,
    pub core: [u8; 32],
    pub mldsa_hash: [u8; 32],
    pub leaf: u32,
    pub set_at: Timestamp,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct Stats {
    pub mandates: u64,
    pub revoked: u64,
    pub green: u64,
    pub red: u64,
    pub paid_micro_ccd: u64,
    pub rotations: u64,
    pub recoveries: u64,
    pub locks: u64,
    pub releases: u64,
    /// refused releases (bad signature via attempt_release, or a valid signature whose gate refused)
    pub refused_releases: u64,
    /// valid mandate / revoke signatures whose later checks refused (leaf consumed, nothing set)
    pub refused_mandates: u64,
}

#[derive(Serial, DeserialWithState)]
#[concordium(state_parameter = "S")]
pub struct State<S = StateApi> {
    /// genesis block hash of the network; folded into every digest
    pub network_id: [u8; 32],
    pub book: ContractAddress,
    pub cis8004: ContractAddress,
    pub keys: StateMap<AccountAddress, PqKey, S>,
    pub used_roots: StateSet<[u8; 32], S>,
    pub mandates: StateMap<u64, Mandate, S>,
    pub next_mandate: u64,
    pub locks: StateMap<u64, Lock, S>,
    pub next_lock: u64,
    pub stats: Stats,
}

#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub enum LockStatus {
    Open,
    Released { seller: AccountAddress, payee: AccountAddress, leaf: u32, at: Timestamp },
}
#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct Lock {
    pub owner: AccountAddress,
    pub amount: Amount,
    pub payable_ref: [u8; 32],
    pub created_at: Timestamp,
    pub status: LockStatus,
}

// ---------------------------------------------------------------- errors / events

#[derive(Debug, PartialEq, Eq, Clone, Copy, Reject, Serial, SchemaType)]
pub enum Error {
    /// -1 malformed parameter or trailing bytes
    ParseParams,
    /// -2
    NotAccount,
    /// -3
    KeyAlreadyRegistered,
    /// -4 height 2..=20, non-zero root/seed/commit, delay >= minimum
    BadKeyParams,
    /// -5
    NoPqKey,
    /// -6
    ZeroAmount,
    /// -7 attached CCD differs from the payment amount
    AmountMismatch,
    /// -8 mandate not found
    NotFound,
    /// -9 leaf already used
    LeafUsed,
    /// -10 leaf is not the next unused leaf
    LeafOutOfOrder,
    /// -11 no spendable leaf left (the last leaf is reserved for rotation)
    KeysExhausted,
    /// -12
    BadSignatureShape,
    /// -13
    BadSignature,
    /// -14
    BookUnavailable,
    /// -15
    PayeeNotInBook,
    /// -16
    PayeeNotBound,
    /// -17
    PayeeNotMature,
    /// -18
    NoVopAck,
    /// -19
    VopNotMatch,
    /// -20
    VopAckStale,
    /// -21
    TransferFailed,
    /// -22
    LogFull,
    /// -23 init and non-payment entrypoints take no CCD
    NoInitAmount,
    /// -24 root registered before
    KeyPreviouslyUsed,
    /// -25
    UnsupportedAlg,
    /// -26
    BadProofOfPossession,
    /// -27 the human's own account as payee must also be the seller
    OwnerPaySellerMismatch,
    /// -28 the revealed key does not match the committed next key
    CommitMismatch,
    /// -29 sender is not the mandate's agent account
    NotAgent,
    /// -30 mandate revoked
    Inactive,
    /// -31 mandate expired
    Expired,
    /// -32 amount above the per-payment cap
    OverCap,
    /// -33 amount above the remaining budget
    OverBudget,
    /// -34 (seller, payee) not on the allowlist
    NotAllowed,
    /// -35 mandate from an older key epoch (after a recovery)
    StaleEpoch,
    /// -36 a recovery is already pending / none pending
    RecoveryState,
    /// -37 recovery timelock not over
    Timelocked,
    /// -38 bad mandate shape (allowlist size, caps, zero ML-DSA hash, zero agent token)
    BadShape,
    /// -39 CIS-8004 agent not found or not Active
    AgentNotActive,
    /// -40 the agent account is not the CIS-8004 agent's wallet (or owner, when no wallet is set)
    AgentAccountMismatch,
    /// -41 CIS-8004 registry call failed or returned an unknown shape
    RegistryUnavailable,
    /// -42 nonce is not the mandate's next nonce
    BadNonce,
    /// -43 unknown rail
    BadRail,
    /// -44 a mandate must be submitted by the owner's own (identity-backed) account
    NotOwner,
    /// -45
    LockNotFound,
    /// -46
    LockNotOpen,
}

impl Error {
    pub fn code(self) -> i32 {
        -(self as i32) - 1
    }
}
impl From<LogError> for Error {
    fn from(_: LogError) -> Self {
        Error::LogFull
    }
}

#[derive(Debug, Serial, SchemaType)]
pub enum Event {
    Initialized { network_id: [u8; 32], book: ContractAddress, cis8004: ContractAddress, r#impl: String },
    KeyRegistered { owner: AccountAddress, key: KeyParams, next_commit: [u8; 32], recovery_delay_ms: u64 },
    MandateSet { id: u64, owner: AccountAddress, agent: AccountAddress, agent_token: u64, max_total: Amount, per_payment_cap: Amount, expiry: Timestamp, core: [u8; 32], mldsa_hash: [u8; 32], leaf: u32 },
    MandateRevoked { id: u64, leaf: u32 },
    /// One per authorize / pay. verdict 0 = green, otherwise the refusal code.
    Decision { id: u64, nonce: u32, rail: u8, seller: AccountAddress, payee: AccountAddress, amount: Amount, reference: [u8; 32], verdict: i32, vop_evidence: [u8; 32] },
    KeyRotated { owner: AccountAddress, leaf: u32, key: KeyParams, next_commit: [u8; 32] },
    RecoveryStarted { owner: AccountAddress, key: KeyParams, unlock_at: Timestamp },
    RecoveryCancelled { owner: AccountAddress, leaf: u32 },
    RecoveryFinished { owner: AccountAddress, key: KeyParams, epoch: u32 },
    Locked { lock_id: u64, owner: AccountAddress, amount: Amount, payable_ref: [u8; 32] },
    Released { lock_id: u64, owner: AccountAddress, seller: AccountAddress, payee: AccountAddress, amount: Amount, leaf: u32, digest: [u8; 32], proof_anchor: [u8; 32], vop_evidence: [u8; 32] },
    /// release refused. leaf = Some when a valid signature consumed it (the gate refused afterwards)
    Refused { lock_id: u64, sender: Address, code: i32, leaf: Option<u32> },
    /// a valid set_mandate / revoke signature whose later check refused: the leaf is consumed, nothing else changes
    MandateRefused { owner: AccountAddress, leaf: u32, code: i32 },
}

// ---------------------------------------------------------------- parameters

#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct InitParam {
    /// genesis block hash of the network (testnet / mainnet), bound into every digest
    pub network_id: [u8; 32],
    pub book: ContractAddress,
    /// CIS-8004 Agent Registry (testnet <12802,0>)
    pub cis8004: ContractAddress,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct Sig {
    pub leaf: u32,
    pub sig: Vec<[u8; 32]>,
    pub path: Vec<[u8; 32]>,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct RegisterParam {
    pub key: KeyParams,
    pub next_commit: [u8; 32],
    pub recovery_delay_ms: u64,
    /// leaf 0 of the new tree over the keypop digest
    pub pop: Sig,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct MandateTerms {
    pub agent: AccountAddress,
    /// CIS-8004 Agent Registry token id of the agent
    pub agent_token: u64,
    pub max_total: Amount,
    pub per_payment_cap: Amount,
    pub expiry: Timestamp,
    pub allow: Vec<(AccountAddress, AccountAddress)>,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct SetMandateParam {
    pub owner: AccountAddress,
    pub terms: MandateTerms,
    pub mldsa_hash: [u8; 32],
    pub auth: Sig,
}
/// One intended payment, validated before it executes.
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct Intent {
    pub mandate_id: u64,
    pub nonce: u32,
    pub rail: u8,
    pub seller: AccountAddress,
    pub payee: AccountAddress,
    pub amount: Amount,
    /// x402 payment-requirements hash, PLT transfer memo hash or invoice id
    pub reference: [u8; 32],
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct RevokeParam {
    pub mandate_id: u64,
    pub auth: Sig,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct RotateParam {
    /// must hash to the current `next_commit`
    pub new_key: KeyParams,
    pub new_next_commit: [u8; 32],
    pub auth: Sig,
    pub new_pop: Sig,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct BeginRecoveryParam {
    pub new_key: KeyParams,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct FinishRecoveryParam {
    pub new_next_commit: [u8; 32],
    pub new_pop: Sig,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct CancelRecoveryParam {
    pub auth: Sig,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct LockParam {
    pub payable_ref: [u8; 32],
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct ReleaseParam {
    pub lock_id: u64,
    pub seller: AccountAddress,
    pub payee: AccountAddress,
    pub auth: Sig,
}
#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct DigestQuery {
    pub lock_id: u64,
    pub seller: AccountAddress,
    pub payee: AccountAddress,
    pub leaf: u32,
}
#[derive(Debug, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub enum AttemptOutcome {
    Released,
    /// leaf_consumed: a valid signature was spent and the gate refused afterwards
    Refused { code: i32, leaf_consumed: bool },
}
#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct MandateView {
    pub network_id: [u8; 32],
    pub book: ContractAddress,
    pub cis8004: ContractAddress,
    pub next_mandate: u64,
    pub next_lock: u64,
    pub stats: Stats,
    /// the reference-vault bounty only; mandate payments are never held
    pub balance: Amount,
}

#[derive(Debug, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub enum Verdict {
    Green { nonce: u32, remaining: Amount },
    Red { code: i32 },
}

// ---------------------------------------------------------------- digests

struct Buf {
    b: Vec<u8>,
}
impl Buf {
    fn new(tag: &[u8; 24]) -> Self {
        let mut b = Vec::with_capacity(320);
        b.extend_from_slice(tag);
        Buf { b }
    }
    fn put(mut self, x: &[u8]) -> Self {
        self.b.extend_from_slice(x);
        self
    }
    /// network id, then the instance address: right after the domain tag
    fn at(self, net: &[u8; 32], v: ContractAddress) -> Self {
        self.put(net).put(&v.index.to_le_bytes()).put(&v.subindex.to_le_bytes())
    }
    fn done<S: Sha256 + ?Sized>(self, s: &S) -> [u8; 32] {
        s.sha256(&self.b)
    }
}

pub fn key_commit<S: Sha256 + ?Sized>(s: &S, k: &KeyParams) -> [u8; 32] {
    Buf::new(TAG_COMMIT).put(&[k.alg]).put(&k.root).put(&k.seed).put(&[k.height]).done(s)
}
pub fn pop_digest<S: Sha256 + ?Sized>(s: &S, net: &[u8; 32], at: ContractAddress, owner: &AccountAddress, k: &KeyParams, next_commit: &[u8; 32]) -> [u8; 32] {
    Buf::new(TAG_POP).at(net, at).put(&owner.0).put(&[k.alg]).put(&k.root).put(&k.seed).put(&[k.height]).put(next_commit).done(s)
}
/// Mandate core: what the ML-DSA-65 co-signature covers (independent of the WOTS+ key and leaf).
pub fn mandate_core<S: Sha256 + ?Sized>(s: &S, net: &[u8; 32], at: ContractAddress, owner: &AccountAddress, t: &MandateTerms) -> [u8; 32] {
    let mut b = Buf::new(TAG_MANDATE).at(net, at).put(&owner.0).put(&t.agent.0).put(&t.agent_token.to_le_bytes()).put(&t.max_total.micro_ccd.to_le_bytes()).put(&t.per_payment_cap.micro_ccd.to_le_bytes()).put(&t.expiry.timestamp_millis().to_le_bytes()).put(&[t.allow.len() as u8]);
    for (sl, py) in &t.allow {
        b = b.put(&sl.0).put(&py.0);
    }
    b.done(s)
}
/// WOTS+ digest for a mandate: binds the core, the key root, the leaf and the ML-DSA co-signature hash.
pub fn mandate_digest<S: Sha256 + ?Sized>(s: &S, core: &[u8; 32], root: &[u8; 32], leaf: u32, mldsa_hash: &[u8; 32]) -> [u8; 32] {
    Buf::new(TAG_MANDATE).put(core).put(root).put(&leaf.to_be_bytes()).put(mldsa_hash).done(s)
}
pub fn revoke_digest<S: Sha256 + ?Sized>(s: &S, net: &[u8; 32], at: ContractAddress, owner: &AccountAddress, root: &[u8; 32], leaf: u32, mandate_id: u64) -> [u8; 32] {
    Buf::new(TAG_REVOKE).at(net, at).put(&owner.0).put(root).put(&leaf.to_be_bytes()).put(&mandate_id.to_le_bytes()).done(s)
}
#[allow(clippy::too_many_arguments)]
pub fn rotate_digest<S: Sha256 + ?Sized>(s: &S, net: &[u8; 32], at: ContractAddress, owner: &AccountAddress, root: &[u8; 32], leaf: u32, new_key: &KeyParams, new_next_commit: &[u8; 32]) -> [u8; 32] {
    Buf::new(TAG_ROTATE).at(net, at).put(&owner.0).put(root).put(&leaf.to_be_bytes()).put(&[new_key.alg]).put(&new_key.root).put(&new_key.seed).put(&[new_key.height]).put(new_next_commit).done(s)
}
#[allow(clippy::too_many_arguments)]
pub fn release_digest<S: Sha256 + ?Sized>(s: &S, net: &[u8; 32], at: ContractAddress, owner: &AccountAddress, root: &[u8; 32], leaf: u32, lock_id: u64, seller: &AccountAddress, payee: &AccountAddress, amount: Amount, payable_ref: &[u8; 32]) -> [u8; 32] {
    Buf::new(TAG_RELEASE).at(net, at).put(&owner.0).put(root).put(&leaf.to_be_bytes()).put(&lock_id.to_le_bytes()).put(&seller.0).put(&payee.0).put(&amount.micro_ccd.to_le_bytes()).put(payable_ref).done(s)
}
pub fn cancel_digest<S: Sha256 + ?Sized>(s: &S, net: &[u8; 32], at: ContractAddress, owner: &AccountAddress, root: &[u8; 32], leaf: u32, started_at: Timestamp) -> [u8; 32] {
    Buf::new(TAG_CANCEL).at(net, at).put(&owner.0).put(root).put(&leaf.to_be_bytes()).put(&started_at.timestamp_millis().to_le_bytes()).done(s)
}

struct HostSha<'a, C: HasCryptoPrimitives>(&'a C);
impl<C: HasCryptoPrimitives> Sha256 for HostSha<'_, C> {
    fn sha256(&self, data: &[u8]) -> [u8; 32] {
        self.0.hash_sha2_256(data).0
    }
}

// ---------------------------------------------------------------- helpers

/// Parse the whole parameter: trailing bytes are refused.
fn parse<T: Deserial>(ctx: &ReceiveContext) -> Result<T, Error> {
    let mut c = ctx.parameter_cursor();
    let v = T::deserial(&mut c).map_err(|_| Error::ParseParams)?;
    ensure!(c.cursor_position() == c.size(), Error::ParseParams);
    Ok(v)
}

fn sender_account(ctx: &ReceiveContext) -> Result<AccountAddress, Error> {
    match ctx.sender() {
        Address::Account(a) => Ok(a),
        Address::Contract(_) => Err(Error::NotAccount),
    }
}

fn key_net(host: &Host<State>) -> [u8; 32] {
    host.state().network_id
}

fn get_key(host: &Host<State>, owner: &AccountAddress) -> Result<PqKey, Error> {
    host.state().keys.get(owner).map(|k| (*k).clone()).ok_or(Error::NoPqKey)
}

/// Spendable leaves: 1 ..= 2^h - 2. The last leaf (2^h - 1) is reserved for `rotate`.
fn check_spend_leaf(key: &PqKey, a: &Sig) -> Result<(), Error> {
    ensure!((key.next_leaf as u64) < (1u64 << key.key.height) - 1, Error::KeysExhausted);
    check_leaf_order(key, a)
}
fn check_any_leaf(key: &PqKey, a: &Sig) -> Result<(), Error> {
    ensure!((key.next_leaf as u64) < (1u64 << key.key.height), Error::KeysExhausted);
    check_leaf_order(key, a)
}
fn check_leaf_order(key: &PqKey, a: &Sig) -> Result<(), Error> {
    ensure!(a.leaf >= key.next_leaf, Error::LeafUsed);
    ensure!(a.leaf == key.next_leaf, Error::LeafOutOfOrder);
    ensure!(a.sig.len() == LEN && a.path.len() == key.key.height as usize, Error::BadSignatureShape);
    Ok(())
}
fn verify_auth<C: HasCryptoPrimitives>(crypto: &C, key: &PqKey, a: &Sig, d: &[u8; 32]) -> Result<(), Error> {
    ensure!(verify(&HostSha(crypto), &key.key.seed, &key.key.root, key.key.height, a.leaf, d, &a.sig, &a.path), Error::BadSignature);
    Ok(())
}
fn consume_leaf(host: &mut Host<State>, owner: &AccountAddress, leaf: u32) {
    if let Some(mut k) = host.state_mut().keys.get_mut(owner) {
        k.next_leaf = leaf + 1;
    }
}

fn check_new_key<C: HasCryptoPrimitives>(host: &Host<State>, crypto: &C, at: ContractAddress, owner: &AccountAddress, k: &KeyParams, next_commit: &[u8; 32], pop: &Sig) -> Result<(), Error> {
    ensure!(k.alg == ALG_WOTS_SHA256_W16, Error::UnsupportedAlg);
    ensure!(k.height >= MIN_HEIGHT && k.height <= MAX_HEIGHT && k.root != [0; 32] && k.seed != [0; 32] && *next_commit != [0; 32], Error::BadKeyParams);
    ensure!(!host.state().used_roots.contains(&k.root), Error::KeyPreviouslyUsed);
    ensure!(pop.leaf == 0 && pop.sig.len() == LEN && pop.path.len() == k.height as usize, Error::BadSignatureShape);
    let s = HostSha(crypto);
    let d = pop_digest(&s, &host.state().network_id, at, owner, k, next_commit);
    ensure!(verify(&s, &k.seed, &k.root, k.height, 0, &d, &pop.sig, &pop.path), Error::BadProofOfPossession);
    Ok(())
}

fn read_book<T: Deserial>(host: &Host<State>, entry: &str, param: &impl Serial) -> Result<Option<T>, Error> {
    let book = host.state().book;
    let rv = host.invoke_contract_read_only(&book, param, EntrypointName::new_unchecked(entry), Amount::zero()).map_err(|_| Error::BookUnavailable)?;
    let mut rv = rv.ok_or(Error::BookUnavailable)?;
    Option::<T>::deserial(&mut rv).map_err(|_| Error::BookUnavailable)
}

/// VoP gate. Payment to the human's own account: seller must be the human, no book lookup. Otherwise the
/// payee must be Bound, matured, and acknowledged with a Match by the owner for the current version.
fn vop_gate(host: &Host<State>, now: Timestamp, owner: AccountAddress, seller: AccountAddress, payee: AccountAddress) -> Result<[u8; 32], Error> {
    if payee == owner {
        ensure!(seller == owner, Error::OwnerPaySellerMismatch);
        return Ok([0; 32]);
    }
    let rec: BookPayeeRecord = read_book(host, "get_payee", &BookPayeeRef { seller, payee })?.ok_or(Error::PayeeNotInBook)?;
    ensure!(rec.seller == seller && rec.payee == payee, Error::BookUnavailable);
    ensure!(rec.status == BookPayeeStatus::Bound, Error::PayeeNotBound);
    match rec.mature_at {
        Some(m) if m <= now => {}
        _ => return Err(Error::PayeeNotMature),
    }
    let ack: BookAck = read_book(host, "get_ack", &BookAckRef { buyer: owner, seller, payee })?.ok_or(Error::NoVopAck)?;
    ensure!(ack.version == rec.version, Error::VopAckStale);
    ensure!(ack.verdict == VERDICT_MATCH, Error::VopNotMatch);
    Ok(ack.evidence_hash)
}

/// CIS-8004 `agentOf(token)`: Active (0), and `agent` is its wallet (or its owner, when no wallet is set). Fails closed.
fn check_agent(host: &Host<State>, token: u64, agent: AccountAddress) -> Result<(), Error> {
    let mut param = [0u8; 9];
    param[0] = 8;
    param[1..9].copy_from_slice(&token.to_le_bytes());
    let reg = host.state().cis8004;
    let rv = host.invoke_contract_raw_read_only(&reg, Parameter::new_unchecked(&param), EntrypointName::new_unchecked("agentOf"), Amount::zero()).map_err(|_| Error::RegistryUnavailable)?;
    let mut rv = rv.ok_or(Error::RegistryUnavailable)?;
    let size = rv.size() as usize;
    let mut b = vec![0u8; size];
    ensure!(rv.read(&mut b).map_err(|_| Error::RegistryUnavailable)? == size, Error::RegistryUnavailable);
    let (owner, wallet, status) = parse_agent_view(&b).ok_or(Error::RegistryUnavailable)?.ok_or(Error::AgentNotActive)?;
    ensure!(status == 0, Error::AgentNotActive);
    ensure!(wallet.unwrap_or(owner) == agent, Error::AgentAccountMismatch);
    Ok(())
}

/// CIS-8004 `agentOf` return: Option<AgentView>. Outer None = no such agent -> Some(None).
/// Layout (same reader as the payee book): tag, token id (9), owner (32), Option<String> uri,
/// Option<hash>, Option<external ref>, Option<wallet>, status u8.
pub fn parse_agent_view(b: &[u8]) -> Option<Option<(AccountAddress, Option<AccountAddress>, u8)>> {
    let mut r = Rd { b, pos: 0 };
    if r.u8()? == 0 {
        return Some(None);
    }
    r.take(9)?;
    let mut owner = [0u8; 32];
    owner.copy_from_slice(r.take(32)?);
    if r.u8()? == 1 {
        let n = r.u32()? as usize;
        r.take(n)?;
    }
    if r.u8()? == 1 {
        r.take(32)?;
    }
    if r.u8()? == 1 {
        r.take(16)?;
        if r.u8()? != 0 {
            return None;
        }
        for _ in 0..2 {
            let n = r.u32()? as usize;
            r.take(n)?;
        }
        let n = r.u32()? as usize;
        r.take(n)?;
    }
    let wallet = if r.u8()? == 1 {
        let mut w = [0u8; 32];
        w.copy_from_slice(r.take(32)?);
        Some(AccountAddress(w))
    } else {
        None
    };
    let status = r.u8()?;
    Some(Some((AccountAddress(owner), wallet, status)))
}
struct Rd<'a> {
    b: &'a [u8],
    pos: usize,
}
impl<'a> Rd<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let end = self.pos.checked_add(n)?;
        let s = self.b.get(self.pos..end)?;
        self.pos = end;
        Some(s)
    }
    fn u8(&mut self) -> Option<u8> {
        Some(self.take(1)?[0])
    }
    fn u32(&mut self) -> Option<u32> {
        let s = self.take(4)?;
        Some(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
    }
}

// ---------------------------------------------------------------- init / keys

#[init(contract = "cpqr_v1_1", parameter = "InitParam", event = "Event", error = "Error", enable_logger)]
fn init(ctx: &InitContext, state_builder: &mut StateBuilder, logger: &mut Logger) -> Result<State, Error> {
    let mut c = ctx.parameter_cursor();
    let p = InitParam::deserial(&mut c).map_err(|_| Error::ParseParams)?;
    ensure!(c.cursor_position() == c.size(), Error::ParseParams);
    ensure!(p.network_id != [0; 32], Error::ParseParams);
    logger.log(&Event::Initialized { network_id: p.network_id, book: p.book, cis8004: p.cis8004, r#impl: String::from(IMPL) })?;
    Ok(State { network_id: p.network_id, book: p.book, cis8004: p.cis8004, keys: state_builder.new_map(), used_roots: state_builder.new_set(), mandates: state_builder.new_map(), next_mandate: 0, locks: state_builder.new_map(), next_lock: 0, stats: Stats::default() })
}

#[receive(contract = "cpqr_v1_1", name = "register_pq_key", parameter = "RegisterParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn register_pq_key(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let owner = sender_account(ctx)?;
    let p: RegisterParam = parse(ctx)?;
    ensure!(host.state().keys.get(&owner).is_none(), Error::KeyAlreadyRegistered);
    ensure!(p.recovery_delay_ms >= MIN_RECOVERY_DELAY_MS, Error::BadKeyParams);
    check_new_key(host, crypto, ctx.self_address(), &owner, &p.key, &p.next_commit, &p.pop)?;
    let now = ctx.metadata().slot_time();
    let st = host.state_mut();
    let _ = st.used_roots.insert(p.key.root);
    let _ = st.keys.insert(owner, PqKey { key: p.key.clone(), next_leaf: 1, next_commit: p.next_commit, recovery_delay_ms: p.recovery_delay_ms, recovery: None, epoch: 0, registered_at: now, rotations: 0 });
    logger.log(&Event::KeyRegistered { owner, key: p.key, next_commit: p.next_commit, recovery_delay_ms: p.recovery_delay_ms })?;
    Ok(())
}

/// Planned rotation: reveals the committed next key, signed by the current key (the reserved last
/// leaf works too), plus the new key's proof of possession and its own next commitment.
#[receive(contract = "cpqr_v1_1", name = "rotate", parameter = "RotateParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn rotate(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let owner = sender_account(ctx)?;
    let p: RotateParam = parse(ctx)?;
    let key = get_key(host, &owner)?;
    check_any_leaf(&key, &p.auth)?;
    let s = HostSha(crypto);
    ensure!(key_commit(&s, &p.new_key) == key.next_commit, Error::CommitMismatch);
    check_new_key(host, crypto, ctx.self_address(), &owner, &p.new_key, &p.new_next_commit, &p.new_pop)?;
    let d = rotate_digest(&s, &key_net(host), ctx.self_address(), &owner, &key.key.root, p.auth.leaf, &p.new_key, &p.new_next_commit);
    verify_auth(crypto, &key, &p.auth, &d)?;
    install_key(host, &owner, &key, p.new_key.clone(), p.new_next_commit, false);
    logger.log(&Event::KeyRotated { owner, leaf: p.auth.leaf, key: p.new_key, next_commit: p.new_next_commit })?;
    Ok(())
}

fn install_key(host: &mut Host<State>, owner: &AccountAddress, old: &PqKey, k: KeyParams, next_commit: [u8; 32], recovery: bool) {
    let st = host.state_mut();
    let _ = st.used_roots.insert(k.root);
    let epoch = if recovery { old.epoch + 1 } else { old.epoch };
    let _ = st.keys.insert(*owner, PqKey { key: k, next_leaf: 1, next_commit, recovery_delay_ms: old.recovery_delay_ms, recovery: None, epoch, registered_at: old.registered_at, rotations: old.rotations + 1 });
    if recovery {
        st.stats.recoveries += 1;
    } else {
        st.stats.rotations += 1;
    }
}

/// Emergency path for lost or exhausted keys: reveal the committed next key. Takes effect only
/// after the timelock; the current key can cancel it meanwhile.
#[receive(contract = "cpqr_v1_1", name = "begin_recovery", parameter = "BeginRecoveryParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn begin_recovery(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let owner = sender_account(ctx)?;
    let p: BeginRecoveryParam = parse(ctx)?;
    let key = get_key(host, &owner)?;
    ensure!(key.recovery.is_none(), Error::RecoveryState);
    ensure!(key_commit(&HostSha(crypto), &p.new_key) == key.next_commit, Error::CommitMismatch);
    ensure!(!host.state().used_roots.contains(&p.new_key.root), Error::KeyPreviouslyUsed);
    let now = ctx.metadata().slot_time();
    let unlock_at = Timestamp::from_timestamp_millis(now.timestamp_millis().saturating_add(key.recovery_delay_ms));
    if let Some(mut k) = host.state_mut().keys.get_mut(&owner) {
        k.recovery = Some(Recovery { key: p.new_key.clone(), unlock_at, started_at: now });
    }
    logger.log(&Event::RecoveryStarted { owner, key: p.new_key, unlock_at })?;
    Ok(())
}

#[receive(contract = "cpqr_v1_1", name = "cancel_recovery", parameter = "CancelRecoveryParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn cancel_recovery(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let owner = sender_account(ctx)?;
    let p: CancelRecoveryParam = parse(ctx)?;
    let key = get_key(host, &owner)?;
    let rec = key.recovery.clone().ok_or(Error::RecoveryState)?;
    check_any_leaf(&key, &p.auth)?;
    let d = cancel_digest(&HostSha(crypto), &key_net(host), ctx.self_address(), &owner, &key.key.root, p.auth.leaf, rec.started_at);
    verify_auth(crypto, &key, &p.auth, &d)?;
    if let Some(mut k) = host.state_mut().keys.get_mut(&owner) {
        k.next_leaf = p.auth.leaf + 1;
        k.recovery = None;
    }
    logger.log(&Event::RecoveryCancelled { owner, leaf: p.auth.leaf })?;
    Ok(())
}

#[receive(contract = "cpqr_v1_1", name = "finish_recovery", parameter = "FinishRecoveryParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn finish_recovery(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let owner = sender_account(ctx)?;
    let p: FinishRecoveryParam = parse(ctx)?;
    let key = get_key(host, &owner)?;
    let rec = key.recovery.clone().ok_or(Error::RecoveryState)?;
    ensure!(ctx.metadata().slot_time() >= rec.unlock_at, Error::Timelocked);
    check_new_key(host, crypto, ctx.self_address(), &owner, &rec.key, &p.new_next_commit, &p.new_pop)?;
    install_key(host, &owner, &key, rec.key.clone(), p.new_next_commit, true);
    logger.log(&Event::RecoveryFinished { owner, key: rec.key, epoch: key.epoch + 1 })?;
    Ok(())
}


// ---------------------------------------------------------------- PQ agent mandates

/// Returns Some(id) on success, None when a valid signature was spent but a later check refused
/// (expiry, CIS-8004 agent identity): the leaf is consumed and a `MandateRefused` event says why.
#[receive(contract = "cpqr_v1_1", name = "set_mandate", parameter = "SetMandateParam", error = "Error", mutable, enable_logger, crypto_primitives, return_value = "Option<u64>")]
fn set_mandate(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<Option<u64>, Error> {
    let p: SetMandateParam = parse(ctx)?;
    // the verified human signs twice: the account's Ed25519 transaction signature and the PQ signature
    ensure!(ctx.sender() == Address::Account(p.owner), Error::NotOwner);
    let t = &p.terms;
    // static shape of the signed terms: can never turn valid later, so refusing here publishes nothing reusable
    ensure!(!t.allow.is_empty() && t.allow.len() <= MAX_ALLOW && p.mldsa_hash != [0; 32] && t.agent_token != 0, Error::BadShape);
    ensure!(t.max_total > Amount::zero() && t.per_payment_cap > Amount::zero() && t.per_payment_cap <= t.max_total, Error::BadShape);
    ensure!(t.allow.iter().all(|(sl, py)| *py != p.owner || *sl == p.owner), Error::OwnerPaySellerMismatch);
    let key = get_key(host, &p.owner)?;
    check_spend_leaf(&key, &p.auth)?;
    let s = HostSha(crypto);
    let core = mandate_core(&s, &key_net(host), ctx.self_address(), &p.owner, t);
    let d = mandate_digest(&s, &core, &key.key.root, p.auth.leaf, &p.mldsa_hash);
    verify_auth(crypto, &key, &p.auth, &d)?;
    // a valid signature always consumes its leaf
    consume_leaf(host, &p.owner, p.auth.leaf);
    let now = ctx.metadata().slot_time();
    let gate = if t.expiry > now { check_agent(host, t.agent_token, t.agent) } else { Err(Error::Expired) };
    if let Err(e) = gate {
        host.state_mut().stats.refused_mandates += 1;
        logger.log(&Event::MandateRefused { owner: p.owner, leaf: p.auth.leaf, code: e.code() })?;
        return Ok(None);
    }
    let id = host.state().next_mandate;
    let m = Mandate { owner: p.owner, agent: t.agent, agent_token: t.agent_token, max_total: t.max_total, per_payment_cap: t.per_payment_cap, expiry: t.expiry, allow: t.allow.clone(), spent: Amount::zero(), nonce: 0, refused: 0, active: true, epoch: key.epoch, core, mldsa_hash: p.mldsa_hash, leaf: p.auth.leaf, set_at: now };
    let st = host.state_mut();
    let _ = st.mandates.insert(id, m);
    st.next_mandate += 1;
    st.stats.mandates += 1;
    logger.log(&Event::MandateSet { id, owner: p.owner, agent: t.agent, agent_token: t.agent_token, max_total: t.max_total, per_payment_cap: t.per_payment_cap, expiry: t.expiry, core, mldsa_hash: p.mldsa_hash, leaf: p.auth.leaf })?;
    Ok(Some(id))
}

fn load_mandate(host: &Host<State>, id: u64) -> Result<Mandate, Error> {
    host.state().mandates.get(&id).map(|m| (*m).clone()).ok_or(Error::NotFound)
}

/// Pre-execution validation of one intended payment. Returns the VoP evidence hash on green.
fn evaluate(host: &Host<State>, now: Timestamp, m: &Mandate, i: &Intent) -> Result<[u8; 32], Error> {
    ensure!(i.rail <= RAIL_PLT, Error::BadRail);
    ensure!(m.active, Error::Inactive);
    ensure!(now < m.expiry, Error::Expired);
    let key = get_key(host, &m.owner)?;
    ensure!(m.epoch == key.epoch, Error::StaleEpoch);
    ensure!(i.amount > Amount::zero(), Error::ZeroAmount);
    ensure!(i.nonce == m.nonce, Error::BadNonce);
    ensure!(i.amount <= m.per_payment_cap, Error::OverCap);
    ensure!(i.amount.micro_ccd <= m.max_total.micro_ccd - m.spent.micro_ccd, Error::OverBudget);
    ensure!(m.allow.iter().any(|(sl, py)| *sl == i.seller && *py == i.payee), Error::NotAllowed);
    check_agent(host, m.agent_token, m.agent)?;
    vop_gate(host, now, m.owner, i.seller, i.payee)
}

fn record_green(host: &mut Host<State>, i: &Intent) {
    let st = host.state_mut();
    if let Some(mut mm) = st.mandates.get_mut(&i.mandate_id) {
        mm.spent = Amount::from_micro_ccd(mm.spent.micro_ccd + i.amount.micro_ccd);
        mm.nonce += 1;
    }
    st.stats.green += 1;
}

fn decision(i: &Intent, verdict: i32, ev: [u8; 32]) -> Event {
    Event::Decision { id: i.mandate_id, nonce: i.nonce, rail: i.rail, seller: i.seller, payee: i.payee, amount: i.amount, reference: i.reference, verdict, vop_evidence: ev }
}

/// Read-only verdict for an intended payment (anyone may ask; nothing is recorded).
#[receive(contract = "cpqr_v1_1", name = "check", parameter = "Intent", return_value = "Verdict", error = "Error")]
fn check(ctx: &ReceiveContext, host: &Host<State>) -> Result<Verdict, Error> {
    let i: Intent = parse(ctx)?;
    let m = match load_mandate(host, i.mandate_id) {
        Ok(m) => m,
        Err(e) => return Ok(Verdict::Red { code: e.code() }),
    };
    Ok(match evaluate(host, ctx.metadata().slot_time(), &m, &i) {
        Ok(_) => Verdict::Green { nonce: m.nonce, remaining: Amount::from_micro_ccd(m.max_total.micro_ccd - m.spent.micro_ccd - i.amount.micro_ccd) },
        Err(e) => Verdict::Red { code: e.code() },
    })
}

/// The agent records a decision before settling elsewhere (x402, PLT). Green consumes budget and
/// the nonce; red is logged with its code and changes nothing else. Only the agent account may call.
#[receive(contract = "cpqr_v1_1", name = "authorize", parameter = "Intent", return_value = "Verdict", error = "Error", mutable, enable_logger)]
fn authorize(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger) -> Result<Verdict, Error> {
    let i: Intent = parse(ctx)?;
    let m = load_mandate(host, i.mandate_id)?;
    ensure!(ctx.sender() == Address::Account(m.agent), Error::NotAgent);
    match evaluate(host, ctx.metadata().slot_time(), &m, &i) {
        Ok(ev) => {
            record_green(host, &i);
            logger.log(&decision(&i, 0, ev))?;
            Ok(Verdict::Green { nonce: i.nonce, remaining: Amount::from_micro_ccd(m.max_total.micro_ccd - m.spent.micro_ccd - i.amount.micro_ccd) })
        }
        Err(e) => {
            let st = host.state_mut();
            if let Some(mut mm) = st.mandates.get_mut(&i.mandate_id) {
                mm.refused += 1;
            }
            st.stats.red += 1;
            logger.log(&decision(&i, e.code(), [0; 32]))?;
            Ok(Verdict::Red { code: e.code() })
        }
    }
}

/// CCD rail: the agent attaches the amount from ITS OWN account; green forwards it to the payee in
/// the same transaction, red rejects the transaction so nothing moves. The contract keeps nothing.
#[receive(contract = "cpqr_v1_1", name = "pay", parameter = "Intent", error = "Error", mutable, payable, enable_logger)]
fn pay(ctx: &ReceiveContext, host: &mut Host<State>, attached: Amount, logger: &mut Logger) -> Result<(), Error> {
    let i: Intent = parse(ctx)?;
    let m = load_mandate(host, i.mandate_id)?;
    ensure!(ctx.sender() == Address::Account(m.agent), Error::NotAgent);
    ensure!(i.rail == RAIL_CCD, Error::BadRail);
    ensure!(attached == i.amount, Error::AmountMismatch);
    let ev = evaluate(host, ctx.metadata().slot_time(), &m, &i)?;
    record_green(host, &i);
    host.state_mut().stats.paid_micro_ccd += i.amount.micro_ccd;
    host.invoke_transfer(&i.payee, i.amount).map_err(|_| Error::TransferFailed)?;
    logger.log(&decision(&i, 0, ev))?;
    Ok(())
}

#[receive(contract = "cpqr_v1_1", name = "revoke_mandate", parameter = "RevokeParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn revoke_mandate(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let p: RevokeParam = parse(ctx)?;
    let m = load_mandate(host, p.mandate_id)?;
    let key = get_key(host, &m.owner)?;
    check_spend_leaf(&key, &p.auth)?;
    let d = revoke_digest(&HostSha(crypto), &key_net(host), ctx.self_address(), &m.owner, &key.key.root, p.auth.leaf, p.mandate_id);
    verify_auth(crypto, &key, &p.auth, &d)?;
    // a valid signature always consumes its leaf; revoking an already inactive mandate is logged
    consume_leaf(host, &m.owner, p.auth.leaf);
    if !m.active {
        host.state_mut().stats.refused_mandates += 1;
        logger.log(&Event::MandateRefused { owner: m.owner, leaf: p.auth.leaf, code: Error::Inactive.code() })?;
        return Ok(());
    }
    let st = host.state_mut();
    if let Some(mut mm) = st.mandates.get_mut(&p.mandate_id) {
        mm.active = false;
    }
    st.stats.revoked += 1;
    logger.log(&Event::MandateRevoked { id: p.mandate_id, leaf: p.auth.leaf })?;
    Ok(())
}

// ---------------------------------------------------------------- reference vault (public break-it challenge)

/// Lock a testnet bounty under the sender's registered CPQR-1 key.
#[receive(contract = "cpqr_v1_1", name = "lock", parameter = "LockParam", error = "Error", mutable, payable, enable_logger, return_value = "u64")]
fn lock(ctx: &ReceiveContext, host: &mut Host<State>, amount: Amount, logger: &mut Logger) -> Result<u64, Error> {
    let owner = sender_account(ctx)?;
    let p: LockParam = parse(ctx)?;
    ensure!(amount > Amount::zero(), Error::ZeroAmount);
    ensure!(host.state().keys.get(&owner).is_some(), Error::NoPqKey);
    let id = host.state().next_lock;
    let now = ctx.metadata().slot_time();
    let st = host.state_mut();
    let _ = st.locks.insert(id, Lock { owner, amount, payable_ref: p.payable_ref, created_at: now, status: LockStatus::Open });
    st.next_lock += 1;
    st.stats.locks += 1;
    logger.log(&Event::Locked { lock_id: id, owner, amount, payable_ref: p.payable_ref })?;
    Ok(id)
}

struct Gate {
    proof_anchor: [u8; 32],
    vop_evidence: [u8; 32],
}

/// Gate after the signature: lock still open; to the owner itself only with seller == owner (refund);
/// otherwise the payee must be Bound, matured and acknowledged with a VoP Match by the owner.
fn release_gate(host: &Host<State>, now: Timestamp, lock: &Lock, p: &ReleaseParam) -> Result<Gate, Error> {
    ensure!(lock.status == LockStatus::Open, Error::LockNotOpen);
    if p.payee == lock.owner {
        ensure!(p.seller == lock.owner, Error::OwnerPaySellerMismatch);
        return Ok(Gate { proof_anchor: [0; 32], vop_evidence: [0; 32] });
    }
    let rec: BookPayeeRecord = read_book(host, "get_payee", &BookPayeeRef { seller: p.seller, payee: p.payee })?.ok_or(Error::PayeeNotInBook)?;
    let ev = vop_gate(host, now, lock.owner, p.seller, p.payee)?;
    Ok(Gate { proof_anchor: rec.identity.proof_anchor, vop_evidence: ev })
}

/// Err = refused before any leaf was spent (no valid signature); Ok(Refused{leaf_consumed: true}) =
/// a valid signature was spent and the gate refused; Ok(Released) = paid out.
fn try_release<C: HasCryptoPrimitives>(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &C, p: &ReleaseParam) -> Result<AttemptOutcome, Error> {
    let lock = host.state().locks.get(&p.lock_id).map(|l| (*l).clone()).ok_or(Error::LockNotFound)?;
    let key = get_key(host, &lock.owner)?;
    // 1. next unused leaf, never the reserved last leaf
    check_spend_leaf(&key, &p.auth)?;
    // 2. signature first
    let s = HostSha(crypto);
    let d = release_digest(&s, &key_net(host), ctx.self_address(), &lock.owner, &key.key.root, p.auth.leaf, p.lock_id, &p.seller, &p.payee, lock.amount, &lock.payable_ref);
    verify_auth(crypto, &key, &p.auth, &d)?;
    // 3. a valid signature always consumes its leaf
    consume_leaf(host, &lock.owner, p.auth.leaf);
    // 4. gate; a refusal keeps the lock open and is recorded
    let now = ctx.metadata().slot_time();
    let gate = match release_gate(host, now, &lock, p) {
        Ok(g) => g,
        Err(e) => {
            host.state_mut().stats.refused_releases += 1;
            logger.log(&Event::Refused { lock_id: p.lock_id, sender: ctx.sender(), code: e.code(), leaf: Some(p.auth.leaf) })?;
            return Ok(AttemptOutcome::Refused { code: e.code(), leaf_consumed: true });
        }
    };
    {
        let st = host.state_mut();
        if let Some(mut l) = st.locks.get_mut(&p.lock_id) {
            l.status = LockStatus::Released { seller: p.seller, payee: p.payee, leaf: p.auth.leaf, at: now };
        }
        st.stats.releases += 1;
    }
    host.invoke_transfer(&p.payee, lock.amount).map_err(|_| Error::TransferFailed)?;
    logger.log(&Event::Released { lock_id: p.lock_id, owner: lock.owner, seller: p.seller, payee: p.payee, amount: lock.amount, leaf: p.auth.leaf, digest: d, proof_anchor: gate.proof_anchor, vop_evidence: gate.vop_evidence })?;
    Ok(AttemptOutcome::Released)
}

/// Release: an invalid signature rejects the transaction (nothing spent). A valid signature always
/// consumes its leaf; if the gate then refuses, the transaction succeeds with `Refused` and the lock stays open.
#[receive(contract = "cpqr_v1_1", name = "release", parameter = "ReleaseParam", error = "Error", mutable, enable_logger, crypto_primitives, return_value = "AttemptOutcome")]
fn release(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<AttemptOutcome, Error> {
    let p: ReleaseParam = parse(ctx)?;
    try_release(ctx, host, logger, crypto, &p)
}

/// Challenge entrypoint: never rejects, so every failed attempt to break the vault is recorded on chain.
#[receive(contract = "cpqr_v1_1", name = "attempt_release", parameter = "ReleaseParam", error = "Error", mutable, enable_logger, crypto_primitives, return_value = "AttemptOutcome")]
fn attempt_release(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<AttemptOutcome, Error> {
    let (lock_id, r) = match parse::<ReleaseParam>(ctx) {
        Ok(p) => (p.lock_id, try_release(ctx, host, logger, crypto, &p)),
        Err(e) => (u64::MAX, Err(e)),
    };
    match r {
        Err(e) => {
            host.state_mut().stats.refused_releases += 1;
            logger.log(&Event::Refused { lock_id, sender: ctx.sender(), code: e.code(), leaf: None })?;
            Ok(AttemptOutcome::Refused { code: e.code(), leaf_consumed: false })
        }
        ok => ok,
    }
}

#[receive(contract = "cpqr_v1_1", name = "get_lock", parameter = "u64", return_value = "Option<Lock>", error = "Error")]
fn view_lock(ctx: &ReceiveContext, host: &Host<State>) -> Result<Option<Lock>, Error> {
    let id: u64 = parse(ctx)?;
    Ok(host.state().locks.get(&id).map(|l| (*l).clone()))
}

/// The digest a signer must sign for (lock, seller, payee, leaf), computed by the contract.
#[receive(contract = "cpqr_v1_1", name = "release_digest", parameter = "DigestQuery", return_value = "[u8; 32]", error = "Error", crypto_primitives)]
fn view_release_digest(ctx: &ReceiveContext, host: &Host<State>, crypto: &impl HasCryptoPrimitives) -> Result<[u8; 32], Error> {
    let q: DigestQuery = parse(ctx)?;
    let lock = host.state().locks.get(&q.lock_id).map(|l| (*l).clone()).ok_or(Error::LockNotFound)?;
    let key = get_key(host, &lock.owner)?;
    Ok(release_digest(&HostSha(crypto), &key_net(host), ctx.self_address(), &lock.owner, &key.key.root, q.leaf, q.lock_id, &q.seller, &q.payee, lock.amount, &lock.payable_ref))
}

// ---------------------------------------------------------------- views

#[receive(contract = "cpqr_v1_1", name = "view", return_value = "MandateView", error = "Error")]
fn view(_ctx: &ReceiveContext, host: &Host<State>) -> Result<MandateView, Error> {
    let st = host.state();
    Ok(MandateView { network_id: st.network_id, book: st.book, cis8004: st.cis8004, next_mandate: st.next_mandate, next_lock: st.next_lock, stats: st.stats, balance: host.self_balance() })
}
#[receive(contract = "cpqr_v1_1", name = "get_key", parameter = "AccountAddress", return_value = "Option<PqKey>", error = "Error")]
fn view_key(ctx: &ReceiveContext, host: &Host<State>) -> Result<Option<PqKey>, Error> {
    let a: AccountAddress = parse(ctx)?;
    Ok(host.state().keys.get(&a).map(|k| (*k).clone()))
}
#[receive(contract = "cpqr_v1_1", name = "get_mandate", parameter = "u64", return_value = "Option<Mandate>", error = "Error")]
fn view_mandate(ctx: &ReceiveContext, host: &Host<State>) -> Result<Option<Mandate>, Error> {
    let id: u64 = parse(ctx)?;
    Ok(host.state().mandates.get(&id).map(|m| (*m).clone()))
}

#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct ImplInfo {
    pub r#impl: String,
    pub spec: String,
    pub scheme: String,
}
#[receive(contract = "cpqr_v1_1", name = "impl_info", return_value = "ImplInfo", error = "Error")]
fn impl_info(_ctx: &ReceiveContext, _host: &Host<State>) -> Result<ImplInfo, Error> {
    Ok(ImplInfo {
        r#impl: String::from(IMPL),
        spec: String::from(SPEC),
        scheme: String::from("reference vault (testnet bounty) + non-custodial mandate; valid signature always consumes its leaf; network-bound digests; WOTS+ w=16 n=32 SHA-256 Merkle (h 2..20) on chain; ML-DSA-65 co-signature hash anchored; CIS-8004 agent identity; VoP Match gate"),
    })
}
