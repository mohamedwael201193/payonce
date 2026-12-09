#!/usr/bin/env node
// payonce-pq-verify: PayOnce PQ Bridge verifier CLI (Concordium testnet). All crypto runs locally.
//   payonce-pq-verify receipt [--tx <payment tx>] [--q-day] [--tamper] [--json]
//   payonce-pq-verify binding <account> [--json]
//   payonce-pq-verify head [--json]
//   payonce-pq-verify ledger [--json]
//   payonce-pq-verify history [--root <n>] [--record <seq|entry hash|record hash|payment tx>] [--from <n>] [--tamper] [--json]
//   payonce-pq-verify xchain <account> [evm|solana] [--json]
//   payonce-pq-verify cpqr keygen <keyfile> [--height 10]
//   payonce-pq-verify cpqr register <keyfile> --owner <acct> [--vault <i,0>]
//   payonce-pq-verify cpqr sign <keyfile> --owner <acct> --lock <id> --seller <acct> --payee <acct> --amount <microCCD> --ref <hex> [--vault <i,0>]
//   payonce-pq-verify cpqr verify <param_hex> [--lock <id>]
//   payonce-pq-verify cpqr status
//   --api URL (default https://payonce-api-n98a.onrender.com)
import { keygenTool, signRegisterTool, signReleaseTool, verifyReleaseTool, vaultStatusTool } from '../src/cpqr-tools.mjs';
import { checkHistory } from '../src/history.mjs';
import { checkReceipt, checkBinding, checkHead, checkXBinding, checkLedger, DEFAULT_API } from '../src/index.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const has = (k) => argv.includes(k);
const api = arg('--api', DEFAULT_API);
const cmd = argv[0];
const print = (res, title) => {
  if (has('--json')) { console.log(JSON.stringify(res, null, 2)); return; }
  console.log(title + '\n');
  for (const r of res.rows) {
    const mark = has('--q-day') ? (r.survives_q_day ? (r.ok ? 'ok  ' : 'FAIL') : 'gone') : (r.ok ? 'ok  ' : 'FAIL');
    console.log(`${mark}  ${r.label}  (${r.rests_on.join(' + ') || '-'})${r.detail ? `  [${r.detail}]` : ''}`);
  }
  if (has('--q-day')) { const k = res.rows.filter((r) => r.survives_q_day); console.log(`\nQ-DAY: ${k.length} of ${res.total} checks rest only on SHA-256 + ML-DSA + SLH-DSA; ${k.every((r) => r.ok) ? 'all of them pass' : 'SOME FAIL'}.`); }
  else console.log(`\n${res.ok ? 'OK' : 'FAILED'} (${res.passed}/${res.total})`);
};
try {
  if (cmd === 'cpqr') {
    const sub = argv[1]; const out = (r) => { console.log(JSON.stringify(r, null, 2)); process.exit(r.ok === false ? 1 : 0); };
    const vault = arg('--vault', undefined);
    if (sub === 'keygen') out(keygenTool({ key_file: argv[2], height: Number(arg('--height', 10)) }));
    if (sub === 'register') out(signRegisterTool({ key_file: argv[2], owner: arg('--owner'), ...(vault ? { vault } : {}) }));
    if (sub === 'sign') out(await signReleaseTool({ api, key_file: argv[2], owner: arg('--owner'), lock_id: arg('--lock'), seller: arg('--seller'), payee: arg('--payee'), amount_micro_ccd: arg('--amount'), payable_ref: arg('--ref'), ...(vault ? { vault } : {}) }));
    if (sub === 'verify') out(await verifyReleaseTool({ api, param_hex: argv[2], lock_id: arg('--lock', undefined) }));
    if (sub === 'status') out(await vaultStatusTool({ api }));
    console.log('usage: payonce-pq-verify cpqr keygen|register|sign|verify|status ...'); process.exit(2);
  }
  if (cmd === 'receipt') { const r = await checkReceipt({ tx: arg('--tx', null), api, tamper: has('--tamper') }); print(r, `PVOPQ2 payee-proof receipt for payment ${r.tx}${has('--tamper') ? ' (TAMPERED: payee replaced)' : ''}`); process.exit((has('--q-day') ? r.rows.filter((x) => x.survives_q_day).every((x) => x.ok) : r.ok) ? 0 : 1); }
  if (cmd === 'binding' && argv[1]) { const r = await checkBinding({ account: argv[1], api }); print(r, `PVOPB1 PQ payee binding for ${argv[1]}`); process.exit(r.ok ? 0 : 1); }
  if (cmd === 'xchain' && argv[1]) { const chain = argv[2] && !argv[2].startsWith('--') ? argv[2] : 'evm'; const r = await checkXBinding({ account: argv[1], chain, api }); if (r.not_bound) { console.log(`NOT BOUND: ${argv[1]} has no ${chain} address`); process.exit(1); } print(r, `PVOXB1 cross-chain binding ${argv[1]} <-> ${chain} ${r.address}`); process.exit(r.ok ? 0 : 1); }
  if (cmd === 'head') { const r = await checkHead({ api }); print(r, `PVOPQ1 ledger head (seq ${r.seq}) + PVOK1 key anchor`); process.exit(r.ok ? 0 : 1); }
  if (cmd === 'ledger') { const r = await checkLedger({ api }); print(r, `Verdict ledger verify (PVOR1 chain_repair accepted only when both pinned signatures and the PVOR1 anchor check)`); process.exit(r.ok ? 0 : 1); }
  if (cmd === 'history') { const r = await checkHistory({ api, root: arg('--root', null), record: arg('--record', null), from: arg('--from', null), tamper: has('--tamper') }); print(r, `PVOHR1 History Witness: root ${r.root} of ${r.roots}, record ${r.record ?? '-'}${has('--tamper') ? ' (TAMPERED: one byte of the record edited)' : ''}`); process.exit((has('--q-day') ? r.rows.filter((x) => x.survives_q_day).every((x) => x.ok) : r.ok) ? 0 : 1); }
  console.log('usage: payonce-pq-verify cpqr <keygen|register|sign|verify|status> | receipt [--tx <tx>] [--q-day] [--tamper] | binding <account> | head | ledger | history [--root n] [--record id] [--from n] [--tamper] | xchain <account> [evm|solana]   [--json] [--api URL]');
  process.exit(2);
} catch (e) { console.error(String(e?.message ?? e)); process.exit(1); }
