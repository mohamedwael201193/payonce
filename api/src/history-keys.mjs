// Signer for PVOHR1 history roots and PVOK2 owner bindings: ML-DSA-65 (FIPS 204, category 3) and
// SLH-DSA-SHA2-192s (FIPS 205, category 3), so both families sit at the same security level.
// The keys are loaded the same way as the PVOPQ2 record keys and never leave this process; only public keys and
// their SHA-256 fingerprints are served.
import { createHash, hkdfSync } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_192s } from '@noble/post-quantum/slh-dsa.js';

export const ML_ALG = 'ML-DSA-65';
export const SLH192_ALG = 'SLH-DSA-SHA2-192s';
const INFO = 'payonce/history-root/slh-dsa-sha2-192s/v1';
const fp = (pk) => createHash('sha256').update(Buffer.from(pk)).digest('hex');

export function slh192KeysFrom({ seedHex, secret }) {
  let ikm;
  if (seedHex && /^[0-9a-fA-F]{64}$/.test(seedHex)) ikm = Buffer.from(seedHex, 'hex');
  else if (secret) ikm = Buffer.from(String(secret));
  else return null;
  const k = slh_dsa_sha2_192s.keygen(new Uint8Array(Buffer.from(hkdfSync('sha256', ikm, Buffer.from('payonce'), Buffer.from(INFO), 72))));
  return { publicKey: k.publicKey, secretKey: k.secretKey };
}

export function publicInfo(alg, pk) {
  const b = Buffer.from(pk);
  return { alg, standard: alg === ML_ALG ? 'NIST FIPS 204' : 'NIST FIPS 205', category: 3, public_key_b64: b.toString('base64'), public_key_sha256: fp(b), bytes: b.length };
}

/** ML-DSA-65 + SLH-DSA-SHA2-192s over the exact UTF-8 message. */
export function sign2(ml, slh, message) {
  const m = new TextEncoder().encode(message);
  return [
    { alg: ML_ALG, standard: 'NIST FIPS 204', family: 'lattice', signature_b64: Buffer.from(ml_dsa65.sign(m, ml.secretKey)).toString('base64'), public_key_sha256: fp(ml.publicKey) },
    { alg: SLH192_ALG, standard: 'NIST FIPS 205', family: 'hash-based', signature_b64: Buffer.from(slh_dsa_sha2_192s.sign(m, slh.secretKey)).toString('base64'), public_key_sha256: fp(slh.publicKey) },
  ];
}

export function verify2(sig, message, publicKeyB64) {
  try {
    const impl = sig?.alg === ML_ALG ? ml_dsa65 : sig?.alg === SLH192_ALG ? slh_dsa_sha2_192s : null;
    if (!impl) return false;
    return impl.verify(new Uint8Array(Buffer.from(sig.signature_b64, 'base64')), new TextEncoder().encode(message), new Uint8Array(Buffer.from(publicKeyB64, 'base64')));
  } catch { return false; }
}
