// Keyless check of a post-quantum signed payee record (PVOPQ2): ML-DSA-65 + SLH-DSA over a record that pins the payment and
// the payee binding to their Concordium blocks.
//   node api/scripts/verify-pq-receipt.mjs [--tx <payment tx>] [--api URL] [--pin-ml <sha256>] [--pin-slh <sha256>] [--q-day] [--tamper]
// --q-day   assume Ed25519 and discrete-log ZK are broken: show which checks still stand (only SHA-256 + PQ signatures).
// --tamper  change the payee inside the record before verifying: it no longer matches the PQ-signed hash (must FAIL).
import { verifyReceipt } from '../src/pq-verify.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const API = arg('--api', 'https://payonce-api-n98a.onrender.com');
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(`${u} -> HTTP ${r.status}`); return r.json(); };
let tx = arg('--tx', null);
if (!tx) { const l = await get(`${API}/api/pq/receipts`); tx = l.items?.[0]?.tx; if (!tx) { console.log('No receipts yet.'); process.exit(1); } }
const key = await get(`${API}/api/pq/key`);
const receipt = await get(`${API}/api/pq/receipt/${tx}`);
if (has('--tamper')) { receipt.record.payment.payee = receipt.record.payment.payer; console.log('TAMPER: record.payment.payee replaced with the payer\n'); }
const led = (await get(`${API}/api/vop/ledger?from=${receipt.ledger.seq}&limit=1`)).entries?.[0] ?? null;
const chain = (h) => get(`https://wallet-proxy.testnet.concordium.com/v0/submissionStatus/${h}`);
const res = await verifyReceipt(receipt, { ml_b64: key.public_key_b64, slh_b64: key.slh?.public_key_b64, pin_ml: arg('--pin-ml', process.env.PQ_KEY_SHA256), pin_slh: arg('--pin-slh', process.env.PQ_SLH_KEY_SHA256) }, { chain, ledgerEntry: led });
console.log(`Payment ${tx}\n`);
for (const r of (has('--q-day') ? res.q_day : res.rows)) {
  const mark = has('--q-day') ? (r.survives ? (r.ok ? 'ok  ' : 'FAIL') : 'gone') : (r.ok ? 'ok  ' : 'FAIL');
  console.log(`${mark}  ${r.label}  (${r.rests_on.join(' + ')})${r.detail ? `  [${r.detail}]` : ''}`);
}
if (has('--q-day')) {
  const kept = res.q_day.filter((r) => r.survives);
  const okKept = kept.every((r) => r.ok);
  console.log(`\nQ-DAY: ${kept.length} of ${res.q_day.length} checks rest only on SHA-256 + ML-DSA + SLH-DSA; ${okKept ? 'all of them pass' : 'SOME FAIL'}.`);
  console.log('Still provable: this exact payment record, its payee, amount, verdict and the block hashes it was read from.');
  console.log('Not provable by itself any more: a NEW Ed25519 signature or ZK proof (that is Concordium\'s migration).');
  process.exit(okKept ? 0 : 1);
}
const n = res.rows.filter((r) => r.ok).length;
console.log(res.ok ? `\nPOST-QUANTUM SIGNED RECEIPT OK (${n}/${res.rows.length})` : `\n${n} of ${res.rows.length} checks passed`);
process.exit(res.ok ? 0 : 1);
