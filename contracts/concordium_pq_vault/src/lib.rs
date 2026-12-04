#![no_std]
//! `concordium_pq_vault` — reference vault of **Concordium PQ Release (CPQR-1)**, a PQ-gated release
//! standard any Concordium dApp can adopt (spec: docs/CPQR-1.md). Reference implementation by PayOnce,
//! built by devmo: https://github.com/mohamedwael201193/payonce . Concordium TESTNET.
//!
//! CCD locked in this contract leaves it only through `release` / `attempt_release`, and
//! only when BOTH hold at the moment of release:
//!
//!   (a) VoP gate. The payee is `Bound` and past its cooling-off in the PayOnce payee book
//!       (payable_registry_v3, set at init), and the lock owner has recorded a VoP **Match**
//!       (verdict 0) acknowledgment for exactly that payee version. Read on chain with
//!       `get_payee` + `get_ack` on the book. Close match, No match, Not possible, a
//!       revoked or re-proposed payee: refused.
//!   (b) PQ authorization. A one-time WOTS+ signature (w = 16, n = 32, SHA-256) from the
//!       owner's registered Merkle tree of one-time keys (XMSS-style, height <= 20),
//!       verified in this contract with Concordium's `hash_sha2_256`, over the domain-
//!       separated digest of (vault, owner, root, leaf, lock, seller, payee, amount,
//!       payable_ref). A refund to the lock owner itself needs (b) only. The leaf index must be the owner's next unused leaf: every leaf
//!       authorizes at most one release (replay protection on chain).
//!
//! There is no admin, no upgrade entrypoint and no classical withdrawal path: the owner's
//! Ed25519 account key alone cannot move locked CCD. Key management is hybrid: `register_pq_key`
//! and `rotate_pq_key` are sent by the owner's account (Ed25519) AND carry PQ signatures:
//! registration proves possession of the new tree (leaf 0 signs a keypop digest); rotation is
//! dual-signed (the current tree's next leaf + the new tree's leaf 0). A root is never accepted
//! twice, by any account. Keys carry a CPQR-1 algorithm id (crypto-agility; 1 = WOTS+-SHA256-w16).
//!
//! Ordering rule: every check that can refuse a release runs BEFORE the signature check, and
//! after a valid signature nothing can fail, so a valid one-time signature is never published
//! without its leaf being consumed.

mod wots;
pub use wots::*;

use concordium_std::*;

pub const TAG_RELEASE: &[u8; 24] = b"Concordium/CPQR1/release";
pub const TAG_ROTATE: &[u8; 24] = b"Concordium/CPQR1/rotate\0";
pub const TAG_POP: &[u8; 24] = b"Concordium/CPQR1/keypop\0";
/// CPQR-1 algorithm 1: WOTS+ w=16 n=32 SHA-256, Merkle tree of one-time keys.
pub const ALG_WOTS_SHA256_W16: u8 = 1;
pub const VERDICT_MATCH: u8 = 0;
/// Shown by the `impl_info` view and logged once at init.
pub const IMPL: &str = "PayOnce CPQR-1";
pub const SPEC: &str = "CPQR-1 (Concordium PQ Release) https://github.com/mohamedwael201193/payonce/blob/main/docs/CPQR-1.md";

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
pub struct PqKey {
    /// CPQR-1 algorithm id. 1 = WOTS+ (w=16, n=32, SHA-256) under a Merkle tree. Unknown ids are refused.
    pub alg: u8,
    /// Merkle root of the owner's one-time WOTS+ keys.
    pub root: [u8; 32],
    /// Public seed that tweaks every hash call (SPHINCS+-style).
    pub seed: [u8; 32],
    /// Tree height: 2^height one-time keys.
    pub height: u8,
    /// Next unused leaf. Leaves below it are spent forever.
    pub next_leaf: u32,
    pub registered_at: Timestamp,
    pub rotations: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub enum LockStatus {
    Open,
    Released {
        seller: AccountAddress,
        payee: AccountAddress,
        leaf: u32,
        at: Timestamp,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct Lock {
    pub owner: AccountAddress,
    pub amount: Amount,
    /// Caller-chosen 32-byte reference, e.g. sha256 of the PayOnce payable (book, seller, id).
    pub payable_ref: [u8; 32],
    pub created_at: Timestamp,
    pub status: LockStatus,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serial, Deserial, SchemaType)]
pub struct Stats {
    pub locks: u64,
    pub releases: u64,
    /// Refused `attempt_release` calls, recorded on chain (the public challenge counter).
    pub refused_attempts: u64,
    pub rotations: u64,
}

#[derive(Serial, DeserialWithState)]
#[concordium(state_parameter = "S")]
pub struct State<S = StateApi> {
    pub book: ContractAddress,
    pub keys: StateMap<AccountAddress, PqKey, S>,
    /// Every root ever registered or rotated to, by any account: a root is never accepted twice.
    pub used_roots: StateSet<[u8; 32], S>,
    pub locks: StateMap<u64, Lock, S>,
    pub next_lock: u64,
    pub stats: Stats,
}

// ---------------------------------------------------------------- errors / events

#[derive(Debug, PartialEq, Eq, Clone, Copy, Reject, Serial, SchemaType)]
pub enum Error {
    /// -1
    ParseParams,
    /// -2 only accounts may register, lock or rotate
    NotAccount,
    /// -3
    KeyAlreadyRegistered,
    /// -4 height must be 1..=20, root/seed non-zero
    BadKeyParams,
    /// -5 the owner has no PQ key
    NoPqKey,
    /// -6 lock amount must be > 0
    ZeroAmount,
    /// -7
    LockNotFound,
    /// -8 already released
    LockNotOpen,
    /// -9 leaf below next_leaf: already used (replay)
    LeafUsed,
    /// -10 leaf above next_leaf: out of order
    LeafOutOfOrder,
    /// -11 all 2^height one-time keys used: rotate first
    KeysExhausted,
    /// -12 signature length / path length wrong
    BadSignatureShape,
    /// -13 the WOTS+ signature or Merkle path does not verify
    BadSignature,
    /// -14 the payee book could not be read
    BookUnavailable,
    /// -15 no payee record in the book for (seller, payee)
    PayeeNotInBook,
    /// -16 payee not Bound (proposed or revoked)
    PayeeNotBound,
    /// -17 cooling-off not over
    PayeeNotMature,
    /// -18 the owner has no acknowledgment for this payee
    NoVopAck,
    /// -19 the acknowledgment is not a VoP Match
    VopNotMatch,
    /// -20 the acknowledgment is for an older payee version
    VopAckStale,
    /// -21 CCD transfer failed
    TransferFailed,
    /// -22
    LogFull,
    /// -23 init takes no CCD
    NoInitAmount,
    /// -24 this root was registered before (by any account): one-time keys are never re-armed
    KeyPreviouslyUsed,
    /// -25 unknown CPQR-1 algorithm id
    UnsupportedAlg,
    /// -26 the new key's proof of possession does not verify
    BadProofOfPossession,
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
    /// Logged once by `init`: which payee book gates releases, and the implementation tag.
    Initialized {
        book: ContractAddress,
        r#impl: String,
    },
    PqKeyRegistered {
        owner: AccountAddress,
        alg: u8,
        root: [u8; 32],
        seed: [u8; 32],
        height: u8,
    },
    Locked {
        lock_id: u64,
        owner: AccountAddress,
        amount: Amount,
        payable_ref: [u8; 32],
    },
    Released {
        lock_id: u64,
        owner: AccountAddress,
        seller: AccountAddress,
        payee: AccountAddress,
        amount: Amount,
        leaf: u32,
        digest: [u8; 32],
        /// From the book: the payee's identity proof anchor and the owner's VoP evidence hash
        /// (both zero for a refund to the owner).
        proof_anchor: [u8; 32],
        vop_evidence: [u8; 32],
    },
    Refused {
        lock_id: u64,
        sender: Address,
        /// The `Error` code (e.g. -13 BadSignature, -9 LeafUsed).
        code: i32,
    },
    KeyRotated {
        owner: AccountAddress,
        leaf: u32,
        new_alg: u8,
        new_root: [u8; 32],
        new_seed: [u8; 32],
        new_height: u8,
    },
}

// ---------------------------------------------------------------- parameters

#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct InitParam {
    /// The PayOnce payee book (payable_registry_v3) used for the VoP gate.
    pub book: ContractAddress,
}

#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct RegisterParam {
    pub alg: u8,
    pub root: [u8; 32],
    pub seed: [u8; 32],
    pub height: u8,
    /// Proof of possession: leaf 0 of the new tree signs the keypop digest (vault, owner, alg, root,
    /// seed, height). After registration the next unused leaf is 1.
    pub pop_sig: Vec<[u8; 32]>,
    pub pop_path: Vec<[u8; 32]>,
}

#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct LockParam {
    pub payable_ref: [u8; 32],
}

#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct ReleaseParam {
    pub lock_id: u64,
    pub seller: AccountAddress,
    pub payee: AccountAddress,
    pub leaf: u32,
    /// 67 WOTS+ chain values.
    pub sig: Vec<[u8; 32]>,
    /// `height` Merkle siblings, leaf level first.
    pub path: Vec<[u8; 32]>,
}

#[derive(Debug, Clone, Serial, Deserial, SchemaType)]
pub struct RotateParam {
    pub new_alg: u8,
    pub new_root: [u8; 32],
    pub new_seed: [u8; 32],
    pub new_height: u8,
    /// Old key: its next unused leaf signs the rotate digest.
    pub leaf: u32,
    pub sig: Vec<[u8; 32]>,
    pub path: Vec<[u8; 32]>,
    /// New key: leaf 0 signs its own keypop digest (dual-signed rotation).
    pub new_pop_sig: Vec<[u8; 32]>,
    pub new_pop_path: Vec<[u8; 32]>,
}

#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct DigestQuery {
    pub lock_id: u64,
    pub seller: AccountAddress,
    pub payee: AccountAddress,
    pub leaf: u32,
}

#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct VaultView {
    pub book: ContractAddress,
    pub next_lock: u64,
    pub stats: Stats,
    pub balance: Amount,
}

#[derive(Debug, Serial, Deserial, SchemaType)]
pub enum AttemptOutcome {
    Released,
    Refused { code: i32 },
}

// ---------------------------------------------------------------- digests

/// Message digest signed for a release. Fixed-width fields, distinct 24-byte domain tags.
#[allow(clippy::too_many_arguments)]
pub fn release_digest<S: Sha256 + ?Sized>(
    s: &S,
    vault: ContractAddress,
    owner: &AccountAddress,
    root: &[u8; 32],
    leaf: u32,
    lock_id: u64,
    seller: &AccountAddress,
    payee: &AccountAddress,
    amount: Amount,
    payable_ref: &[u8; 32],
) -> [u8; 32] {
    let mut b = [0u8; 24 + 16 + 32 + 32 + 4 + 8 + 32 + 32 + 8 + 32];
    let mut o = 0;
    let mut put = |x: &[u8]| {
        b[o..o + x.len()].copy_from_slice(x);
        o += x.len();
    };
    put(TAG_RELEASE);
    put(&vault.index.to_le_bytes());
    put(&vault.subindex.to_le_bytes());
    put(&owner.0);
    put(root);
    put(&leaf.to_be_bytes());
    put(&lock_id.to_le_bytes());
    put(&seller.0);
    put(&payee.0);
    put(&amount.micro_ccd.to_le_bytes());
    put(payable_ref);
    s.sha256(&b)
}

#[allow(clippy::too_many_arguments)]
pub fn rotate_digest<S: Sha256 + ?Sized>(
    s: &S,
    vault: ContractAddress,
    owner: &AccountAddress,
    root: &[u8; 32],
    leaf: u32,
    new_alg: u8,
    new_root: &[u8; 32],
    new_seed: &[u8; 32],
    new_height: u8,
) -> [u8; 32] {
    let mut b = [0u8; 24 + 16 + 32 + 32 + 4 + 1 + 32 + 32 + 1];
    let mut o = 0;
    let mut put = |x: &[u8]| {
        b[o..o + x.len()].copy_from_slice(x);
        o += x.len();
    };
    put(TAG_ROTATE);
    put(&vault.index.to_le_bytes());
    put(&vault.subindex.to_le_bytes());
    put(&owner.0);
    put(root);
    put(&leaf.to_be_bytes());
    put(&[new_alg]);
    put(new_root);
    put(new_seed);
    put(&[new_height]);
    s.sha256(&b)
}

/// Proof-of-possession digest, signed by leaf 0 of the tree being registered.
pub fn pop_digest<S: Sha256 + ?Sized>(s: &S, vault: ContractAddress, owner: &AccountAddress, alg: u8, root: &[u8; 32], seed: &[u8; 32], height: u8) -> [u8; 32] {
    let mut b = [0u8; 24 + 16 + 32 + 1 + 32 + 32 + 1];
    b[..24].copy_from_slice(TAG_POP);
    b[24..32].copy_from_slice(&vault.index.to_le_bytes());
    b[32..40].copy_from_slice(&vault.subindex.to_le_bytes());
    b[40..72].copy_from_slice(&owner.0);
    b[72] = alg;
    b[73..105].copy_from_slice(root);
    b[105..137].copy_from_slice(seed);
    b[137] = height;
    s.sha256(&b)
}

/// Checks a new key (alg, params, never used, proof of possession at leaf 0).
#[allow(clippy::too_many_arguments)]
fn check_new_key<C: HasCryptoPrimitives>(host: &Host<State>, crypto: &C, vault: ContractAddress, owner: &AccountAddress, alg: u8, root: &[u8; 32], seed: &[u8; 32], height: u8, sig: &[[u8; 32]], path: &[[u8; 32]]) -> Result<(), Error> {
    ensure!(alg == ALG_WOTS_SHA256_W16, Error::UnsupportedAlg);
    ensure!(height >= 1 && height <= MAX_HEIGHT && *root != [0; 32] && *seed != [0; 32], Error::BadKeyParams);
    ensure!(!host.state().used_roots.contains(root), Error::KeyPreviouslyUsed);
    ensure!(sig.len() == LEN && path.len() == height as usize, Error::BadSignatureShape);
    let s = HostSha(crypto);
    let d = pop_digest(&s, vault, owner, alg, root, seed, height);
    ensure!(verify(&s, seed, root, height, 0, &d, sig, path), Error::BadProofOfPossession);
    Ok(())
}

struct HostSha<'a, C: HasCryptoPrimitives>(&'a C);
impl<C: HasCryptoPrimitives> Sha256 for HostSha<'_, C> {
    fn sha256(&self, data: &[u8]) -> [u8; 32] {
        self.0.hash_sha2_256(data).0
    }
}


// ---------------------------------------------------------------- init

#[init(contract = "concordium_pq_vault", parameter = "InitParam", event = "Event", error = "Error", payable, enable_logger)]
fn init(ctx: &InitContext, state_builder: &mut StateBuilder, amount: Amount, logger: &mut Logger) -> Result<State, Error> {
    ensure!(amount == Amount::zero(), Error::NoInitAmount);
    let p: InitParam = ctx.parameter_cursor().get().map_err(|_| Error::ParseParams)?;
    logger.log(&Event::Initialized { book: p.book, r#impl: String::from(IMPL) })?;
    Ok(State {
        book: p.book,
        keys: state_builder.new_map(),
        used_roots: state_builder.new_set(),
        locks: state_builder.new_map(),
        next_lock: 0,
        stats: Stats::default(),
    })
}

fn sender_account(ctx: &ReceiveContext) -> Result<AccountAddress, Error> {
    match ctx.sender() {
        Address::Account(a) => Ok(a),
        Address::Contract(_) => Err(Error::NotAccount),
    }
}

// ---------------------------------------------------------------- key management

#[receive(contract = "concordium_pq_vault", name = "register_pq_key", parameter = "RegisterParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn register_pq_key(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let owner = sender_account(ctx)?;
    let p: RegisterParam = ctx.parameter_cursor().get().map_err(|_| Error::ParseParams)?;
    ensure!(host.state().keys.get(&owner).is_none(), Error::KeyAlreadyRegistered);
    check_new_key(host, crypto, ctx.self_address(), &owner, p.alg, &p.root, &p.seed, p.height, &p.pop_sig, &p.pop_path)?;
    let now = ctx.metadata().slot_time();
    let st = host.state_mut();
    let _ = st.used_roots.insert(p.root);
    let _ = st.keys.insert(owner, PqKey { alg: p.alg, root: p.root, seed: p.seed, height: p.height, next_leaf: 1, registered_at: now, rotations: 0 });
    logger.log(&Event::PqKeyRegistered { owner, alg: p.alg, root: p.root, seed: p.seed, height: p.height })?;
    Ok(())
}

/// Dual-signed rotation: the CURRENT key signs the rotate digest with its next unused leaf, and the NEW
/// key proves possession with its leaf 0. The account's Ed25519 key alone can never change the PQ key.
#[receive(contract = "concordium_pq_vault", name = "rotate_pq_key", parameter = "RotateParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn rotate_pq_key(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let owner = sender_account(ctx)?;
    let p: RotateParam = ctx.parameter_cursor().get().map_err(|_| Error::ParseParams)?;
    let key = host.state().keys.get(&owner).map(|k| (*k).clone()).ok_or(Error::NoPqKey)?;
    check_leaf(&key, p.leaf)?;
    ensure!(p.sig.len() == LEN && p.path.len() == key.height as usize, Error::BadSignatureShape);
    check_new_key(host, crypto, ctx.self_address(), &owner, p.new_alg, &p.new_root, &p.new_seed, p.new_height, &p.new_pop_sig, &p.new_pop_path)?;
    let s = HostSha(crypto);
    let d = rotate_digest(&s, ctx.self_address(), &owner, &key.root, p.leaf, p.new_alg, &p.new_root, &p.new_seed, p.new_height);
    ensure!(verify(&s, &key.seed, &key.root, key.height, p.leaf, &d, &p.sig, &p.path), Error::BadSignature);
    let now = ctx.metadata().slot_time();
    let st = host.state_mut();
    let _ = st.used_roots.insert(p.new_root);
    let _ = st.keys.insert(owner, PqKey { alg: p.new_alg, root: p.new_root, seed: p.new_seed, height: p.new_height, next_leaf: 1, registered_at: now, rotations: key.rotations + 1 });
    st.stats.rotations += 1;
    logger.log(&Event::KeyRotated { owner, leaf: p.leaf, new_alg: p.new_alg, new_root: p.new_root, new_seed: p.new_seed, new_height: p.new_height })?;
    Ok(())
}

fn check_leaf(key: &PqKey, leaf: u32) -> Result<(), Error> {
    ensure!((key.next_leaf as u64) < (1u64 << key.height), Error::KeysExhausted);
    ensure!(leaf >= key.next_leaf, Error::LeafUsed);
    ensure!(leaf == key.next_leaf, Error::LeafOutOfOrder);
    Ok(())
}

// ---------------------------------------------------------------- lock

#[receive(contract = "concordium_pq_vault", name = "lock", parameter = "LockParam", error = "Error", mutable, payable, enable_logger, return_value = "u64")]
fn lock(ctx: &ReceiveContext, host: &mut Host<State>, amount: Amount, logger: &mut Logger) -> Result<u64, Error> {
    let owner = sender_account(ctx)?;
    let p: LockParam = ctx.parameter_cursor().get().map_err(|_| Error::ParseParams)?;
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

// ---------------------------------------------------------------- release

struct Gate {
    proof_anchor: [u8; 32],
    vop_evidence: [u8; 32],
}

fn read_book<T: Deserial>(host: &Host<State>, entry: &str, param: &impl Serial) -> Result<Option<T>, Error> {
    let book = host.state().book;
    let rv = host
        .invoke_contract_read_only(&book, param, EntrypointName::new_unchecked(entry), Amount::zero())
        .map_err(|_| Error::BookUnavailable)?;
    let mut rv = rv.ok_or(Error::BookUnavailable)?;
    Option::<T>::deserial(&mut rv).map_err(|_| Error::BookUnavailable)
}

fn vop_gate(host: &Host<State>, now: Timestamp, owner: AccountAddress, seller: AccountAddress, payee: AccountAddress) -> Result<Gate, Error> {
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
    Ok(Gate { proof_anchor: rec.identity.proof_anchor, vop_evidence: ack.evidence_hash })
}

/// All checks, in the safe order (signature last). Returns what `commit` needs.
fn check_release<C: HasCryptoPrimitives>(ctx: &ReceiveContext, host: &Host<State>, crypto: &C, p: &ReleaseParam) -> Result<(Lock, Gate, [u8; 32]), Error> {
    let lock = host.state().locks.get(&p.lock_id).map(|l| (*l).clone()).ok_or(Error::LockNotFound)?;
    ensure!(lock.status == LockStatus::Open, Error::LockNotOpen);
    let key = host.state().keys.get(&lock.owner).map(|k| (*k).clone()).ok_or(Error::NoPqKey)?;
    check_leaf(&key, p.leaf)?;
    ensure!(p.sig.len() == LEN && p.path.len() == key.height as usize, Error::BadSignatureShape);
    let now = ctx.metadata().slot_time();
    // Refund: back to the lock owner itself needs only the PQ signature (the owner cannot hold a
    // VoP Match on itself). Any other destination must pass the VoP gate.
    let gate = if p.payee == lock.owner { Gate { proof_anchor: [0; 32], vop_evidence: [0; 32] } } else { vop_gate(host, now, lock.owner, p.seller, p.payee)? };
    let s = HostSha(crypto);
    let d = release_digest(&s, ctx.self_address(), &lock.owner, &key.root, p.leaf, p.lock_id, &p.seller, &p.payee, lock.amount, &lock.payable_ref);
    ensure!(verify(&s, &key.seed, &key.root, key.height, p.leaf, &d, &p.sig, &p.path), Error::BadSignature);
    Ok((lock, gate, d))
}

fn commit(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, p: &ReleaseParam, lock: Lock, gate: Gate, d: [u8; 32]) -> Result<(), Error> {
    let now = ctx.metadata().slot_time();
    {
        let st = host.state_mut();
        if let Some(mut k) = st.keys.get_mut(&lock.owner) {
            k.next_leaf = p.leaf + 1;
        }
        if let Some(mut l) = st.locks.get_mut(&p.lock_id) {
            l.status = LockStatus::Released { seller: p.seller, payee: p.payee, leaf: p.leaf, at: now };
        }
        st.stats.releases += 1;
    }
    host.invoke_transfer(&p.payee, lock.amount).map_err(|_| Error::TransferFailed)?;
    logger.log(&Event::Released {
        lock_id: p.lock_id,
        owner: lock.owner,
        seller: p.seller,
        payee: p.payee,
        amount: lock.amount,
        leaf: p.leaf,
        digest: d,
        proof_anchor: gate.proof_anchor,
        vop_evidence: gate.vop_evidence,
    })?;
    Ok(())
}

/// Strict release: any failed check rejects the transaction with its error code.
#[receive(contract = "concordium_pq_vault", name = "release", parameter = "ReleaseParam", error = "Error", mutable, enable_logger, crypto_primitives)]
fn release(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<(), Error> {
    let p: ReleaseParam = ctx.parameter_cursor().get().map_err(|_| Error::ParseParams)?;
    let (lock, gate, d) = check_release(ctx, host, crypto, &p)?;
    commit(ctx, host, logger, &p, lock, gate, d)
}

/// Challenge release: same checks; a refusal is recorded on chain (counter + `Refused` event)
/// instead of rejecting, so every failed attempt to break the vault stays visible.
#[receive(contract = "concordium_pq_vault", name = "attempt_release", parameter = "ReleaseParam", error = "Error", mutable, enable_logger, crypto_primitives, return_value = "AttemptOutcome")]
fn attempt_release(ctx: &ReceiveContext, host: &mut Host<State>, logger: &mut Logger, crypto: &impl HasCryptoPrimitives) -> Result<AttemptOutcome, Error> {
    let p: ReleaseParam = match ctx.parameter_cursor().get() {
        Ok(p) => p,
        Err(_) => {
            host.state_mut().stats.refused_attempts += 1;
            logger.log(&Event::Refused { lock_id: u64::MAX, sender: ctx.sender(), code: Error::ParseParams.code() })?;
            return Ok(AttemptOutcome::Refused { code: Error::ParseParams.code() });
        }
    };
    match check_release(ctx, host, crypto, &p) {
        Ok((lock, gate, d)) => {
            commit(ctx, host, logger, &p, lock, gate, d)?;
            Ok(AttemptOutcome::Released)
        }
        Err(e) => {
            host.state_mut().stats.refused_attempts += 1;
            logger.log(&Event::Refused { lock_id: p.lock_id, sender: ctx.sender(), code: e.code() })?;
            Ok(AttemptOutcome::Refused { code: e.code() })
        }
    }
}

// ---------------------------------------------------------------- views

#[receive(contract = "concordium_pq_vault", name = "view", return_value = "VaultView", error = "Error")]
fn view(_ctx: &ReceiveContext, host: &Host<State>) -> Result<VaultView, Error> {
    let st = host.state();
    Ok(VaultView { book: st.book, next_lock: st.next_lock, stats: st.stats, balance: host.self_balance() })
}

#[receive(contract = "concordium_pq_vault", name = "get_key", parameter = "AccountAddress", return_value = "Option<PqKey>", error = "Error")]
fn get_key(ctx: &ReceiveContext, host: &Host<State>) -> Result<Option<PqKey>, Error> {
    let a: AccountAddress = ctx.parameter_cursor().get().map_err(|_| Error::ParseParams)?;
    Ok(host.state().keys.get(&a).map(|k| (*k).clone()))
}

#[receive(contract = "concordium_pq_vault", name = "get_lock", parameter = "u64", return_value = "Option<Lock>", error = "Error")]
fn get_lock(ctx: &ReceiveContext, host: &Host<State>) -> Result<Option<Lock>, Error> {
    let id: u64 = ctx.parameter_cursor().get().map_err(|_| Error::ParseParams)?;
    Ok(host.state().locks.get(&id).map(|l| (*l).clone()))
}

/// The digest a signer must sign for (lock, seller, payee, leaf), computed by the contract.
#[receive(contract = "concordium_pq_vault", name = "release_digest", parameter = "DigestQuery", return_value = "[u8; 32]", error = "Error", crypto_primitives)]
fn view_release_digest(ctx: &ReceiveContext, host: &Host<State>, crypto: &impl HasCryptoPrimitives) -> Result<[u8; 32], Error> {
    let q: DigestQuery = ctx.parameter_cursor().get().map_err(|_| Error::ParseParams)?;
    let lock = host.state().locks.get(&q.lock_id).map(|l| (*l).clone()).ok_or(Error::LockNotFound)?;
    let key = host.state().keys.get(&lock.owner).map(|k| (*k).clone()).ok_or(Error::NoPqKey)?;
    Ok(release_digest(&HostSha(crypto), ctx.self_address(), &lock.owner, &key.root, q.leaf, q.lock_id, &q.seller, &q.payee, lock.amount, &lock.payable_ref))
}

#[derive(Debug, Serial, Deserial, SchemaType)]
pub struct ImplInfo {
    pub r#impl: String,
    pub spec: String,
    pub scheme: String,
}

/// Implementation and spec identifiers (CPQR-1 reference implementation by PayOnce, built by devmo).
#[receive(contract = "concordium_pq_vault", name = "impl_info", return_value = "ImplInfo", error = "Error")]
fn impl_info(_ctx: &ReceiveContext, _host: &Host<State>) -> Result<ImplInfo, Error> {
    Ok(ImplInfo {
        r#impl: String::from(IMPL),
        spec: String::from(SPEC),
        scheme: String::from("WOTS+ w=16 n=32 SHA-256, Merkle tree of one-time keys (h<=20), VoP Match gate"),
    })
}
