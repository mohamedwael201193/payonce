// Keyless check of PayOnce's post-quantum receipt co-signature (ML-DSA-65, NIST FIPS 204).
//   node api/scripts/verify-pq.mjs [--api https://payonce-api-n98a.onrender.com] [--pin <public_key_sha256>]
// 1. fetch the public key and the co-signed ledger head; 2. verify the ML-DSA-65 signature;
// 3. read the signed registerData anchor back from the chain (wallet-proxy) and check it carries the same seq + head.
import { createHash } from 'node:crypto';
import { verifyHead } from '../src/pq-receipt.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const API = arg('--api', 'https://payonce-api-n98a.onrender.com');
const PIN = arg('--pin', process.env.PQ_KEY_SHA256 ?? null);
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`${u} -> HTTP ${r.status}`); return r.json(); };

const key = await get(`${API}/api/pq/key`);
const st = await get(`${API}/api/vop/ledger/head`);
const out = [];
const row = (ok, label, detail) => { out.push({ ok, label, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  [${detail}]` : ''}`); };
const pkSha = createHash('sha256').update(Buffer.from(key.public_key_b64, 'base64')).digest('hex');
row(pkSha === key.public_key_sha256, 'Public key bytes hash to the published sha256', pkSha.slice(0, 16));
if (PIN) row(pkSha === PIN, 'Public key equals the pinned key', PIN.slice(0, 16));
row(!!st.pq, 'The ledger head carries a post-quantum co-signature', st.pq?.alg);
if (st.pq) {
  row(verifyHead(st.pq, key.public_key_b64), `${key.alg} (${key.standard}) signature verifies`, st.pq.message.slice(0, 40));
  const [, seq, head, tx] = st.pq.message.split('|');
  if (tx && tx !== '-') {
    const s = await get(`https://wallet-proxy.testnet.concordium.com/v0/submissionStatus/${tx}`);
    const data = String(s.registeredData ?? s.outcome?.registeredData ?? '').toLowerCase();
    const expect = Buffer.concat([Buffer.from('PVOH1'), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(seq)); return b; })(), Buffer.from(head, 'hex')]).toString('hex');
    row(s.status === 'finalized' && s.outcome === 'success', 'The signed anchor transaction is finalized on testnet', `${tx.slice(0, 12)} ${s.status}/${s.outcome}`);
    row(data.includes(expect), 'Its registerData is PVOH1 + the same seq + head', data ? `${data.slice(0, 24)}…` : 'no data');
  }
}
const ok = out.every((r) => r.ok);
console.log(ok ? `\nPQ RECEIPT OK (${out.length}/${out.length})` : `\n${out.filter((r) => r.ok).length} of ${out.length} checks passed`);
process.exit(ok ? 0 : 1);
