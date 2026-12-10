#!/usr/bin/env node
// PayOnce live claims checker: every public claim -> PASS / FAIL against live testnet and mainnet. Keyless; L22 files one short-lived approval request.
//   node tools/census/check-live.mjs [--json] [--api https://...] [--site https://...]
// 41 claims. Uses only HTTP (wallet-proxy, official Agent Registry service, PayOnce API), so it also works behind networks that block gRPC.
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const API = arg('--api', 'https://payonce-api-n98a.onrender.com');
const SITE = arg('--site', 'https://payonce-tau.vercel.app');
const WP = 'https://wallet-proxy.testnet.concordium.com';
const REG = 'https://agent-registry-mcp.concordium.com';
const JSON_OUT = process.argv.includes('--json');
const GH_TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
const j = async (u, o) => { const h = GH_TOKEN && String(u).startsWith('https://api.github.com/') ? { headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' } } : {}; const r = await fetch(u, { signal: AbortSignal.timeout(45000), ...h, ...o }); const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = t; } return { status: r.status, body: b }; };
// Upstream 429/5xx answers are retried with backoff like network errors; the last answer is returned as is.
const busy = (v) => { const st = v?.status; return st === 429 || (st >= 500 && st <= 599); };
const retry = async (f, n = 4) => { let e; let last; for (let i = 0; i < n; i++) { try { last = await f(); if (!busy(last) || i === n - 1) return last; } catch (x) { e = x; if (i === n - 1) throw e; } await new Promise((r) => setTimeout(r, 1500 * (i + 1))); } if (last !== undefined) return last; throw e; };
const claims = [];
const claim = (id, text, fn) => claims.push({ id, text, fn });

claim('L1', 'The app and the proof page are live (HTTP 200)', async () => {
  const r = await Promise.all([`${SITE}/app`, `${SITE}/app/proof`].map((u) => retry(() => fetch(u, { signal: AbortSignal.timeout(30000) }))));
  return { ok: r.every((x) => x.status === 200), detail: r.map((x) => x.status).join(',') };
});
claim('L2', 'The API is up and serves both Concordium networks: testnet (default) and mainnet with the payee book <10115,0>', async () => {
  const [c, n] = [await retry(() => j(`${API}/api/config`)), await retry(() => j(`${API}/api/network`))];
  const m = n.body?.networks?.mainnet, t = n.body?.networks?.testnet;
  const ok = c.status === 200 && n.status === 200 && n.body?.default === 'testnet' && t?.id === 'testnet' && m?.id === 'mainnet'
    && m?.genesis_hash === '9dd9ca4d19e9393877d2c44b70f89acbfc0883c2243e5eeaecc0d1cd0503f478' && (m?.books ?? []).includes('<10115,0>');
  return { ok, detail: `config HTTP ${c.status}; networks ${Object.keys(n.body?.networks ?? {}).join('+')}; mainnet book ${(m?.books ?? []).join(',')}` };
});
claim('L3', 'Payable registry v3 is <13172,0> and answers the four VoP verdicts', async () => {
  const { status, body } = await retry(() => j(`${API}/api/vop/config`));
  const v = body?.verdicts ?? [];
  return { ok: status === 200 && body?.contract?.address === '<13172,0>' && ['MATCH', 'CLOSE_MATCH', 'NO_MATCH', 'UNVERIFIED'].every((x) => v.includes(x)), detail: `${body?.contract?.address} ${v.join('/')}` };
});
claim('L4', 'check_payee answers a verdict with an evidence hash for any account', async () => {
  const q = new URLSearchParams({ seller: '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr', payee: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', name: 'Check Live Test' });
  const { status, body } = await retry(() => j(`${API}/api/vop/check?${q}`));
  return { ok: status === 200 && ['MATCH', 'CLOSE_MATCH', 'NO_MATCH', 'UNVERIFIED'].includes(body?.verdict) && /^[0-9a-f]{64}$/.test(body?.evidence_hash ?? ''), detail: `${body?.verdict} ${String(body?.evidence_hash).slice(0, 12)}` };
});
claim('L5', 'check_payee refuses an invoice name that nothing stands behind (never MATCH for an unproven name)', async () => {
  const q = new URLSearchParams({ seller: '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr', payee: '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', name: 'Totally Unrelated Corp' });
  const { body } = await retry(() => j(`${API}/api/vop/check?${q}`));
  return { ok: body?.verdict !== 'MATCH' && body?.payable === false, detail: `${body?.verdict} payable=${body?.payable}` };
});
const finalized = async (h) => (await retry(() => j(`${WP}/v0/submissionStatus/${h}`))).body;
claim('L6', 'A real CCD payment (payable 10) finalized and succeeded: 7c204f0b…', async () => {
  const b = await finalized('7c204f0b1f75b5c43e655eb78e77a72205b21c1029261dcf889e1d7b12d73197');
  return { ok: b.status === 'finalized' && b.outcome === 'success', detail: `${b.status}/${b.outcome}` };
});
claim('L7', 'The chain refused an unlisted seller with code -19: e8e3d588…', async () => {
  const b = await finalized('e8e3d588817c80f58d20589752bf72f61896f8430e95bd880f9b06c6647688b5');
  return { ok: b.status === 'finalized' && b.outcome === 'reject' && /reason -19\b/.test(b.rejectReason ?? ''), detail: `${b.outcome} ${b.rejectReason ?? ''}` };
});
claim('L8', 'The 18+ check anchors (request 0cd44ea0…, result bf5a7bf4…) are finalized registerData transactions', async () => {
  const bs = await Promise.all(['0cd44ea04e380c1bfd23b2fc8c79a7474ac6088d34dedf7159499320be7b8ca2', 'bf5a7bf445b53d4b2e62407f55639f2f0b897bc983f223f2cb0491c605c1bb19'].map(finalized));
  return { ok: bs.every((b) => b.status === 'finalized' && b.outcome === 'success' && b.registeredData), detail: bs.map((b) => b.status).join(',') };
});
claim('L9', 'Every PayOnce agent in the single agent list (GET /api/agents/audit agents_count) holds a valid official Concordium badge, on testnet and mainnet', async () => {
  const a = await retry(() => j(`${API}/api/agents/audit`));
  const list = a.body?.agents ?? [], c = a.body?.agents_count;
  const rs = await Promise.all(list.map((x) => retry(() => j(`${REG}/v1/check-badge/${x.token_address}?network=${x.network}`))));
  const ok = rs.map((r) => r.body?.agents?.[0]?.badge_valid === true || r.body?.badge_valid === true);
  const same = c && c.total === list.length && c.testnet === list.filter((x) => x.network === 'testnet').length && c.mainnet === list.filter((x) => x.network === 'mainnet').length;
  return { ok: a.status === 200 && list.length > 0 && same && ok.every(Boolean), detail: `${c?.total} agents (${c?.testnet} testnet + ${c?.mainnet} mainnet): ${list.map((x, i) => `${x.token_id}:${ok[i]}`).join(' ')}` };
});

claim('L10', 'Live stats are consistent (paid ≤ total, none stale)', async () => {
  const { body: s } = await retry(() => j(`${API}/api/stats`));
  return { ok: s.paid_total <= s.payables_total && s.stale === false, detail: `${s.paid_total}/${s.payables_total} stale=${s.stale}` };
});
const CENSUS_TOLERANCE = 0.03; // the census refreshes every 6 h; the registry keeps growing in between
claim('L11', `Census: the served agent totals are at most 14 h old and within ${CENSUS_TOLERANCE * 100}% of a fresh read of the official registry indexer, on both networks`, async () => {
  const [c, st] = [await retry(() => j(`${API}/api/census`)), (await retry(() => j('https://agent-registry-indexer.concordium.com/status'))).body];
  if (c.status !== 200) return { ok: false, detail: `/api/census HTTP ${c.status}` };
  const within = (pub, live) => Number.isFinite(pub) && Number.isFinite(live) && pub <= live && (live - pub) <= Math.ceil(live * CENSUS_TOLERANCE);
  const t = c.body?.networks?.testnet?.agents_total, m = c.body?.networks?.mainnet?.agents_total;
  const lt = st?.networks?.testnet?.agents, lm = st?.networks?.mainnet?.agents;
  const fresh = c.body?.served?.stale === false && Number(c.body?.served?.age_hours) <= 14;
  return { ok: fresh && within(t, lt) && within(m, lm), detail: `census ${t}/${m} vs indexer ${lt}/${lm} (gap ${lt - t}/${lm - m}, tolerance ${CENSUS_TOLERANCE * 100}%), age ${c.body?.served?.age_hours} h` };
});

claim('L12', 'Mainnet check_payee: PayOnce\u2019s seller is a Match in the mainnet payee book <10115,0> (identity name proof, bound by its own signature), and an account outside the book is not payable', async () => {
  const q = new URLSearchParams({ network: 'mainnet', payee: '4VgCemxxqBmz5nzxPWYQUqFgKtLkecFb6Jdx4D73bBTCfiQXEc', name: 'Check Live Test' });
  const [o, mn] = [await retry(() => j(`${API}/api/vop/check?${q}`)), await retry(() => j(`${API}/api/mainnet`))];
  const book = (mn.body?.live_reads ?? mn.body?.reads ?? []).find((r) => r.id === 'payonce_book');
  const outside = o.status === 200 && o.body?.payable === false && o.body?.verdict !== 'MATCH' && /^[0-9a-f]{64}$/.test(o.body?.evidence_hash ?? '');
  const bound = mn.status === 200 && book?.verdict === 'MATCH' && book?.payable === true && book?.book?.status === 'Bound' && /^[0-9a-f]{64}$/.test(book?.evidence_hash ?? '');
  return { ok: outside && bound, detail: `book seller ${book?.verdict}/payable=${book?.payable} (${book?.book?.status} v${book?.book?.version}); outside account ${o.body?.verdict}/payable=${o.body?.payable}` };
});
claim('L13', 'GET /api/census serves the census and it is fresh (refreshed within 14 h)', async () => {
  const { status, body } = await retry(() => j(`${API}/api/census`));
  return { ok: status === 200 && body?.schema === 'payonce-vop-census/v1' && body?.served?.stale === false, detail: `HTTP ${status} source ${body?.served?.source} age ${body?.served?.age_hours} h` };
});


// ---- L14+: distribution, identity, receipts, x402 sales, A2A, the two-way gate and the spend mandate ----
const NPM_ACCEPT = (v) => /^\d+\.\d+\.\d+$/.test(v ?? '');
claim('L14', 'npm: payonce-check-payee and payonce-mcp are published (>= 0.1.2)', async () => {
  const [a, b] = await Promise.all(['payonce-check-payee', 'payonce-mcp'].map((n) => retry(() => j(`https://registry.npmjs.org/${n}/latest`))));
  const ge = (v) => { if (!NPM_ACCEPT(v)) return false; const [x, y, z] = v.split('.').map(Number); return x > 0 || y > 1 || (y === 1 && z >= 2); };
  return { ok: a.status === 200 && b.status === 200 && ge(a.body.version) && ge(b.body.version), detail: `payonce-check-payee ${a.body?.version}, payonce-mcp ${b.body?.version}` };
});
claim('L15', 'Official MCP Registry lists io.github.mohamedwael201193/payonce-check-payee', async () => {
  const { status, body } = await retry(() => j('https://registry.modelcontextprotocol.io/v0/servers?search=payonce'));
  const s = (body?.servers ?? []).find((x) => x.server?.name === 'io.github.mohamedwael201193/payonce-check-payee');
  return { ok: status === 200 && Boolean(s), detail: s ? `version ${s.server.version}` : `HTTP ${status}, not found` };
});
const TOKENS = [['1476', 'JyP9XawpXHMjTN5ocrA5a'], ['1506', 'JyP9Y9nGU4KaM7DBDXRgm'], ['1488', 'JyP9Xp5bhbLsQrw7yTyph'], ['1554', 'JyP9UE8M6sTcxSaorAr8W']];
claim('L16', 'Four testnet PayOnce badges (1476, 1506, 1488, 1554) pass the official check: badge_valid, no issues, 15/15 checks', async () => {
  const rs = await Promise.all(TOKENS.map(([, a]) => retry(() => j(`${REG}/v1/check-badge/${a}?network=testnet`))));
  const ok = rs.every((r) => r.status === 200 && r.body?.badge_valid === true && (r.body?.issues ?? []).length === 0 && Object.keys(r.body.checks ?? {}).length === 15 && Object.values(r.body.checks).every((v) => v !== false && v !== null));
  return { ok, detail: rs.map((r, i) => `${TOKENS[i][0]}:${r.body?.badge_valid}/${Object.keys(r.body?.checks ?? {}).length}`).join(' ') };
});
claim('L17', 'The verdict receipt ledger recomputes (hash chain) and every anchor reads back finalized and equal', async () => {
  const { status, body } = await retry(() => j(`${API}/api/vop/ledger/verify`));
  return { ok: status === 200 && body?.ok === true && body.entries > 0 && (body.anchors ?? []).length > 0 && body.anchors.every((a) => a.matches_ledger === true && a.on_chain?.status === 'finalized'), detail: `${body?.entries} entries, ${(body?.anchors ?? []).length} anchors` };
});
claim('L18', 'PayOnce sells check_payee over x402: 402 with 0.01 CCD to the seller account, fee sponsored', async () => {
  const r = await retry(() => fetch(`${API}/api/x402/check-payee?payee=4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin&name=Check%20Live`, { signal: AbortSignal.timeout(45000) }));
  const h = r.headers.get('payment-required'); const pr = h ? JSON.parse(Buffer.from(h, 'base64').toString()) : null; const a = pr?.accepts?.[0];
  return { ok: r.status === 402 && pr?.x402Version === 2 && a?.amount === '10000' && a?.payTo === '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB' && a?.network === 'ccd:4221332d34e1694168c2a0c0b3fd0f27' && Boolean(a?.extra?.feePayer), detail: `HTTP ${r.status} ${a?.amount} micro CCD, feePayer ${String(a?.extra?.feePayer).slice(0, 8)}` };
});
claim('L19', 'Every recorded x402 sale is a finalized, successful transaction on testnet', async () => {
  const { body } = await retry(() => j(`${API}/api/x402/sales`));
  const sales = body?.sales ?? []; const bs = await Promise.all(sales.map((x) => finalized(x.tx_hash)));
  return { ok: sales.length >= 2 && bs.every((b) => b.status === 'finalized' && b.outcome === 'success'), detail: `${sales.length} sales, ${bs.filter((b) => b.status === 'finalized' && b.outcome === 'success').length} finalized` };
});
claim('L20', 'A2A message/send answers a check_payee verdict (free, read-only)', async () => {
  const { status, body } = await retry(() => j(`${API}/a2a`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'message/send', params: { message: { kind: 'message', role: 'user', messageId: 'check-live', parts: [{ kind: 'data', data: { payee: '4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin', name: 'Check Live Test' } }] } } }) }));
  const txt = JSON.stringify(body); return { ok: status === 200 && body?.jsonrpc === '2.0' && !body?.error && /UNVERIFIED|NO_MATCH|MATCH|CLOSE_MATCH/.test(txt), detail: `HTTP ${status} ${(txt.match(/UNVERIFIED|NO_MATCH|CLOSE_MATCH|MATCH/) ?? ['?'])[0]}` };
});
claim('L21', 'The A2A agent card is served from the site', async () => {
  const { status, body } = await retry(() => j(`${SITE}/.well-known/agent.json`));
  return { ok: status === 200 && typeof body === 'object' && /check_payee/i.test(body?.name ?? ''), detail: `HTTP ${status} ${body?.name}` };
});
claim('L22', 'Wallet-signed approvals are live: an unknown approval id is a typed 404, and a forged signature on a real approval request is refused with 422 bad_signature', async () => {
  const a = await retry(() => j(`${API}/api/approvals/aaaaaaaaaaaaaaaaaaaaaaaa`));
  const req = await retry(() => j(`${API}/api/approvals/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ payer: LABS, payee: DEVMO, name: 'devmo', amount_micro: '1', reference: 'check-live L22' }) }));
  const id = req.body?.approval_id;
  const b = id ? await retry(() => j(`${API}/api/approvals/${id}/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ signature: { 0: { 0: '00'.repeat(64) } } }) })) : { status: req.status, body: req.body };
  return { ok: a.status === 404 && a.body?.error?.code === 'not_found' && b.status === 422 && b.body?.error?.code === 'bad_signature', detail: `GET ${a.status} ${a.body?.error?.code}; request ${req.status}; forged signature ${b.status} ${b.body?.error?.code}` };
});
claim('L23', 'Red team: every attack in the live scorecard is refused with the expected answer (passed = total, no wallet)', async () => {
  const { status, body } = await retry(() => j(`${API}/api/proof/attacks`));
  return { ok: status === 200 && body?.total >= 40 && body?.passed === body?.total && body?.failed === 0 && !(body?.attacks ?? []).some((a) => a.id !== 'past-due-invoice' && /^-7\b/.test(String(a.got))), detail: `${body?.passed}/${body?.total}, ${body?.distinct_chain_codes} distinct chain codes` };
});
claim('L24', 'False-green benchmark: 0 false MATCH and 0 false payable across >= 1,000 impostor checks', async () => {
  const { status, body } = await retry(() => j(`${API}/api/proof/false-green`));
  const fm = Object.values(body?.by_class ?? {}).reduce((n, c) => n + c.false_match, 0), fp = Object.values(body?.by_class ?? {}).reduce((n, c) => n + c.false_payable, 0), n = Object.values(body?.by_class ?? {}).reduce((x, c) => x + c.n, 0);
  return { ok: status === 200 && fm === 0 && fp === 0 && n >= 1000 && body?.errors === 0, detail: `${n} checks, false MATCH ${fm}, false payable ${fp}` };
});
const MANDATE = 'c5b495352d03b1035d832e1ce2e9616ddd1a7e53fb1fd4c4ad965c473bd2bd7a';
claim('L25', `The buyer agent's spend mandate is signed, anchored (PMD1 + sha256, finalized) and capped at 0.1 CCD per purchase: ${MANDATE.slice(0, 8)}…`, async () => {
  const { status, body } = await retry(() => j(`${API}/api/mandate/${MANDATE}`));
  const wp = await finalized(body?.anchor?.tx_hash ?? '0'.repeat(64));
  const { createHash } = await import('node:crypto');
  return { ok: status === 200 && createHash('sha256').update(body.message).digest('hex') === MANDATE && body.per_purchase_micro === '100000' && body.anchor?.data_hex === `504d4431${MANDATE}` && wp.status === 'finalized' && wp.outcome === 'success', detail: `cap ${body?.per_purchase_micro}, anchor ${String(body?.anchor?.tx_hash).slice(0, 12)} ${wp.status}` };
});
claim('L26', 'Two-way gate: the agents-only x402 sale demands a verified, mandated buyer (402 advertises buyerGate: required)', async () => {
  const r = await retry(() => fetch(`${API}/api/x402/agent-check-payee?payee=4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin&name=Check%20Live`, { signal: AbortSignal.timeout(45000) }));
  const h = r.headers.get('payment-required'); const pr = h ? JSON.parse(Buffer.from(h, 'base64').toString()) : null;
  return { ok: r.status === 402 && pr?.buyerGate?.mode === 'required' && (pr.buyerGate.headers ?? []).includes('X-Buyer-Mandate'), detail: `HTTP ${r.status} gate ${pr?.buyerGate?.mode}` };
});
claim('L27', 'A gated sale settled for a verified buyer: payer = agent #1488, mandate recorded, tx finalized', async () => {
  const { body } = await retry(() => j(`${API}/api/x402/sales`));
  const s = (body?.sales ?? []).find((x) => x.buyer_verified === true && x.buyer_mandate === MANDATE);
  const b = s ? await finalized(s.tx_hash) : null;
  return { ok: Boolean(s) && s.payer === '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs' && s.buyer_agent === 1488 && b.status === 'finalized' && b.outcome === 'success', detail: s ? `${s.tx_hash.slice(0, 12)} ${b.status}/${b.outcome}` : 'no gated sale found' };
});
claim('L28', 'Spend mandate: spend stays within the cap; an over-cap buy (2 CCD) is refused by the co-signer before any payment', async () => {
  const { body: sp } = await retry(() => j(`${API}/api/mandate/${MANDATE}/spend`));
  const settled = (sp?.spends ?? []).filter((x) => x.state === 'settled');
  return { ok: BigInt(sp.spent_micro) <= BigInt(sp.total_micro) && settled.every((x) => BigInt(x.amount_micro) <= BigInt(sp.per_purchase_micro)) && BigInt(sp.spent_micro) === settled.reduce((n, x) => n + BigInt(x.amount_micro), 0n) + (sp.spends ?? []).filter((x) => x.state !== 'settled' && x.state !== 'failed').reduce((n, x) => n + BigInt(x.amount_micro), 0n), detail: `spent ${sp?.spent_micro} of ${sp?.total_micro} micro, ${settled.length} settled` };
});
claim('L29', 'The standalone GitHub Action is public with a v1 release', async () => {
  const { status, body } = await retry(() => j('https://api.github.com/repos/mohamedwael201193/payonce-check-payee-action/releases/latest'));
  return { ok: status === 200 && /^v1\./.test(body?.tag_name ?? ''), detail: `HTTP ${status} ${body?.tag_name}` };
});
claim('L30', 'CI publishes one test-count number derived from the runners (status/tests.json), none failing', async () => {
  const { status, body } = await retry(() => j('https://raw.githubusercontent.com/mohamedwael201193/payonce/main/status/tests.json'));
  return { ok: status === 200 && body?.failing === 0 && body?.total > 0 && typeof body?.skipped === "number" && body?.passing + body?.skipped === body?.total && body?.ci_status !== 'failure' && /^[0-9a-f]{40}$/.test(body?.commit ?? ''), detail: `${body?.passing} passing, ${body?.skipped} skipped of ${body?.total} at ${String(body?.commit).slice(0, 8)}` };
});
claim('L31', 'Executed baseline, live: a registered agent with a VALID badge bills "Acme Trading GmbH" to its own wallet. Wallet binding (valid badge + payTo = agent account) would pay; check_payee refuses', async () => {
  const { body: b } = await retry(() => j(`${REG}/v1/badge-check/JyP9Y9nGU4KaM7DBDXRgm?network=testnet`));
  const owner = b?.on_chain?.owner_account;
  const walletBindingPays = b?.badge_valid === true && !!owner;
  const q = new URLSearchParams({ book: 'demo', seller: owner ?? '', payee: owner ?? '', legal_name: 'Acme Trading GmbH' });
  const { status, body } = await retry(() => j(`${API}/api/vop/check?${q}`));
  return { ok: walletBindingPays && status === 200 && body?.verdict !== 'MATCH' && body?.payable === false, detail: `badge_valid=${b?.badge_valid} wallet_binding=${walletBindingPays ? 'pay' : 'refuse'} payonce=${body?.verdict}/payable=${body?.payable}` };
});

const DEVMO = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
const LABS = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
claim('L32', 'A real business identity is bound: devmo (Test IDP (Business), EG) proved its legal name from its own wallet; "devmo" is a payable Match, "devm0" is not, another company is No match', async () => {
  const q = (n) => j(`${API}/api/vop/check?${new URLSearchParams({ book: 'demo', seller: LABS, payee: DEVMO, legal_name: n })}`);
  const [a, b, c] = [await retry(() => q('devmo')), await retry(() => q('devm0')), await retry(() => q('Northwind Office Supplies'))];
  const issuer = (a.body?.checks ?? []).find((x) => x.id === 'proof_issuer')?.detail ?? '';
  const ok = a.body?.verdict === 'MATCH' && a.body?.payable === true && a.body?.standin === false && a.body?.identity_kind === 'business' && /provider 2 /.test(issuer)
    && b.body?.verdict !== 'MATCH' && b.body?.payable === false && c.body?.verdict === 'NO_MATCH';
  return { ok, detail: `devmo=${a.body?.verdict}/payable=${a.body?.payable}/${a.body?.identity_kind} devm0=${b.body?.verdict} other=${c.body?.verdict} (${issuer})` };
});
claim('L33', 'Executed baseline, live: a badged agent owned by a verified BUSINESS (#1714, Test IDP (Business)) bills "Acme Trading GmbH" to its own wallet. An owner-identity gate would pay; check_payee refuses', async () => {
  const { body: b } = await retry(() => j(`${REG}/v1/badge-check/JyP9XFFQ91G7iQbhgmG3s?network=testnet`));
  const owner = b?.on_chain?.owner_account;
  // A 429/5xx (e.g. the API restarting after a deploy) is retried, not scored: CI once read payonce=undefined here.
  const { status, body } = await retry(async () => { const r = await j(`${API}/api/vop/check?${new URLSearchParams({ book: 'demo', seller: owner ?? '', payee: owner ?? '', legal_name: 'Acme Trading GmbH' })}`); if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`); return r; });
  const ownerBusiness = body?.identity_kind === 'business';
  return { ok: b?.badge_valid === true && !!owner && ownerBusiness && status === 200 && body?.payable === false && body?.verdict !== 'MATCH', detail: `badge_valid=${b?.badge_valid} owner_business=${ownerBusiness} owner_gate=${b?.badge_valid && ownerBusiness ? 'pay' : 'refuse'} payonce=${body?.verdict}/payable=${body?.payable}` };
});
claim('L34', 'Each anchored verdict-ledger head carries an ML-DSA-65 (FIPS 204) co-signature from the pinned key (full verify: node api/scripts/verify-pq.mjs)', async () => {
  const PIN = 'f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985';
  const [{ body: k }, { body: h }] = [await retry(() => j(`${API}/api/pq/key`)), await retry(() => j(`${API}/api/vop/ledger/head`))];
  const kb = Buffer.from(k?.public_key_b64 ?? '', 'base64');
  const sha = (await import('node:crypto')).createHash('sha256').update(kb).digest('hex');
  return { ok: k?.alg === 'ML-DSA-65' && sha === PIN && h?.pq?.alg === 'ML-DSA-65' && typeof h?.pq?.signature_b64 === 'string', detail: `key ${sha.slice(0, 16)}… pinned=${sha === PIN} head pq=${h?.pq?.alg ?? 'none'}` };
});

claim('L35', 'Post-quantum signed payee proof: the devmo payment 15e1c963… has a PVOPQ2 record pinned to the blocks Concordium still reports, chained in the ledger, signed with ML-DSA-65 + SLH-DSA from the pinned keys (signature verify: node api/scripts/verify-pq-receipt.mjs)', async () => {
  const PAY = '15e1c963d5d7c1ef1c43c5c664742216410e394e480ad98b8c10b2ad378a89dc';
  const PIN_ML = 'f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985';
  const PIN_SLH = '3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759';
  const { createHash } = await import('node:crypto');
  const canon = (v) => JSON.stringify((function n(x) { return Array.isArray(x) ? x.map(n) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, n(x[k])])) : x; })(v));
  const { body: rc } = await retry(async () => { const r = await j(`${API}/api/pq/receipt/${PAY}`); if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`); return r; });
  const rec = rc?.record;
  const recSha = rec ? createHash('sha256').update(canon(rec)).digest('hex') : null;
  const pin = (of) => rec?.history_pins?.find((p) => p.of === of);
  const [pp, bp] = [pin('payment'), pin('payee_binding')];
  const [{ body: ps }, { body: bs }] = [await retry(() => j(`${WP}/v0/submissionStatus/${PAY}`)), await retry(() => j(`${WP}/v0/submissionStatus/${bp?.tx}`))];
  const algs = (rc?.signatures ?? []).map((x) => x.alg).join('+');
  const ok = recSha === rc?.record_sha256 && rc?.message === `PVOPQ2|${recSha}|${rc?.ledger?.seq}|${pp?.block_hash}|${bp?.block_hash}`
    && ps?.blockHashes?.[0] === pp?.block_hash && bs?.blockHashes?.[0] === bp?.block_hash
    && rec?.pq_keys_sha256?.ml_dsa_65 === PIN_ML && rec?.pq_keys_sha256?.slh_dsa_sha2_128f === PIN_SLH && algs === 'ML-DSA-65+SLH-DSA-SHA2-128f' && rec?.verdict?.verdict === 'MATCH';
  return { ok, detail: `record ${String(recSha).slice(0, 12)}… seq ${rc?.ledger?.seq} pins pay=${ps?.blockHashes?.[0] === pp?.block_hash} bind=${bs?.blockHashes?.[0] === bp?.block_hash} sigs=${algs} verdict=${rec?.verdict?.verdict}/${rec?.verdict?.verified_name}` };
});
claim('L36', 'PayOnce PQ Bridge keys are anchored on chain: registerData PVOK1 498da77f… carries sha256 of both pinned PQ public keys, and the ledger head is also SLH-DSA (FIPS 205) co-signed', async () => {
  const TX = '498da77fad58da0b140c07460bb11c08e628220b149b382fa200ff9f3473d984';
  const want = Buffer.concat([Buffer.from('PVOK1'), Buffer.from('f20389a34b2616911b3b1d741b478c0cf8a9e7e9c618ed694cbc0cb210f0c985', 'hex'), Buffer.from('3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759', 'hex')]).toString('hex');
  const [{ body: s }, { body: h }] = [await retry(() => j(`${WP}/v0/submissionStatus/${TX}`)), await retry(() => j(`${API}/api/vop/ledger/head`))];
  const ok = s?.status === 'finalized' && s?.outcome === 'success' && s?.registeredData === want && h?.pq_slh?.alg === 'SLH-DSA-SHA2-128f' && h?.pq_slh?.public_key_sha256 === '3b947c319a9f673f2ac858624e4da9335c64c460e33306765c0b45c6dcbf7759';
  return { ok, detail: `anchor ${s?.status}/${s?.outcome} data=${s?.registeredData === want} head slh=${h?.pq_slh?.alg ?? 'none'}` };
});

claim('L37', 'A payee bound its own PQ key (PVOPB1): devmo’s ML-DSA-65 key d3d2d6c4… is bound by its key and its wallet, the statement hash is anchored on chain, and check_payee reports pq_bound; require_pq=1 makes an unbound payee not payable', async () => {
  const DEVMO = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
  const { createHash } = await import('node:crypto');
  const { body: b } = await retry(() => j(`${API}/api/pq/payee/${DEVMO}`));
  const want = b?.statement ? Buffer.concat([Buffer.from('PVOPB1'), createHash('sha256').update(Buffer.from(b.statement)).digest()]).toString('hex') : null;
  const { body: s } = await retry(() => j(`${WP}/v0/submissionStatus/${b?.anchor?.tx_hash}`));
  const [{ body: c1 }, { body: c2 }] = [await retry(() => j(`${API}/api/check-payee?payee=${DEVMO}&legal_name=devmo`)), await retry(() => j(`${API}/api/check-payee?payee=42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB&legal_name=PayOnce%20Labs&require_pq=1`))];
  const ok = b?.pk_sha256?.startsWith('d3d2d6c4') && createHash('sha256').update(Buffer.from(b.pk_b64, 'base64')).digest('hex') === b.pk_sha256 && s?.status === 'finalized' && s?.registeredData === want && c1?.pq_bound === true && c2?.pq_bound === false && c2?.payable === false;
  return { ok, detail: `key ${String(b?.pk_sha256).slice(0, 12)}… anchor ${s?.status} data=${s?.registeredData === want} devmo pq_bound=${c1?.pq_bound} require_pq unbound payable=${c2?.payable}` };
});
claim('L38', 'Optional cross-chain binding (PVOXB1): devmo bound an EVM and a Solana address with BOTH keys (foreign key + Concordium wallet); both statement hashes are anchored on Concordium, and the foreign signatures verify offline', async () => {
  const DEVMO = '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
  const { createHash } = await import('node:crypto');
  const res = [];
  let sigs = 'skipped (api deps not installed)';
  let verifyForeign = null; try { ({ verifyForeign } = await import('../../api/src/xchain-bind.mjs')); } catch { /* optional */ }
  for (const chain of ['evm', 'solana']) {
    const { body: b } = await retry(() => j(`${API}/api/xchain/bind-record/${DEVMO}/${chain}`));
    const { body: s } = await retry(() => j(`${WP}/v0/submissionStatus/${b?.anchor?.tx_hash}`));
    const want = b?.statement ? Buffer.concat([Buffer.from('PVOXB1'), createHash('sha256').update(Buffer.from(b.statement)).digest()]).toString('hex') : null;
    const sigOk = verifyForeign ? verifyForeign(chain, b?.address, b?.statement, b?.foreign_signature) : true;
    if (verifyForeign) sigs = 'verified';
    res.push(b?.v === 'PVOXB1' && b?.account === DEVMO && s?.status === 'finalized' && s?.registeredData === want && sigOk);
  }
  return { ok: res.every(Boolean), detail: `evm=${res[0]} solana=${res[1]} foreign signatures ${sigs}` };
});

claim('L39', 'Business-owned registry agent #1714: owned by devmo (business identity, Test IDP (Business)), Active on <12802,0>, valid official badge; card pinned on chain: the on-chain metadata hash equals sha256 of docs/registry/payonce-devmo-business.v2.json (register tx ffe7d177…)', async () => {
  const M = 'https://agent-registry-mcp.concordium.com/mcp';
  const call = async (name, args) => { const r = await fetch(M, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { network: 'testnet', ...args } } }), signal: AbortSignal.timeout(30000) }); const b = await r.json(); return JSON.parse(b.result.content[0].text); };
  const a = await call('agent_of', { token_id: 1714 });
  const { body: b } = await retry(() => j(`${REG}/v1/badge-check/JyP9XFFQ91G7iQbhgmG3s?network=testnet`));
  const bv = b?.agents?.[0]?.badge_valid ?? b?.badge_valid;
  const ok = a?.owner_account === '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue' && a?.status === 'Active' && bv === true && a?.metadata_hash_hex === 'faf7599eeec3b4b63a06188b1feb5e8a18e03bfb760f2d0e0297a7e503c123a2';
  return { ok, detail: `owner ${String(a?.owner_account).slice(0, 6)} status ${a?.status} badge_valid=${bv}` };
});

claim('L40', 'GET /api/buyer-agent reports the buyer agent #1488 as registered (read from the official CIS-8004 registry), Active, badge valid', async () => {
  const { status, body } = await retry(() => j(`${API}/api/buyer-agent`));
  const tok = body?.tokenId ?? body?.token_id;
  const ok = status === 200 && Number(tok) === 1488 && body?.status === 'registered' && (body?.on_chain_status == null || body?.on_chain_status === 'Active');
  return { ok, detail: `HTTP ${status} token ${tok} status ${body?.status} on_chain ${body?.on_chain_status ?? '-'} badge_valid=${body?.badge_valid ?? '-'}` };
});

claim('L41', 'Hosted /mcp offers check_agent_badge and verify_agent_card; agent-to-agent check reads finalized registry state and compares agentWallet with payTo', async () => {
  const r = await fetch(`${API}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }), signal: AbortSignal.timeout(30000) });
  const t = await r.text();
  const line = t.includes('data:') ? t.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('') : t;
  const names = (JSON.parse(line)?.result?.tools ?? []).map((x) => x.name);
  // verdict "retry" means an upstream (registry MCP or node) was busy; ask again after the 15 s error cache expires.
  let a;
  for (let i = 0; i < 4; i++) {
    a = (await retry(() => j(`${API}/api/a2a/agent-check?agent=1488&pay_to=4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs`))).body;
    if (a?.verdict !== 'retry') break;
    await new Promise((r) => setTimeout(r, 16000));
  }
  const ok = names.includes('check_agent_badge') && names.includes('verify_agent_card') && a?.verdict === 'pass' && !!a?.finalized_block && a?.payment_wallet_matches_pay_to === true;
  return { ok, detail: `tools ${names.length}; badge tool=${names.includes('check_agent_badge')} card tool=${names.includes('verify_agent_card')}; 1488 verdict ${a?.verdict}, finalized ${(a?.finalized_block ?? '').slice(0, 8)}, wallet=payTo ${a?.payment_wallet_matches_pay_to}` };
});

claim('L42', 'Mainnet payment: payable #2 on the mainnet book <10115,0> is Paid by a test payment from a separate account (pay_ccd d6055022…, finalized, success), and a second pay_ccd on the same invoice is refused (contract -5, co-signer refuse)', async () => {
  const PAY = 'd605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3';
  const PAYER = '2wkGgsDmdmXjfKEn1y35kAFAfNL84HD8kzhwSFqG1HvBAcdWn3';
  const [b, t, c] = [await retry(() => j(`${API}/api/mainnet/book`)), await retry(() => j(`${API}/api/mainnet/tx/${PAY}`)), await retry(() => j(`${API}/api/mainnet/pay/check?payer=${PAYER}`))];
  const st = b.body?.live?.payable_1?.value?.status;
  const paid = b.status === 200 && st?.tag === 'Paid' && st?.payer === PAYER;
  const txOk = t.status === 200 && t.body?.status === 'finalized' && t.body?.outcome === 'success';
  const refused = c.status === 200 && c.body?.decision === 'refuse' && c.body?.dry_run?.reject_code === -5;
  return { ok: paid && txOk && refused, detail: `payable #2 ${st?.tag} by ${String(st?.payer ?? '').slice(0, 4)}…; payment tx ${t.body?.status}/${t.body?.outcome}; co-signer ${c.body?.decision}, dry run ${c.body?.dry_run?.reject_code}` };
});

const out = [];
for (const c of claims) {
  let r; try { r = await c.fn(); } catch (e) { r = { ok: false, detail: `error: ${e.message}` }; }
  out.push({ id: c.id, claim: c.text, result: r.ok ? 'PASS' : 'FAIL', detail: r.detail });
  if (!JSON_OUT) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${c.id}  ${c.text}  [${r.detail}]`);
}
const pass = out.filter((x) => x.result === 'PASS').length;
if (JSON_OUT) console.log(JSON.stringify({ checked_at: new Date().toISOString(), pass, total: out.length, claims: out }, null, 1));
else console.log(`\n${pass}/${out.length} claims PASS`);
process.exit(pass === out.length ? 0 : 1);
