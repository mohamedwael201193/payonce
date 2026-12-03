// Crypto-agile receipts: a post-quantum co-signature on the verdict ledger head (testnet).
//
// Why: PayOnce evidence is meant to be kept for years (EU AI Act Art. 12: >= 6 months; AML records: 5-10 years).
// Its integrity already rests on SHA-256 (hash-chained ledger + registerData PVOH1 anchors), which a quantum computer
// does not break in practice. What a quantum computer would break is a classical signature over "PayOnce issued this
// verdict". So the ledger head is ALSO signed with ML-DSA-65 (NIST FIPS 204, lattice-based), next to the chain anchor.
//
// Limits (stated, not hidden): Concordium account signatures (Ed25519) and identity proofs are not post-quantum;
// PayOnce cannot change that. This makes PayOnce's own verdict records verifiable after Q-day; it does not make
// payments quantum-safe.
import { createHash, hkdfSync } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

export const PQ_ALG = 'ML-DSA-65';
export const PQ_STANDARD = 'NIST FIPS 204';
const INFO = 'payonce/pq-receipt/ml-dsa-65/v1';

/** The exact bytes that are signed for a ledger head. */
export function headMessage({ seq, hash, anchor_tx = null }) {
  return `PVOPQ1|${Number(seq)}|${String(hash).toLowerCase()}|${anchor_tx ? String(anchor_tx).toLowerCase() : '-'}`;
}

/** Deterministic key pair from a 32-byte seed (hex) or derived (HKDF-SHA256) from another server secret. */
export function pqKeysFrom({ seedHex, secret }) {
  let seed;
  if (seedHex && /^[0-9a-fA-F]{64}$/.test(seedHex)) seed = Buffer.from(seedHex, 'hex');
  else if (secret) seed = Buffer.from(hkdfSync('sha256', Buffer.from(String(secret)), Buffer.from('payonce'), Buffer.from(INFO), 32));
  else return null;
  const k = ml_dsa65.keygen(new Uint8Array(seed));
  return { publicKey: k.publicKey, secretKey: k.secretKey };
}

export function publicKeyInfo(keys) {
  const pk = Buffer.from(keys.publicKey);
  return { alg: PQ_ALG, standard: PQ_STANDARD, public_key_b64: pk.toString('base64'), public_key_sha256: createHash('sha256').update(pk).digest('hex'), bytes: pk.length };
}

export function signHead(keys, head) {
  const msg = headMessage(head);
  const sig = ml_dsa65.sign(new TextEncoder().encode(msg), keys.secretKey);
  return { alg: PQ_ALG, standard: PQ_STANDARD, message: msg, signature_b64: Buffer.from(sig).toString('base64'), public_key_sha256: createHash('sha256').update(Buffer.from(keys.publicKey)).digest('hex') };
}

/** Keyless check: anyone with the public key verifies the signed message. */
export function verifyHead({ message, signature_b64 }, publicKeyB64) {
  try {
    return ml_dsa65.verify(new Uint8Array(Buffer.from(signature_b64, 'base64')), new TextEncoder().encode(message), new Uint8Array(Buffer.from(publicKeyB64, 'base64')));
  } catch { return false; }
}
