// Cross-chain payee address binding (PVOXB1). Testnet. Optional.
//
// A Concordium payee can bind ONE external address (an EVM account or a Solana account) to itself by signing a
// single statement with BOTH keys:
//   - the foreign key (EVM: EIP-191 personal_sign, secp256k1; Solana: ed25519 over the UTF-8 statement) proves the
//     foreign address holder agrees, checked here and by anyone offline; and
//   - the Concordium wallet (signMessage; keys read from chain) proves the account holder agrees.
// The statement's SHA-256 is anchored on Concordium (registerData "PVOXB1" + sha256(statement), 38 bytes) and chained
// into the verdict ledger. An agent that must pay the same business on another chain (a stablecoin on Base, USDC on
// Solana) can then check that the foreign address belongs to the Concordium payee whose NAME was verified. It does not
// move money across chains and is not a bridge of funds; it binds two identities, nothing more.
import { createHash, randomBytes } from 'node:crypto';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { keccak_256 } from '@noble/hashes/sha3.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{50}$/;
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export const CHAINS = ['evm', 'solana'];

export class XBindError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

export function b58decode(s) {
  let n = 0n; for (const ch of String(s)) { const i = B58.indexOf(ch); if (i < 0) throw new Error('bad base58'); n = n * 58n + BigInt(i); }
  let hex = n.toString(16); if (hex.length % 2) hex = '0' + hex;
  const lead = (String(s).match(/^1*/)?.[0] ?? '').length;
  return Buffer.concat([Buffer.alloc(lead), n === 0n ? Buffer.alloc(0) : Buffer.from(hex, 'hex')]);
}
export function b58encode(buf) {
  let n = BigInt('0x' + (Buffer.from(buf).toString('hex') || '0')); let s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of buf) { if (b === 0) s = '1' + s; else break; }
  return s;
}
/** EIP-55 checksum address from 20 bytes. */
export function evmAddress(bytes20) {
  const hex = Buffer.from(bytes20).toString('hex'); const h = Buffer.from(keccak_256(new TextEncoder().encode(hex))).toString('hex');
  return '0x' + [...hex].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('');
}
export function normalizeAddress(chain, address) {
  const a = String(address ?? '').trim();
  if (chain === 'evm') { if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new XBindError(400, 'bad_address', 'EVM address must be 0x + 40 hex characters.'); return evmAddress(Buffer.from(a.slice(2), 'hex')); }
  if (chain === 'solana') { let b; try { b = b58decode(a); } catch { b = null; } if (!b || b.length !== 32) throw new XBindError(400, 'bad_address', 'Solana address must be a base58 ed25519 public key (32 bytes).'); return a; }
  throw new XBindError(400, 'bad_chain', `chain must be one of ${CHAINS.join(', ')}.`);
}

export function xbindStatement({ account, chain, address, nonce, issuedAt, network = 'testnet' }) {
  return `PayOnce cross-chain payee address (PVOXB1)\nnetwork: ${network}\naccount: ${account}\nchain: ${chain}\naddress: ${address}\nnonce: ${nonce}\nissued: ${issuedAt}`;
}
export const xbindAnchorHex = (statement) => Buffer.concat([Buffer.from('PVOXB1'), Buffer.from(sha(Buffer.from(statement)), 'hex')]).toString('hex');

const sigBytes = (s) => { const t = String(s ?? '').trim(); if (/^(0x)?[0-9a-fA-F]+$/.test(t)) return Buffer.from(t.replace(/^0x/, ''), 'hex'); try { return Buffer.from(t, 'base64'); } catch { return Buffer.alloc(0); } };

/** Verify the FOREIGN key's signature over the statement. Pure and offline: anyone can re-run it. */
export function verifyForeign(chain, address, statement, signature) {
  try {
    const msg = new TextEncoder().encode(statement);
    if (chain === 'evm') {
      const sig = sigBytes(signature); if (sig.length !== 65) return false;
      const v = sig[64] >= 27 ? sig[64] - 27 : sig[64]; if (v !== 0 && v !== 1) return false;
      const digest = keccak_256(Buffer.concat([Buffer.from(`\x19Ethereum Signed Message:\n${msg.length}`), Buffer.from(msg)]));
      const pub = secp256k1.recoverPublicKey(Buffer.concat([Buffer.from([v]), sig.subarray(0, 64)]), digest, { prehash: false });
      const raw = secp256k1.Point.fromBytes(pub).toBytes(false).subarray(1);
      return evmAddress(Buffer.from(keccak_256(raw)).subarray(12)) === normalizeAddress('evm', address);
    }
    if (chain === 'solana') {
      let sig = sigBytes(signature); if (sig.length !== 64) { try { sig = b58decode(String(signature)); } catch { return false; } }
      return sig.length === 64 && ed25519.verify(sig, msg, b58decode(address));
    }
  } catch { /* fall through */ }
  return false;
}

/** deps: { kv: {get, put, putIfAbsent}, verifyWallet(account, message, sig) -> bool, ledger?, send(dataHex) -> {txHash}, now? } */
export function createXBind(deps) {
  const now = deps.now ?? Date.now;
  const TTL = 15 * 60_000;
  const key = (account, chain) => `${account}|${chain}`;

  async function request({ account, chain, address } = {}) {
    if (!ADDR.test(String(account ?? ''))) throw new XBindError(400, 'bad_account', 'account must be a Concordium account address.');
    if (!CHAINS.includes(chain)) throw new XBindError(400, 'bad_chain', `chain must be one of ${CHAINS.join(', ')}.`);
    const addr = normalizeAddress(chain, address);
    const id = randomBytes(12).toString('hex');
    const rec = { id, account, chain, address: addr, nonce: randomBytes(16).toString('hex'), issued_at: new Date(now()).toISOString(), expires_ms: now() + TTL, used: false };
    rec.statement = xbindStatement({ account, chain, address: addr, nonce: rec.nonce, issuedAt: rec.issued_at });
    await deps.kv.put('xbind_req', id, rec);
    const how = chain === 'evm' ? 'EIP-191 personal_sign of the statement with the EVM key (foreign_signature: 0x r||s||v, 65 bytes)' : 'ed25519 signMessage of the UTF-8 statement with the Solana key (foreign_signature: base58, base64 or hex, 64 bytes)';
    return { request_id: id, statement: rec.statement, expires_at: new Date(rec.expires_ms).toISOString(), sign_with: `Sign this statement twice. 1) ${how}. 2) The Concordium wallet signMessage(account, statement) (wallet_signature JSON {credIndex:{keyIndex:hex}}). Then POST /api/xchain/bind/:id/verify.` };
  }

  async function anchor(statement) {
    const k = sha(Buffer.from(statement));
    const have = await deps.kv.get('xbind_anchor', k);
    if (have && have.state !== 'failed_not_sent') return have;
    const rec = { data_hex: xbindAnchorHex(statement), state: 'claimed', tx_hash: null, at: new Date(now()).toISOString() };
    if (have) await deps.kv.put('xbind_anchor', k, rec); else if (!(await deps.kv.putIfAbsent('xbind_anchor', k, rec))) return deps.kv.get('xbind_anchor', k);
    try { const s = await deps.send(rec.data_hex); const d = { ...rec, state: 'sent', tx_hash: s.txHash }; await deps.kv.put('xbind_anchor', k, d); return d; }
    catch (e) { const st = e?.notSent === true ? 'failed_not_sent' : 'unknown'; const d = { ...rec, state: st, note: st === 'unknown' ? 'No answer from the node: status unknown, NOT resent.' : String(e?.message ?? e).slice(0, 160) }; await deps.kv.put('xbind_anchor', k, d); return d; }
  }

  async function verify(id, { foreign_signature, wallet_signature } = {}) {
    const r = await deps.kv.get('xbind_req', String(id ?? ''));
    if (!r) throw new XBindError(404, 'not_found', 'No such binding request.');
    if (r.used) return get(r.account, r.chain);
    if (now() > r.expires_ms) throw new XBindError(410, 'expired', 'This binding request expired; request a new one.');
    if (!verifyForeign(r.chain, r.address, r.statement, foreign_signature)) throw new XBindError(422, 'bad_foreign_signature', `The ${r.chain === 'evm' ? 'EVM' : 'Solana'} signature does not verify for ${r.address} over the statement.`);
    let sig = wallet_signature;
    if (typeof sig === 'string') { try { sig = JSON.parse(sig); } catch { sig = null; } }
    if (!sig || typeof sig !== 'object') throw new XBindError(400, 'bad_wallet_signature', 'wallet_signature is the wallet’s JSON {credIndex: {keyIndex: hex}}.');
    const okW = await deps.verifyWallet(r.account, r.statement, sig).catch(() => false);
    if (!okW) throw new XBindError(422, 'bad_wallet_signature', 'The wallet signature does not verify against the account’s keys on chain.');
    await deps.kv.put('xbind_req', r.id, { ...r, used: true });
    const prev = await deps.kv.get('xchain_payee', key(r.account, r.chain));
    const statement_sha256 = sha(Buffer.from(r.statement));
    const led = deps.ledger ? await deps.ledger.append({ kind: 'xchain_bind', account: r.account, chain: r.chain, address: r.address, statement_sha256 }).catch(() => null) : null;
    const binding = {
      v: 'PVOXB1', account: r.account, chain: r.chain, address: r.address, version: (prev?.version ?? 0) + 1,
      statement: r.statement, statement_sha256, foreign_signature: String(foreign_signature), wallet_signature: sig, bound_at: new Date(now()).toISOString(),
      ledger: led ? { seq: led.seq, entry_hash: led.entry_hash } : null, anchor: null, replaces: prev ? { version: prev.version, address: prev.address } : null,
    };
    await deps.kv.put('xchain_payee', key(r.account, r.chain), binding);
    const a = await anchor(r.statement).catch((e) => ({ state: 'error', note: String(e?.message ?? e).slice(0, 120) }));
    binding.anchor = { state: a?.state ?? null, tx_hash: a?.tx_hash ?? null, data_hex: a?.data_hex ?? xbindAnchorHex(r.statement) };
    await deps.kv.put('xchain_payee', key(r.account, r.chain), binding);
    deps.ledger?.anchorHead?.({ urgent: true }).catch(() => {});
    return binding;
  }

  async function get(account, chain) {
    const b = await deps.kv.get('xchain_payee', key(String(account ?? ''), String(chain ?? '')));
    if (!b) throw new XBindError(404, 'not_bound', `This account has not bound a ${chain} address.`);
    return b;
  }

  /** Summary for check_payee: { evm: {address, anchor_tx}, solana: {...} } */
  async function status(account) {
    const out = {};
    for (const c of CHAINS) { const b = await deps.kv.get('xchain_payee', key(String(account ?? ''), c)).catch(() => null); if (b) out[c] = { address: b.address, version: b.version, bound_at: b.bound_at, anchor_tx: b.anchor?.tx_hash ?? null }; }
    return out;
  }

  return { request, verify, get, status };
}
