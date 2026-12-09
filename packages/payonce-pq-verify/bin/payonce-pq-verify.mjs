#!/usr/bin/env node
// payonce-pq-verify: PayOnce PQ Bridge verifier CLI (Concordium testnet). All crypto runs locally.
//   payonce-pq-verify receipt [--tx <payment tx>] [--q-day] [--tamper] [--json]
//   payonce-pq-verify binding <account> [--json]
//   payonce-pq-verify head [--json]
//   payonce-pq-verify ledger [--json]
//   payonce-pq-verify cosign [payable_id|seller:payable_id|pay_ccd tx] [--tamper] [--json]   PVOCS1 co-signer approval: signature, registry reads, ledger entry, history root
//   payonce-pq-verify history [--latest] [--root <n>] [--record <seq|entry hash|record hash|payment tx>] [--from <n>] [--tamper] [--json]
//   payonce-pq-verify history --network mainnet [--tx <anchor tx>] [--json]   history root anchored on Concordium mainnet (registry <10082,0>, agent #5729)
//   payonce-pq-verify xchain <account> [evm|solana] [--json]
//   payonce-pq-verify cpqr keygen <keyfile> [--height 10]
//   payonce-pq-verify cpqr register <keyfile> --owner <acct> [--vault <i,0>]
//   payonce-pq-verify cpqr sign <keyfile> --owner <acct> --lock <id> --seller <acct> --payee <acct> --amount <microCCD> --ref <hex> [--vault <i,0>]
//   payonce-pq-verify cpqr verify <param_hex> [--lock <id>]
//   payonce-pq-verify cpqr status
//   payonce-pq-verify all [--json]
//       all 8 checks in one run: demo + attacks + reconcile (chain re-derivations: native node -> public endpoints
//       (wallet-proxy/CCDScan, not operated by PayOnce) -> PayOnce relay last; every row prints its source; one block
//       hash is cross-checked) and history + receipt + binding + head + ledger (signatures verified locally).
//   payonce-pq-verify demo | attacks | reconcile [--head <anchor tx>] [--node host:port | --grpc-web URL] [--json]
//       chain-only: reads a Concordium testnet node and nothing else (also installed as `payonce-verify`)
//   --api URL (default https://payonce-api-n98a.onrender.com)
import { keygenTool, signRegisterTool, signReleaseTool, verifyReleaseTool, vaultStatusTool } from '../src/cpqr-tools.mjs';
import { checkHistory } from '../src/history.mjs';
import { checkCosign } from '../src/cosign.mjs';
import { checkMainnetAnchor } from '../src/mainnet-anchor.mjs';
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
const table = (rows, cols) => {
  const w = cols.map(([h, f]) => Math.max(h.length, ...rows.map((r) => String(f(r)).length)));
  const line = (cells) => cells.map((c, i) => String(c).padEnd(w[i])).join('  ');
  console.log(line(cols.map(([h]) => h))); console.log(w.map((n) => '-'.repeat(n)).join('  '));
  for (const r of rows) console.log(line(cols.map(([, f]) => f(r))));
};
try {
  if (cmd === 'all') {
    const t0 = Date.now();
    const { nodeClient, demo, attacks, reconcile, DEFAULT_NODE, DEFAULT_GRPC_WEB, nativeNodeReachable, loadProof } = await import('../src/chain-verify.mjs');
    const { httpsChainClient, crossCheckBlockHash } = await import('../src/https-chain.mjs');
    const { layeredClient } = await import('../src/layered.mjs');
    const node = arg('--node', DEFAULT_NODE);
    const sources = [];
    const nativeUp = await nativeNodeReachable(node);
    if (nativeUp) sources.push({ name: 'native', client: nodeClient({ node }) });
    sources.push({ name: 'public', client: httpsChainClient() });
    sources.push({ name: 'relay', client: nodeClient({ grpcWeb: arg('--grpc-web', DEFAULT_GRPC_WEB) }) });
    const c = layeredClient(sources);
    const order = `${nativeUp ? `native node ${node}` : `native node ${node} (did not answer within 5 s)`} -> public wallet-proxy/CCDScan -> PayOnce relay`;
    const yes = (b) => (b ? 'PASS' : 'FAIL');
    const part = async (name, f) => { const s = Date.now(); try { return { name, ...(await f()), secs: (Date.now() - s) / 1000 }; } catch (e) { return { name, ok: false, error: String(e?.message ?? e).slice(0, 200), rows: [], passed: 0, total: 0, secs: (Date.now() - s) / 1000 }; } };
    const d = await part('demo', () => demo(c));
    const a = await part('attacks', () => attacks(c));
    const r = await part('reconcile', () => reconcile(c, { head: arg('--head', undefined) }));
    const f = loadProof('chain-receipts.json');
    const xc = await crossCheckBlockHash(f.receipts[0].payment_tx, { grpc: sources.filter((s) => s.name !== 'public') });
    // Signature checks: the signed records are fetched from the PayOnce API; every hash and post-quantum signature is
    // verified here against the keys pinned in this package, and the anchors are read back from the chain.
    const DEVMO = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
    const hi = await part('history', () => checkHistory({ api, latest: true }));
    const rc = await part('receipt', () => checkReceipt({ tx: null, api }));
    const bi = await part('binding', () => checkBinding({ account: DEVMO, api }));
    const he = await part('head', () => checkHead({ api }));
    const le = await part('ledger', () => checkLedger({ api }));
    const co = await part('cosign', () => checkCosign({ api }));
    const sig = [hi, rc, bi, he, le, co];
    const secs = (Date.now() - t0) / 1000;
    const ok = d.ok && a.ok && r.ok && xc.agree && sig.every((x) => x.ok);
    const out = { ok, seconds: secs, source_order: order, demo: d, attacks: a, reconcile: r, block_hash_cross_check: xc, history: hi, receipt: rc, binding: bi, head: he, ledger: le, cosign: co };
    if (has('--json')) { console.log(JSON.stringify(out, null, 2)); process.exit(ok ? 0 : 1); }
    console.log(`payonce-pq-verify all: chain data only. Source order: ${order}.\n`);
    console.log(`demo: payments re-derive to their anchored PCR1 receipts`);
    table(d.rows, [['', (x) => yes(x.ok)], ['payment', (x) => x.id + '…'], ['receipt hash (re-derived)', (x) => (x.receipt_hash ?? '-').slice(0, 16) + '…'], ['fee paid by', (x) => x.fee_paid_by], ['source', (x) => x.source]]);
    console.log(`${d.error ? `error: ${d.error}\n` : ''}${d.passed}/${d.total}\n\nattacks: anchored attack set re-run (dry runs need a node: native or relay)`);
    table(a.rows, [['', (x) => yes(x.pass)], ['attack', (x) => x.id], ['expected', (x) => x.expected.join('|')], ['answered', (x) => x.got], ['badge check alone', (x) => x.badge_only], ['source', (x) => x.read_via ?? x.source]]);
    console.log(`${a.error ? `error: ${a.error}\n` : ''}${a.passed}/${a.total}${a.set_anchor_ok != null ? ` · set anchor ${yes(a.set_anchor_ok)} · run anchor ${yes(a.run_anchor_ok)} · fresh rows root ${a.matches_anchored_run ? 'matches' : 'differs from'} the anchored run` : ''}\n\nreconcile: PCR1 anchors walked from the head to the first`);
    table(r.rows, [['', (x) => yes(x.ok)], ['anchor', (x) => x.anchor_tx.slice(0, 12) + '…'], ['payment', (x) => (x.payment_tx ?? '-').slice(0, 12) + '…'], ['source', (x) => x.source ?? '-']]);
    console.log(`${r.error ? `error: ${r.error}\n` : ''}${r.passed}/${r.total}${r.reached_first_anchor != null ? ` · reached the first anchor: ${r.reached_first_anchor ? 'yes' : 'no'}` : ''}\n`);
    console.log(`Block hash cross-check for payment ${xc.tx.slice(0, 12)}…: ${xc.reads.map((x) => `${x.source} ${x.block ? x.block.slice(0, 12) + '…' : 'no answer'}`).join(' · ')} -> ${xc.agree ? `AGREE (${xc.answered} sources)` : 'DO NOT AGREE'}`);
    console.log(`\nSignature checks (records from ${api}; every hash and ML-DSA-65 / SLH-DSA signature verified here against the pinned keys)`);
    table(sig, [['', (x) => yes(x.ok)], ['command', (x) => x.name], ['checks', (x) => `${x.passed}/${x.total}`], ['what', (x) => ({ history: 'History Witness: root chain, signatures, anchor, newest record inside a root', receipt: 'newest PVOPQ2 payee-proof receipt', binding: 'PVOPB1 payee binding (devmo)', head: 'PVOPQ1 ledger head + PVOK1 key anchor', ledger: 'whole verdict ledger hash chain', cosign: 'newest PVOCS1 co-signer approval: signature, registry reads, ledger entry, history root' })[x.name] + (x.error ? ` (error: ${x.error})` : '')]]);
    console.log(`\n${ok ? 'OK' : 'FAILED'}  demo ${d.passed}/${d.total} · attacks ${a.passed}/${a.total} · reconcile ${r.passed}/${r.total} · cross-check ${xc.agree ? 'agrees' : 'fails'} · ${sig.map((x) => `${x.name} ${x.passed}/${x.total}`).join(' · ')} · ${secs.toFixed(1)} s`);
    process.exit(ok ? 0 : 1);
  }
  if (['demo', 'attacks', 'reconcile'].includes(cmd)) {
    const { nodeClient, autoNodeClient, demo, attacks, reconcile, DEFAULT_NODE, DEFAULT_GRPC_WEB } = await import('../src/chain-verify.mjs');
    const grpcWeb = arg('--grpc-web', process.env.PAYONCE_GRPC_WEB ?? null);
    const node = arg('--node', DEFAULT_NODE);
    const { httpsChainClient, httpsChainReachable } = await import('../src/https-chain.mjs');
    // Transport order: explicit --grpc-web / --node as given; otherwise native gRPC node (probed, about 5 s), then the
    // gRPC-web relay, then (demo, reconcile) the public HTTPS endpoints (wallet-proxy + CCDScan indexer).
    const candidates = [];
    if (grpcWeb) candidates.push({ mode: 'grpc-web', via: `gRPC-web ${grpcWeb}`, make: () => nodeClient({ grpcWeb }) });
    else if (argv.includes('--node')) candidates.push({ mode: 'native', via: `node ${node}`, make: () => nodeClient({ node }) });
    else {
      const { nativeNodeReachable } = await import('../src/chain-verify.mjs');
      if (await nativeNodeReachable(node)) candidates.push({ mode: 'native', via: `node ${node}`, make: () => nodeClient({ node }) });
      else console.error(`Native gRPC node ${node} did not answer within 5 s; reading the chain through the gRPC-web relay ${DEFAULT_GRPC_WEB}.`);
      candidates.push({ mode: 'grpc-web', via: `gRPC-web relay ${DEFAULT_GRPC_WEB}`, make: () => nodeClient({ grpcWeb: DEFAULT_GRPC_WEB }) });
      if (cmd !== 'attacks') candidates.push({ mode: 'https', via: 'public HTTPS endpoints (Concordium wallet-proxy + CCDScan indexer)', make: () => httpsChainClient() });
    }
    const run = (c) => (cmd === 'demo' ? demo(c) : cmd === 'attacks' ? attacks(c) : reconcile(c, { head: arg('--head', undefined) }));
    const httpsNote = async () => (cmd === 'attacks' ? ` The public HTTPS endpoints (wallet-proxy, CCDScan) serve finalized transactions but not contract dry runs, which the attacks re-run uses.${(await httpsChainReachable()) ? ' demo and reconcile can use them.' : ''}` : '');
    let r, via, lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      const cnd = candidates[i];
      try { r = await run(cnd.make()); via = cnd.via; break; }
      catch (e) {
        lastErr = e;
        const next = candidates[i + 1];
        if (!next) break;
        console.error(`Chain read via ${cnd.via} did not complete; continuing through ${next.via}.`);
      }
    }
    if (!r) { console.error(`Could not read the chain via ${candidates.at(-1)?.via}: ${String(lastErr?.message ?? lastErr).slice(0, 200)}${await httpsNote()}`); process.exit(1); }
    if (has('--json')) { console.log(JSON.stringify(r, null, 2)); process.exit(r.ok ? 0 : 1); }
    const yes = (b) => (b ? 'PASS' : 'FAIL');
    if (cmd === 'attacks') {
      console.log(`Attack set ${r.set_sha256.slice(0, 16)}… anchored before the run: PAS1 ${r.set_anchor_tx.slice(0, 12)}… ${yes(r.set_anchor_ok)} · run PAR1 ${r.run_anchor_tx.slice(0, 12)}… ${yes(r.run_anchor_ok)} · set before run: ${r.set_anchored_before_run === null ? 'not checked' : yes(r.set_anchored_before_run)}   (${via})\n`);
      table(r.rows, [['', (x) => yes(x.pass)], ['attack', (x) => x.id], ['expected', (x) => x.expected.join('|')], ['node answered', (x) => x.got], ['PayOnce', (x) => (x.expected.includes('accepted') ? (x.got === 'accepted' ? 'pays (control)' : 'refused') : x.refused ? 'refused' : 'LET THROUGH')], ['badge check alone', (x) => x.badge_only], ['row hash', (x) => x.row_hash.slice(0, 12) + '…'], ['source', (x) => x.source]]);
      console.log(`\n${r.refused} of ${r.attacks} attacks refused (${r.refused_with_expected_code} with the expected code); a badge check alone stops ${r.badge_only_stops}. Fresh rows root ${r.matches_anchored_run ? 'matches' : 'differs from'} the anchored run.`);
    } else if (cmd === 'demo') {
      table(r.rows, [['', (x) => yes(x.ok)], ['payment', (x) => x.id + '…'], ['receipt hash (re-derived)', (x) => (x.receipt_hash ?? '-').slice(0, 16) + '…'], ['anchor', (x) => x.anchor_tx.slice(0, 12) + '…'], ['fee paid by', (x) => x.fee_paid_by], ['contract kept', (x) => (x.checks.contract_kept_nothing ? '0' : '?')], ['failed checks', (x) => Object.entries(x.checks).filter(([, v]) => !v).map(([k]) => k).join(',') || '-']]);
    } else {
      table(r.rows, [['', (x) => yes(x.ok)], ['anchor', (x) => x.anchor_tx.slice(0, 12) + '…'], ['payment', (x) => (x.payment_tx ?? '-').slice(0, 12) + '…'], ['payer', (x) => (x.payer ?? '-').slice(0, 8) + '…'], ['paid', (x) => (x.paid ?? []).map((p) => `${Number(p.amount_micro) / 1e6} CCD`).join('+')], ['sponsor', (x) => (x.sponsor ?? 'none').slice(0, 8)]]);
      console.log(`\nWalked ${r.total} anchors; reached the first: ${r.reached_first_anchor ? 'yes' : 'no'}; published payments missing from the walk: ${r.missing_from_walk.length}.`);
    }
    console.log(`\n${r.ok ? 'OK' : 'FAILED'} (${r.passed}/${r.total})  derived from chain via ${via}`);
    process.exit(r.ok ? 0 : 1);
  }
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
  if (cmd === 'cosign') { const ref = argv[1] && !argv[1].startsWith('--') ? argv[1] : null; const r = await checkCosign({ api, ref, tamper: has('--tamper') }); print(r, `PVOCS1 co-signer approval ${r.approval_id} for payable ${r.payable}${r.ledger_seq ? `, ledger seq ${r.ledger_seq}` : ''}${r.root ? `, history root ${r.root}${r.anchor_tx ? ` (anchor ${r.anchor_tx.slice(0, 12)}…)` : ''}` : ''}${has('--tamper') ? ' (TAMPERED: payer replaced)' : ''}`); process.exit(r.ok ? 0 : 1); }
  if (cmd === 'head') { const r = await checkHead({ api }); print(r, `PVOPQ1 ledger head (seq ${r.seq}) + PVOK1 key anchor`); process.exit(r.ok ? 0 : 1); }
  if (cmd === 'ledger') { const r = await checkLedger({ api }); print(r, `Verdict ledger verify (PVOR1 chain_repair accepted only when both pinned signatures and the PVOR1 anchor check)`); process.exit(r.ok ? 0 : 1); }
  if (cmd === 'history' && String(arg('--network', '')).toLowerCase() === 'mainnet') { const r = await checkMainnetAnchor({ api, tx: arg('--tx', null) }); print(r, `PVOHR1 History root ${r.root ?? '-'} anchored on Concordium MAINNET (tx ${r.tx ?? '-'})${r.ccdscan ? `\nCCDScan: ${r.ccdscan}` : ''}`); process.exit(r.ok ? 0 : 1); }
  if (cmd === 'history') { const r = await checkHistory({ api, root: arg('--root', null), record: arg('--record', null), from: arg('--from', null), tamper: has('--tamper'), latest: has('--latest') }); print(r, `PVOHR1 History Witness: root ${r.root} of ${r.roots}, record ${r.record ?? '-'}${has('--tamper') ? ' (TAMPERED: one byte of the record edited)' : ''}${has('--latest') ? (r.pending_root ? `\nNewest record seq ${r.pending_root.seq}: pending root (the next root covers it)` : `\nNewest record is inside root ${r.root}, anchored tx ${r.anchor_tx ?? '-'}`) : ''}`); process.exit((has('--q-day') ? r.rows.filter((x) => x.survives_q_day).every((x) => x.ok) : r.ok) ? 0 : 1); }
  console.log('usage: payonce-pq-verify all | demo | attacks | reconcile [--head <tx>] [--grpc-web URL] | cpqr <keygen|register|sign|verify|status> | receipt [--tx <tx>] [--q-day] [--tamper] | binding <account> | cosign [payable_id|seller:payable_id|tx] [--tamper] | head | ledger | history [--latest] [--root n] [--record id] [--from n] [--tamper] | xchain <account> [evm|solana]   [--json] [--api URL]');
  process.exit(2);
} catch (e) { console.error(String(e?.message ?? e)); process.exit(1); }
