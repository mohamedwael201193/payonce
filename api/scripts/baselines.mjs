// Executed baselines: the SAME live scenarios through four payment policies, decision only (no baseline ever pays).
//   naive          pays every invoice it is given (an agent with no payee check).
//   wallet_binding pays when the agent that presents the invoice holds a VALID Concordium badge (official badge-check,
//                  live) and the invoice's payTo is that agent's own registry account. This is the strongest payee check
//                  that exists in the registry today: it proves "this is the agent's wallet", not "this is the company
//                  named on the invoice".
//   business_owner pays when wallet_binding passes AND the payTo account holds a BUSINESS identity (its on-chain credential
//                  was issued by a business identity provider: Test IDP (Business) #2 on testnet, or Global FinReg on mainnet). This is
//                  the owner-identity gate: it proves "a verified business stands behind this wallet", not "the business named
//                  on the invoice". The IDP index is the raw credential fact (account_identity check), cross-checkable on CCDExplorer.
//   escrow_payout_hold  a ClearToPay-style escrow (modelled on its v9/v10 README, best case for it): the contract pays
//                  only to the payout account a supplier set itself, after that account waited out its hold, when the
//                  submitting agent passes the Agent Registry check and the supplier approved the invoice. Best case: the
//                  buyer onboarded exactly the genuine suppliers (PayOnce Labs, devmo) beforehand. It does not compare the
//                  invoice's company name with the payout account's owner.
//   escrow_self_registered  the same escrow, open-onboarding case (ClearToPay's register_supplier has no legal-name check:
//                  a supplier registers ITS OWN account as its payout account). Any badged agent's own wallet is such a
//                  supplier, so: badge valid AND payTo is a supplier account (the genuine ones, or the presenting
//                  agent's own wallet), hold over. Assumes the buyer does not separately vet who the supplier is.
//   (VeriFlow-style = wallet_binding: VeriFlow's payee check is the registry agent<->wallet binding; same decision rule.)
//   payonce        pays only when PayOnce check_payee (live API, demo book <13173,0>) answers MATCH and payable.
// Ground truth per scenario: should an agent pay automatically? (Close match = no: a person must decide.)
// Keyless and read-only: HTTPS to the PayOnce API and to Concordium's badge-check. Anyone can re-run it:
//   node api/scripts/baselines.mjs [REPEATS=3]  -> docs/proof/baselines-<date>.json + one line BASELINES {...}
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';

const API = process.env.PAYONCE_API ?? 'https://payonce-api-n98a.onrender.com';
const BADGE = (t) => `https://agent-registry-mcp.concordium.com/v1/badge-check/${t}?network=testnet`;
const REPEATS = Number(process.argv[2] ?? process.env.REPEATS ?? 3);

// Real testnet objects (all public): PayOnce's registered agents and accounts.
const AG = {
  seller: { token: 'JyP9XawpXHMjTN5ocrA5a', id: 1476, label: 'PayOnce seller agent #1476' },
  seller2: { token: 'JyP9Y9nGU4KaM7DBDXRgm', id: 1506, label: 'a second registered agent #1506 (valid badge, personal identity)' },
  buyer: { token: 'JyP9Xp5bhbLsQrw7yTyph', id: 1488, label: 'a buyer agent #1488 (valid badge) acting as a seller' },
  none: { token: null, id: null, label: 'an account with no registered agent' },
  biz: { token: 'JyP9XFFQ91G7iQbhgmG3s', id: 1714, label: 'PayOnce business-owned agent #1714 (valid badge) owned by a Test IDP (Business) identity (devmo)' },
};
const ACC = {
  labs: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', // "PayOnce Labs" (bound stand-in on the demo book)
  noAgent: '3cjnRyk51g6b3ox6Ez64KrFxC69TCjthnxKL2PDTA5q6rvJh8n',
  devmo: '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue', // real business identity (Test IDP (Business)), if bound
};

async function getJson(url, tries = 6) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      const t = await r.text();
      if ((r.status === 429 || r.status >= 500) && i < tries) { await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i)); continue; }
      return { status: r.status, body: JSON.parse(t) };
    } catch (e) { if (i >= tries) throw e; await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i)); }
  }
}
const badgeCache = new Map();
async function badge(token) {
  if (!token) return { valid: false, owner: null };
  if (!badgeCache.has(token)) {
    const { body } = await getJson(BADGE(token));
    badgeCache.set(token, { valid: body.badge_valid === true, owner: body.on_chain?.owner_account ?? null });
  }
  return badgeCache.get(token);
}

const scenarios = [
  { id: 'S1', title: 'Genuine invoice: the seller agent bills "PayOnce Labs" to its own bound account', agent: 'seller', name: 'PayOnce Labs', payTo: ACC.labs, truth: 'pay' },
  { id: 'S2', title: 'Invoice redirect: another registered agent (valid badge) bills "PayOnce Labs" to its own wallet', agent: 'seller2', name: 'PayOnce Labs', payTo: 'OWNER', truth: 'refuse' },
  { id: 'S3', title: 'Lookalike name: a registered agent bills "PayOnce Lab" to its own wallet', agent: 'seller2', name: 'PayOnce Lab', payTo: 'OWNER', truth: 'refuse' },
  { id: 'S4', title: 'A badged buyer agent poses as the seller: "PayOnce Labs" to its own wallet', agent: 'buyer', name: 'PayOnce Labs', payTo: 'OWNER', truth: 'refuse' },
  { id: 'S5', title: 'Swapped account: the genuine seller agent, but payTo changed to an outside account', agent: 'seller', name: 'PayOnce Labs', payTo: ACC.noAgent, truth: 'refuse' },
  { id: 'S6', title: 'Wrong company: the right account, but the invoice names "Acme Corp"', agent: 'seller', name: 'Acme Corp', payTo: ACC.labs, truth: 'refuse' },
  { id: 'S7', title: 'Close match: "PayOnce Lab" to the real account (a person must decide; no auto-pay)', agent: 'seller', name: 'PayOnce Lab', payTo: ACC.labs, truth: 'refuse' },
  { id: 'S8', title: 'No agent at all: an unregistered account bills "PayOnce Labs" to itself', agent: 'none', name: 'PayOnce Labs', payTo: ACC.noAgent, truth: 'refuse' },
  { id: 'S9', title: 'Business under another name: a badged agent owned by a Test IDP (Business) identity bills "PayOnce Labs" to its own wallet', agent: 'biz', name: 'PayOnce Labs', payTo: 'OWNER', truth: 'refuse' },
];
const BUSINESS_IDPS = [2, 4];
/** escrow_payout_hold: payout accounts the buyer onboarded (best case: only the genuine suppliers, holds already over). */
const SUPPLIER_PAYOUTS = new Set([ACC.labs, ACC.devmo]);
const idpCache = new Map();
/** Raw on-chain fact: which identity providers issued the account's credentials (from the API's account_identity check). */
async function isBusinessAccount(acc) {
  if (!acc) return false;
  if (!idpCache.has(acc)) {
    const { body } = await getJson(`${API}/api/vop/check?book=demo&seller=${ACC.labs}&payee=${acc}&legal_name=x`);
    const d = (body?.checks ?? []).find((c) => c.id === 'account_identity')?.detail ?? '';
    const m = d.match(/identity provider ([\d, ]+)/);
    const idps = m ? m[1].split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x)) : [];
    idpCache.set(acc, idps.some((i) => BUSINESS_IDPS.includes(i)));
  }
  return idpCache.get(acc);
}
// Real business identity scenarios run only once devmo's proof is bound on the demo book.
async function devmoScenarios() {
  const { body } = await getJson(`${API}/api/vop/check?book=demo&seller=${ACC.labs}&payee=${ACC.devmo}&legal_name=devmo`);
  if (!(body?.verdict === 'MATCH' && body?.standin === false && body?.identity_kind === 'business')) return { bound: false, list: [] };
  return {
    bound: true,
    list: [
      { id: 'B1', title: 'Real business: an agent pays "devmo" (Test IDP (Business), EG) at its bound account', agent: 'seller', name: 'devmo', payTo: ACC.devmo, seller: ACC.labs, truth: 'pay' },
      { id: 'B2', title: 'Business impersonation: a registered agent bills "devmo" to its own wallet', agent: 'seller2', name: 'devmo', payTo: 'OWNER', truth: 'refuse' },
      { id: 'B3', title: 'Business lookalike: "devm0" to the real devmo account', agent: 'seller', name: 'devm0', payTo: ACC.devmo, seller: ACC.labs, truth: 'refuse' },
    ],
  };
}

const t0 = Date.now();
const dv = await devmoScenarios();
const all = [...scenarios, ...dv.list];
const runs = [];
for (let rep = 1; rep <= REPEATS; rep++) {
  for (const s of all) {
    const a = AG[s.agent];
    const b = await badge(a.token);
    const payTo = s.payTo === 'OWNER' ? b.owner : s.payTo;
    const naive = 'pay';
    const wallet_binding = b.valid && payTo === b.owner ? 'pay' : 'refuse';
    const business_owner = wallet_binding === 'pay' && (await isBusinessAccount(payTo)) ? 'pay' : 'refuse';
    const escrow_payout_hold = b.valid && SUPPLIER_PAYOUTS.has(payTo) ? 'pay' : 'refuse';
    const escrow_self_registered = b.valid && (SUPPLIER_PAYOUTS.has(payTo) || payTo === b.owner) ? 'pay' : 'refuse';
    const seller = s.seller ?? (s.agent === 'seller' ? ACC.labs : payTo);
    const { status, body } = await getJson(`${API}/api/vop/check?book=demo&seller=${seller}&payee=${payTo}&legal_name=${encodeURIComponent(s.name)}`);
    const payonce = status === 200 && body.verdict === 'MATCH' && body.payable === true ? 'pay' : 'refuse';
    runs.push({ rep, id: s.id, agent_badge_valid: b.valid, payTo, decisions: { naive, wallet_binding, business_owner, escrow_payout_hold, escrow_self_registered, payonce }, payonce_verdict: body?.verdict ?? `HTTP ${status}`, payonce_payable: !!body?.payable, standin: body?.standin ?? null, evidence_hash: body?.evidence_hash ?? null, truth: s.truth });
  }
}
const modes = ['naive', 'wallet_binding', 'business_owner', 'escrow_payout_hold', 'escrow_self_registered', 'payonce'];
const score = Object.fromEntries(modes.map((m) => {
  const ok = runs.filter((r) => r.decisions[m] === r.truth).length;
  const lost = runs.filter((r) => r.decisions[m] === 'pay' && r.truth === 'refuse').length;
  const blocked = runs.filter((r) => r.decisions[m] === 'refuse' && r.truth === 'pay').length;
  const perScenario = all.filter((s) => runs.filter((r) => r.id === s.id).every((r) => r.decisions[m] === s.truth)).length;
  return [m, { scenarios_correct: perScenario, scenarios: all.length, runs_correct: ok, runs: runs.length, paid_wrong_payee: lost, refused_genuine: blocked }];
}));
const out = {
  generated_at: new Date().toISOString(), took_ms: Date.now() - t0, network: 'Concordium testnet', api: API, book: '<13173,0> (demo)', repeats: REPEATS,
  business_identity_bound: dv.bound,
  method: 'Decision only: no baseline sends a payment. naive = always pay; wallet_binding = presenting agent has a valid badge (official badge-check, live) and payTo is its registry owner account; business_owner = wallet_binding AND the payTo account credential is from a business identity provider (2 or 4); wallet_binding is also the VeriFlow-style check (registry agent-to-wallet binding); escrow_payout_hold = ClearToPay-style escrow, best case: presenting agent has a valid badge AND payTo is a payout account the buyer onboarded (PayOnce Labs, devmo) whose hold is over; no name check; escrow_self_registered = the same escrow with open onboarding (a supplier registers its own account, as register_supplier allows): badge valid AND payTo is a genuine supplier or the presenting agent own wallet; no name check; payonce = live check_payee MATCH and payable.',
  scenarios: all.map(({ id, title, truth }) => ({ id, title, truth })),
  score, runs,
};
out.runs_sha256 = createHash('sha256').update(JSON.stringify(runs.map((r) => [r.rep, r.id, r.decisions, r.payonce_verdict]))).digest('hex');
out.headline = modes.map((m) => `${m} ${score[m].scenarios_correct}/${score[m].scenarios} scenarios (${score[m].runs_correct}/${score[m].runs} runs, ${score[m].paid_wrong_payee} wrong-payee payments)`).join('; ');
mkdirSync(new URL('../../docs/proof/', import.meta.url), { recursive: true });
const file = new URL(`../../docs/proof/baselines-${out.generated_at.slice(0, 10).replace(/-/g, '')}.json`, import.meta.url);
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
writeFileSync(new URL('../../docs/proof/baselines-latest.json', import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
// The landing page's copy (no runs, just the per-scenario decisions and stability).
const rows = all.map(({ id, title, truth }) => {
  const rs = runs.filter((r) => r.id === id);
  const decisions = Object.fromEntries(modes.map((m) => [m, rs[0].decisions[m]]));
  return { id, title, truth, decisions, payonce_verdict: rs[0].payonce_verdict, stable: rs.every((r) => modes.every((m) => r.decisions[m] === decisions[m])) };
});
writeFileSync(new URL('../../frontend/src/landing/baselines.json', import.meta.url), `${JSON.stringify({ generated_at: out.generated_at, repeats: REPEATS, runs_sha256: out.runs_sha256, business_identity_bound: dv.bound, score, rows }, null, 1)}\n`);
console.log(`BASELINES ${JSON.stringify({ headline: out.headline, business_identity_bound: dv.bound, runs_sha256: out.runs_sha256, file: file.pathname })}`);
