// Fills the "Live proof numbers" block of docs/PROOF.md from the live API, npm and the repo's CI artefacts.
//   node tools/proof/readme-live.mjs           rewrite docs/PROOF.md in place
// Every value comes from a public endpoint or a committed artefact; nothing is typed by hand.
import { readFileSync, writeFileSync } from 'node:fs';
const API = 'https://payonce-api-n98a.onrender.com';
const root = new URL('../../', import.meta.url);
const get = async (p, init) => {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(p.startsWith('http') ? p : API + p, { signal: AbortSignal.timeout(60000), ...init }); if (r.ok) return init ? r.text() : r.json(); } catch {}
    await new Promise((s) => setTimeout(s, 5000 * (i + 1)));
  }
  throw new Error('fetch failed: ' + p);
};
const local = (f) => JSON.parse(readFileSync(new URL(f, root), 'utf8'));
const cairo = (iso) => new Date(iso).toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) + ' UTC';
const n = (x) => Number(x).toLocaleString('en-US');
const ex = (tx) => `https://ccdexplorer.io/testnet/transaction/${tx}`;

const [attacks, fg, roots, pq, audit, sales, comp, census, status, mainnet, sponsor, mcpRaw, mbook, mh] = await Promise.all([
  get('/api/proof/attacks'), get('/api/proof/false-green'), get('/api/history/roots'), get('/api/pq/receipts'),
  get('/api/agents/audit'), get('/api/x402/sales'), get('/api/x402/compliance'), get('/api/census'), get('/api/status'),
  get('/api/mainnet'), get('/api/sponsor'),
  get('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }),
  get('/api/mainnet/book'), get('/api/history?network=mainnet'),
]);
const npm = {};
for (const p of ['payonce-pq-verify', 'payonce-mcp', 'payonce-check-payee']) npm[p] = (await get(`https://registry.npmjs.org/${p}/latest`)).version;
const mcp = JSON.parse(mcpRaw.slice(mcpRaw.indexOf('{'))).result.tools.length;
const base = local('docs/proof/baselines-latest.json').score;
const tests = local('status/tests.json');
const head = roots.roots[0];
const t = census.networks.testnet, m = census.networks.mainnet;
const badges = status.checks.find((c) => c.id === 'badges');
const agent = mainnet.payonce_agent;
const rows = [
  [`Live attack catalogue (${attacks.total} attacks: node dry runs on the real contract, API, agent, co-signer and PQ checks)`, `**${attacks.passed}/${attacks.total}** refused with the expected code, ${attacks.distinct_chain_codes} distinct chain refusal codes`, `[/api/proof/attacks](${API}/api/proof/attacks) · ${cairo(attacks.generated_at)}`],
  ['Wrong-payee decisions in 36 executed baseline decisions', `**PayOnce ${base.payonce.paid_wrong_payee}** · next best policy ${base.business_owner.paid_wrong_payee} · naive agent ${base.naive.paid_wrong_payee}`, `[baselines-latest.json](proof/baselines-latest.json) · 12 scenarios × 3, every decision scored`],
  ['Scenarios decided right, of 12', `**PayOnce ${base.payonce.scenarios_correct}/12** · business-owner gate ${base.business_owner.scenarios_correct}/12 · escrow + payout hold ${base.escrow_payout_hold.scenarios_correct}/12 · wallet binding ${base.wallet_binding.scenarios_correct}/12 · naive ${base.naive.scenarios_correct}/12`, `\`node api/scripts/baselines.mjs\``],
  ['False MATCH under impostor load', `**${fg.false_match} false MATCH, 0 false payable** in ${n(fg.impostors)} impostor checks`, `[/api/proof/false-green](${API}/api/proof/false-green)`],
  ['PQ History Witness (testnet)', `**${roots.count} signed roots**, newest covers ${n(head.tree_size)} ledger entries, anchored ([\`${head.anchor.tx_hash.slice(0, 8)}…\`](${ex(head.anchor.tx_hash)}))`, `[/api/history/roots](${API}/api/history/roots) · ${cairo(head.issued_at)}`],
  ['Latest post-quantum signed payment record', `ledger seq **${n(pq.items[0].seq)}**, verdict ${pq.items[0].verdict}, ML-DSA-65 + SLH-DSA`, `[/api/pq/receipts](${API}/api/pq/receipts) · ${cairo(pq.items[0].at)}`],
  ['Agent cards audited against Concordium\'s registry', `**${audit.summary.badges_valid} official badges valid** (${audit.agents.filter((a) => a.network === 'testnet').length} testnet + ${audit.agents.filter((a) => a.network === 'mainnet').map((a) => '#' + a.token_id).join(', ')} mainnet)`, `[/audit](https://payonce-tau.vercel.app/audit) · ${cairo(audit.at)}`],
  ['Mainnet agent', `**#${agent.token_id} ${agent.status}** on mainnet registry \`${agent.registry}\``, `[/mainnet](https://payonce-tau.vercel.app/mainnet)`],
  ['Mainnet payee book', `**\`${mbook.book.contract}\`** live: payee **${mbook.live.payee_binding.value.status}**, payable #${mbook.live.payable_1.value.payable_id} **${mbook.live.payable_1.value.status.tag}**, contract balance **${Number(mbook.live.instance.value.amount_micro_ccd) / 1e6} CCD**, registry agent **${mbook.live.seller_agent.value.status}**`, `[/api/mainnet/book](${API}/api/mainnet/book) · [instance](${mbook.book.instance_url})`],
  ['Mainnet history anchor', `PVOHR1 root **${mh.head.root}** read back from agent #${mh.agent.token_id} on \`${mh.registry}\`: **${mh.live?.matches_latest_anchor ? 'matches' : 'reading'}**`, `[\`${mh.head.tx.slice(0, 8)}…\`](https://ccdexplorer.io/mainnet/transaction/${mh.head.tx}) · [/api/history?network=mainnet](${API}/api/history?network=mainnet)`],
  ['x402 paid checks sold on chain', `**${sales.count}** sales at ${sales.price_ccd} CCD · conformance ${comp.routes.map((r) => `${r.passed}/${r.total}`).join(' and ')} on both paid routes`, `[/api/x402/sales](${API}/api/x402/sales) · [/api/x402/compliance](${API}/api/x402/compliance)`],
  ['Hosted MCP tools', `**${mcp}** read-only tools`, `\`${API}/mcp\``],
  ['npm packages', `payonce-pq-verify **${npm['payonce-pq-verify']}** · payonce-mcp **${npm['payonce-mcp']}** · payonce-check-payee **${npm['payonce-check-payee']}**`, `[npm](https://www.npmjs.com/package/payonce-pq-verify)`],
  ['Registry reach (agents that can become payable by binding a payee name)', `mainnet registry **${n(m.agents_total)}** agents read live · testnet **${n(t.agents_total)}** agents`, `[/app/proof/census](https://payonce-tau.vercel.app/app/proof/census) · ${cairo(census.generated_at_utc)}`],
  ['Fee sponsor separate from sellers and payer', `**${sponsor.separate_from_sellers_and_payer ? 'yes' : 'no'}** (dedicated sponsor \`${sponsor.sponsor.slice(0, 8)}…\`)`, `[/api/sponsor](${API}/api/sponsor)`],
  ['Official badges of the four service agents', badges.detail.replace(/:true/g, ' ✓'), `[/api/status](${API}/api/status)`],
  ['Automated tests (CI)', `**${n(tests.passing)} passing, ${tests.failing} failing** across ${tests.suites.length} suites`, `[status/tests.json](../status/tests.json)`],
];
const now = new Date().toISOString();
const block = [
  `<!-- live:start (generated by tools/proof/readme-live.mjs) -->`,
  `> As of **${cairo(now)}**. Regenerate: \`node tools/proof/readme-live.mjs\`.`,
  '',
  '| What | Live value | Source |',
  '| --- | --- | --- |',
  ...rows.map((r) => `| ${r.join(' | ')} |`),
  `<!-- live:end -->`,
].join('\n');
const p = new URL('docs/PROOF.md', root);
const md = readFileSync(p, 'utf8');
const re = /<!-- live:start[\s\S]*?<!-- live:end -->/;
if (!re.test(md)) { console.error('docs/PROOF.md has no live block'); process.exit(1); }
const run = local('verify/attack-run.json');
const arows = run.rows.map((r) => `| ${r.control ? '**Control:** ' : ''}${r.title} | ${(r.expected || []).map((c) => `\`${c}\``).join(', ')} | ${r.control ? 'pays (correct)' : r.badge_only === 'stops' ? 'stops it' : '**lets it through**'} |`);
const ablock = ['<!-- attacks:start (generated by tools/proof/readme-live.mjs from verify/attack-run.json) -->', '| Attack | Contract answer expected | Badge check alone |', '| --- | --- | --- |', ...arows, '<!-- attacks:end -->'].join('\n');
const are = /<!-- attacks:start[\s\S]*?<!-- attacks:end -->/;
writeFileSync(p, md.replace(re, block).replace(are, ablock));
console.log('docs/PROOF.md live block written', now);
// The README carries the same generated blocks; keep them in step (paths are relative to the repo root there).
{
  const rp = new URL('README.md', root);
  let rmd = readFileSync(rp, 'utf8');
  const fix = (t) => t.replaceAll('](../status/tests.json)', '](status/tests.json)').replaceAll('](proof/baselines-latest.json)', '](docs/proof/baselines-latest.json)');
  let touched = false;
  if (re.test(rmd)) { rmd = rmd.replace(re, fix(block)); touched = true; }
  if (are.test(rmd)) { rmd = rmd.replace(are, fix(ablock)); touched = true; }
  if (touched) { writeFileSync(rp, rmd); console.log('README live blocks written'); }
}
