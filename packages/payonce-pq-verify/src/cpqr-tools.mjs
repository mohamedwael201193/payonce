// Concordium PQ Release (CPQR-1) agent tools: keygen, sign, verify, vault status.
// Reference implementation by PayOnce, built by devmo: https://github.com/mohamedwael201193/payonce
// Signing is local and stateful (the key file advances before a signature is returned). Nothing here sends a
// transaction: the signed ReleaseParam is submitted by the lock owner's own Concordium wallet.
import fs from 'node:fs';
import * as P from './cpqr.mjs';
import * as M from './cpqr-mandate.mjs';

export const DEFAULT_VAULT = '<13228,0>';
export const DEFAULT_VAULT_V11 = '<13231,0>';
const api0 = (o) => (o.api ?? process.env.PAYONCE_API_URL ?? 'https://payonce-api-n98a.onrender.com').replace(/\/$/, '');
const need = (o, ks) => { for (const k of ks) if (o[k] === undefined || o[k] === null || o[k] === '') throw new Error(`${k} required`); };

/** New CPQR-1 key. Writes the SECRET key file (mode 600, refuses to overwrite) and returns only the public key. */
export function keygenTool({ key_file, height = 10 }) {
  need({ key_file }, ['key_file']);
  if (fs.existsSync(key_file)) throw new Error('key_file exists: refusing to overwrite a stateful one-time key');
  const k = P.keygen({ height: Number(height) });
  P.saveKey(key_file, k.secret);
  return { public_key: k.public, one_time_keys: 2 ** k.public.height, next_leaf: 0, note: 'leaf 0 is used for the registration proof of possession (signRegister)' };
}

/** Registration parameter (proof of possession with leaf 0) for register_pq_key. */
export function signRegisterTool({ key_file, vault = DEFAULT_VAULT, owner }) {
  need({ key_file, owner }, ['key_file', 'owner']);
  const r = P.signRegister({ file: key_file, vault, owner });
  return { entrypoint: 'concordium_pq_vault.register_pq_key', vault, ...r, param_bytes: r.param_hex.length / 2 };
}

/**
 * Sign a release with the next unused one-time key. If `check_api` (default true for the default vault), the
 * digest is cross-checked against the contract's release_digest view via the PayOnce API before signing,
 * and the leaf must equal the on-chain next leaf.
 */
export async function signReleaseTool(a, { fetchImpl = fetch } = {}) {
  const o = { vault: DEFAULT_VAULT, ...a };
  need(o, ['key_file', 'owner', 'lock_id', 'seller', 'payee', 'amount_micro_ccd', 'payable_ref']);
  const key = P.loadKey(o.key_file);
  // Red-team S3: never sign without the gate dry-run. Only the PayOnce API runs it for the reference vault;
  // for any other vault, run attempt_release with a placeholder signature yourself and pass unsafe_skip_dry_run.
  const check = o.check_api ?? o.vault === DEFAULT_VAULT;
  if (!check && o.unsafe_skip_dry_run !== true) throw new Error('refusing to sign without the gate dry-run (attempt_release with a placeholder signature must reject -13)');
  if (key.next_leaf >= 2 ** key.height - 1) throw new Error('the last leaf is reserved for rotate_key: refusing to sign a release');
  let onchain;
  if (check) {
    const q = new URLSearchParams({ lock_id: String(o.lock_id), seller: o.seller, payee: o.payee });
    const r = await fetchImpl(`${api0(o)}/api/cpqr/digest?${q}`, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`digest check: HTTP ${r.status}`);
    onchain = await r.json();
    if (onchain.leaf !== key.next_leaf) throw new Error(`on-chain next leaf ${onchain.leaf} != key file next leaf ${key.next_leaf}: refusing to sign`);
    const local = P.releaseDigest({ vault: o.vault, owner: o.owner, root: key.root, leaf: key.next_leaf, lockId: BigInt(o.lock_id), seller: o.seller, payee: o.payee, amountMicroCcd: BigInt(o.amount_micro_ccd), payableRef: o.payable_ref }).toString('hex');
    if (local !== onchain.contract_digest) throw new Error('digest differs from the contract release_digest view (wrong owner, amount or payable_ref?): refusing to sign');
    if (onchain.gate_ok !== true) throw new Error(`gate dry-run did not reach the signature check (code ${onchain.gate_code ?? 'missing'} ${onchain.gate_reason ?? ''}): a signature now would sit unconsumed in a refused tx. Refusing to sign`);
  }
  const s = P.signRelease({ file: o.key_file, key, vault: o.vault, owner: o.owner, lockId: BigInt(o.lock_id), seller: o.seller, payee: o.payee, amountMicroCcd: BigInt(o.amount_micro_ccd), payableRef: o.payable_ref, leaf: onchain?.leaf });
  return { entrypoint: 'concordium_pq_vault.release', vault: o.vault, lock_id: String(o.lock_id), leaf: s.leaf, digest: s.digest, digest_checked_on_chain: Boolean(check), param_hex: s.param_hex, param_bytes: s.param_bytes, next_leaf: s.leaf + 1 };
}

/** Verify a ReleaseParam. With root/seed/height/amount/payable_ref given: fully local. Otherwise via /api/cpqr/verify.
    Pass network and contract (or version "v1.1") to verify a CPQR-1.1 digest (network id + contract address). */
export async function verifyReleaseTool(a, { fetchImpl = fetch } = {}) {
  need(a, ['param_hex']);
  const amount = a.amount_micro ?? a.amount_micro_ccd;
  const useV11 = a.version === 'v1.1' || a.version === 'v11' || a.network || a.contract;
  if (a.root && a.seed && a.height && amount != null && a.payable_ref && a.owner) {
    if (useV11) {
      const v = M.verifyReleaseV11({ paramHex: a.param_hex, network: a.network ?? M.NETWORK.testnet, contract: a.contract ?? a.vault ?? DEFAULT_VAULT_V11, owner: a.owner, root: a.root, seed: a.seed, height: Number(a.height), amountMicro: BigInt(amount), payableRef: a.payable_ref });
      return { mode: 'local', version: 'CPQR-1.1', ...v };
    }
    const v = P.verifyRelease({ paramHex: a.param_hex, vault: a.vault ?? DEFAULT_VAULT, owner: a.owner, root: a.root, seed: a.seed, height: Number(a.height), amountMicroCcd: BigInt(amount), payableRef: a.payable_ref });
    return { mode: 'local', ...v };
  }
  const r = await fetchImpl(`${api0(a)}/api/cpqr/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ param_hex: a.param_hex, lock_id: a.lock_id, version: a.version }), signal: AbortSignal.timeout(30_000) });
  const js = await r.json();
  if (!r.ok) throw new Error(js?.error?.message ?? `HTTP ${r.status}`);
  return { mode: 'api (on-chain key + lock read by PayOnce; pass root/seed/height/amount/payable_ref/owner to verify fully locally)', ...js };
}

/** Read a CPQR-1.1 mandate from the live contract via the PayOnce API. */
export async function getMandateTool(a, { fetchImpl = fetch } = {}) {
  need(a, ['mandate_id']);
  const r = await fetchImpl(`${api0(a)}/api/cpqr/mandate/${encodeURIComponent(String(a.mandate_id))}`, { signal: AbortSignal.timeout(30_000) });
  const js = await r.json();
  if (!r.ok) throw new Error(js?.error?.message ?? `HTTP ${r.status}`);
  return js;
}

/** Dry-run a pay decision against a CPQR-1.1 mandate (green/red). Never pays. */
export async function checkPaymentTool(a, { fetchImpl = fetch } = {}) {
  need(a, ['mandate_id', 'seller', 'payee', 'amount_micro']);
  const r = await fetchImpl(`${api0(a)}/api/cpqr/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mandate_id: a.mandate_id, nonce: a.nonce, rail: a.rail, seller: a.seller, payee: a.payee, amount_micro: a.amount_micro, reference: a.reference }), signal: AbortSignal.timeout(30_000) });
  const js = await r.json();
  if (!r.ok) throw new Error(js?.error?.message ?? `HTTP ${r.status}`);
  return js;
}

export async function vaultStatusTool(a = {}, { fetchImpl = fetch } = {}) {
  const r = await fetchImpl(`${api0(a)}/api/cpqr/vault`, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`vault status: HTTP ${r.status}`);
  return r.json();
}
