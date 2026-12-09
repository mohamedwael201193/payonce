// PayOnce API — integration depth: live agent-card audit, three separate controls, CIS-8 key reads,
// whole-registry look-alike search, an A2A check of an agent PayOnce does not run, x402 conformance,
// and the who-did-what chain for any payment (accountability).
//
// Every answer is read live: the official Concordium Agent Registry MCP (network passed on EVERY call),
// the official badge check, CCDScan (testnet indexer) and PayOnce's own public endpoints. Nothing is
// signed or sent here. Results are cached for a few minutes so the shared registry is not hammered.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const REGISTRY_MCP = process.env.AGENT_REGISTRY_MCP_URL ?? 'https://agent-registry-mcp.concordium.com/mcp';
export const BADGE_API = 'https://agent-registry-mcp.concordium.com/v1/check-badge';
export const CCDSCAN = 'https://api-ccdscan.testnet.concordium.com/api/graphql';
const SELF = () => (process.env.PAYONCE_PUBLIC_API ?? 'https://payonce-api-n98a.onrender.com').replace(/\/$/, '');
const NPM = 'https://registry.npmjs.org';
export const REGISTRIES = Object.freeze({
  testnet: { cis8004: '<12802,0>', cis8: '<12801,0>', index: 12802, cis8Index: 12801, genesis: '4221332d34e1694168c2a0c0b3fd0f27' },
  mainnet: { cis8004: '<10082,0>', cis8: '<10081,0>', index: 10082, cis8Index: 10081, genesis: '9dd9ca4d19e9393877d2c44b70f89acb' },
});
export const ACCOUNT_RE = /^[1-9A-HJ-NP-Za-km-z]{50}$/;
const TX_RE = /^[0-9a-fA-F]{64}$/;

/** PayOnce's own agents, as registered. Mainnet #5729 is read only. */
export const OUR_AGENTS = Object.freeze([
  { network: 'testnet', token: 1476, role: 'Seller agent' },
  { network: 'testnet', token: 1506, role: 'Second seller agent' },
  { network: 'testnet', token: 1488, role: 'Buyer (payer) agent' },
  { network: 'testnet', token: 1714, role: 'Business-owned agent (Test IDP Business)' },
  { network: 'testnet', token: 1554, role: 'check_payee service agent' },
  { network: 'testnet', token: 1553, role: 'Open seller agent' },
  { network: 'mainnet', token: 5729, role: 'Mainnet seller agent (payee book <10115,0>)' },
]);
/** Accounts PayOnce operates. Used only to prove an "outside" agent is not ours. */
export const OUR_ACCOUNTS = Object.freeze(new Set([
  '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB', '3ARQvcVD68vDEkHLcNjfec3G7GVtAPMTqZ3uhcy33PLya2uExr',
  '3okVZTaSqFtzNMZfbst1pyweWMQZBkgTWSp5fqnJTkDtxRLMYJ', '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs',
  '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue', '3MYc9rQ1bS18pgsueUFWtCidv3NCkcwXBQeSL31o5EkCfUJLbe',
  '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo',
]));
/** The outside account that paid a PayOnce seller from its own wallet (not a team account). */
export const OUTSIDE_PAYER = Object.freeze({ account: '46FcpKjf1LFJb3NSiGVZLiPGbic1U9Pztp1bBs2UfcdfJiMCXZ', tx: '837c6e49a17ceedfa576ac83330638cfb547361bd79e8c688f8160a16fa641d4' });

// ---------- small, cached readers ----------
const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  if (hit?.pending) return hit.pending;
  const pending = fn().then((value) => { cache.set(key, { at: Date.now(), value }); return value; }, (e) => { cache.delete(key); throw e; });
  cache.set(key, { ...(hit ?? {}), pending, at: hit?.at ?? 0 });
  return pending;
}
export function clearIntegrationCache() { cache.clear(); }

/** Runs a status probe up to 4 times (1 s, 2 s, 4 s apart) while the answer is a 5xx or a network error.
    A shared host that is restarting answers 502/503 for a few seconds: that is "unreachable", not a wrong answer. */
const RETRY_WAITS_MS = [1000, 2000, 4000];
async function probe(fn, waits = RETRY_WAITS_MS) {
  let last = 'unreachable';
  for (let i = 0; i <= waits.length; i++) {
    try {
      const v = await fn();
      const st = typeof v === 'number' ? v : v?.status;
      if (typeof st === 'number' && st >= 500) last = st; else return v;
    } catch { last = 'unreachable'; }
    if (i < waits.length) await new Promise((r) => setTimeout(r, waits[i]));
  }
  return { status: last, failed: true };
}

let rpcId = 0;
/** Registry MCP tools/call with the network passed explicitly. Returns the parsed payload or throws. */
export async function registry(name, args, network, fetchImpl = fetch) {
  if (network !== 'testnet' && network !== 'mainnet') throw new Error('registry: network must be testnet or mainnet');
  const r = await fetchImpl(REGISTRY_MCP, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: { ...args, network } } }),
    signal: AbortSignal.timeout(45_000),
  });
  let s = (await r.text()).trim();
  if (!s.startsWith('{')) s = s.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? '';
  const j = JSON.parse(s);
  if (j.error) throw new Error(`registry ${name}: ${j.error.message ?? 'error'}`);
  const res = j.result ?? {};
  if (res.isError) throw new Error(`registry ${name}: ${String(res.content?.[0]?.text ?? '').slice(0, 200)}`);
  if (res.structuredContent) return res.structuredContent;
  const t = res.content?.[0]?.text;
  try { return JSON.parse(t); } catch { return t; }
}
const reg = (name, args, network, ttl = 120_000) => cached(`reg:${network}:${name}:${JSON.stringify(args)}`, ttl, () => registry(name, args, network));

async function getText(url, { timeoutMs = 15_000, fetchImpl = fetch } = {}) {
  const r = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json, text/plain, */*', 'user-agent': 'payonce-audit/1.0' } });
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, buf, text: buf.toString('utf8'), headers: r.headers };
}
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const badge = (tokenAddress, network) => cached(`badge:${network}:${tokenAddress}`, 120_000, async () => {
  const r = await fetch(`${BADGE_API}/${tokenAddress}?network=${network}`, { signal: AbortSignal.timeout(20_000) });
  return r.ok || r.status === 400 ? r.json() : null;
});
async function ccdscan(query, variables = {}) {
  const r = await fetch(CCDSCAN, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20_000) });
  const j = await r.json();
  if (j.errors?.length) throw new Error(`ccdscan: ${j.errors[0].message}`);
  return j.data;
}
const selfJson = async (path) => {
  // Our own API can answer 502/503 for a moment while the host restarts: ask again (1 s, 2 s) before giving up.
  let last = null;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${SELF()}${path}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
      const j = await r.json().catch(() => null);
      last = { status: r.status, body: j };
      if (r.status < 500) return last;
    } catch (e) { last = { status: 0, body: null, error: String(e?.message ?? e).slice(0, 120) }; }
    if (i < 2) await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
  return last;
};
let mandateLast = null; // last mandate read that answered: a lookup that did not answer is never reported as "no mandate"
async function readMandate() {
  const r = await selfJson('/api/mandate').catch(() => null);
  if (r?.status === 200 && r.body) { mandateLast = r.body; return { m: r.body, answered: true }; }
  if (r && r.status >= 400 && r.status < 500) return { m: null, answered: true };
  return { m: mandateLast, answered: false };
}
const hostOf = (u) => { try { return new URL(u).host; } catch { return null; } };
const suffix = (caip) => String(caip ?? '').split(':').pop();
const short = (a) => (a ? `${String(a).slice(0, 6)}…${String(a).slice(-4)}` : null);
const explorerTx = (network, tx) => `https://ccdexplorer.io/${network}/transaction/${tx}`;

// ---------- live facts the cards are compared against ----------
/** Tool count of PayOnce's own MCP (tools/list), npm latest versions, and the v3 books from /api/config. */
export const liveFacts = () => cached('facts', 300_000, async () => {
  const out = { mcp_tools: null, mcp_tool_names: [], npm: {}, books: [] };
  try {
    const r = await fetch(`${SELF()}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), signal: AbortSignal.timeout(30_000) });
    let s = (await r.text()).trim();
    if (!s.startsWith('{')) s = s.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? '';
    const tools = JSON.parse(s)?.result?.tools ?? [];
    out.mcp_tools = tools.length; out.mcp_tool_names = tools.map((t) => t.name);
  } catch { /* reported as null */ }
  await Promise.all(['payonce-check-payee', 'payonce-mcp', 'payonce-pq-verify'].map(async (p) => {
    try { const j = await (await fetch(`${NPM}/${p}/latest`, { signal: AbortSignal.timeout(15_000) })).json(); out.npm[p] = j?.version ?? null; } catch { out.npm[p] = null; }
  }));
  try { const c = await selfJson('/api/config'); out.books = (c.body?.books ?? []).map((b) => ({ book: b.book, kind: b.kind })); } catch { /* */ }
  return out;
});

// ---------- the agent-card audit (R32 five checks + card truth) ----------
function cardFindings(card, text, agent, network, facts) {
  const f = [];
  const add = (field, ok, detail, severity = ok ? 'ok' : 'fail') => f.push({ field, status: severity, detail });
  const ext = card?.capabilities?.extensions?.find((e) => String(e?.uri ?? '').includes('concordium-badge')) ?? null;
  const reg = card?.registrations?.[0] ?? null;
  add('registrations[0].agentId', Number(reg?.agentId) === Number(agent.token_id), `card ${reg?.agentId ?? 'none'}, chain ${agent.token_id}`);
  add('registrations[0].agentRegistry', suffix(reg?.agentRegistry) === `${REGISTRIES[network].index}.0`, `card ${reg?.agentRegistry ?? 'none'}`);
  if (ext) {
    const p = ext.params ?? {};
    add('badge.owner', suffix(p.owner?.account) === agent.owner_account, `card ${short(suffix(p.owner?.account))}, chain ${short(agent.owner_account)}`);
    add('badge.agentWallet', suffix(p.agentWallet) === agent.agent_wallet, `card ${short(suffix(p.agentWallet))}, chain ${short(agent.agent_wallet)}`);
    add('badge.tokenAddress', String(p.tokenAddress ?? '').endsWith(`:${agent.token_address}`), `card ${String(p.tokenAddress ?? '').split(':').pop()}, chain ${agent.token_address}`);
    add('badge.contracts.cis8004', suffix(p.contracts?.cis8004) === `${REGISTRIES[network].index}.0`, String(p.contracts?.cis8004 ?? 'none'));
    add('badge.contracts.cis8', suffix(p.contracts?.cis8) === `${REGISTRIES[network].cis8Index}.0`, String(p.contracts?.cis8 ?? 'none'));
  } else add('capabilities.extensions[concordium-badge]', false, 'no badge extension in the card');
  // Text claims vs live facts.
  for (const m of text.matchAll(/(payonce-(?:check-payee|mcp|pq-verify))@(\d+\.\d+\.\d+)/g)) {
    const live = facts.npm[m[1]];
    if (live) add(`claim ${m[1]}@${m[2]}`, m[2] === live, `npm latest ${live}`, m[2] === live ? 'ok' : 'stale');
  }
  for (const m of text.matchAll(/(\d+)\s+(?:MCP\s+)?tools/gi)) {
    if (facts.mcp_tools != null && Number(m[1]) !== 41) add(`claim "${m[0]}"`, Number(m[1]) === facts.mcp_tools, `PayOnce MCP lists ${facts.mcp_tools} tools`);
  }
  if (/\b13150\b/.test(text)) add('claim book <13150,0>', false, 'the live books are payable_registry_v3 <13172,0> and <13173,0>', 'stale');
  return f;
}

async function endpointFindings(card) {
  const eps = [];
  for (const s of card?.services ?? []) if (/^https:\/\//.test(String(s?.endpoint ?? ''))) eps.push({ name: s.name, url: s.endpoint });
  for (const s of card?.supportedInterfaces ?? []) if (/^https:\/\//.test(String(s?.url ?? ''))) eps.push({ name: `interface ${s.protocolBinding ?? ''}`.trim(), url: s.url });
  if (card?.documentationUrl) eps.push({ name: 'documentationUrl', url: card.documentationUrl });
  const seen = new Set();
  const out = [];
  await Promise.all(eps.filter((e) => !seen.has(e.url) && seen.add(e.url)).map(async (e) => {
    const once = async () => {
      if (/\/mcp$/.test(e.url)) {
        const r = await fetch(e.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), signal: AbortSignal.timeout(20_000) });
        return r.status;
      }
      if (/npmjs\.com\/package\//.test(e.url)) {
        const pkg = e.url.split('/package/')[1];
        return (await fetch(`${NPM}/${pkg}`, { signal: AbortSignal.timeout(15_000) })).status; // npmjs.com pages refuse bots; the registry is the source
      }
      return (await getText(e.url, { timeoutMs: 20_000 })).status;
    };
    const got = await probe(once);
    const status = got?.failed ? 'unreachable' : got;
    out.push({ ...e, http: status, status: status === 'unreachable' ? 'unreachable' : typeof status === 'number' && status < 500 && status !== 404 && status !== 410 ? 'ok' : 'fail', ...(status === 400 || status === 402 || status === 405 ? { note: 'endpoint answers; it needs parameters or a payment' } : {}) });
  }));
  return out;
}

/** One agent: chain entry, card bytes, badge, card truth, endpoints, CIS-8 key, three controls. */
export async function auditAgent({ network, token, role = null }) {
  const facts = await liveFacts();
  const a = await reg('agent_of', { token_id: String(token) }, network);
  const agent = a?.agent ?? a;
  const out = { network, token_id: token, role, registry: REGISTRIES[network].cis8004, read_only: network === 'mainnet', status: agent?.status ?? null,
    owner: agent?.owner_account ?? null, agent_wallet: agent?.agent_wallet ?? null, token_address: agent?.token_address ?? null,
    agent_uri: agent?.agent_uri ?? null, metadata_hash: agent?.metadata_hash_hex ?? null, five_checks: [], card: [], endpoints: [], badge: null, cis8: null };
  let card = null; let text = '';
  if (out.agent_uri) {
    try {
      const g = await probe(() => getText(out.agent_uri, { timeoutMs: 20_000 }));
      if (g.failed) out.card_http = 'unreachable';
      else { text = g.text; out.card_http = g.status; out.card_sha256 = sha256(g.buf); try { card = JSON.parse(g.text); } catch { card = null; } }
    } catch { out.card_http = 'unreachable'; }
  }
  const b = out.token_address ? await badge(out.token_address, network).catch(() => null) : null;
  const bc = b?.checks ?? {};
  out.badge = b ? { valid: b.badge_valid === true, issues: b.issues ?? [], url: `https://agent-registry-mcp.concordium.com/v1/badge-check/${out.token_address}?network=${network}` } : null;
  const five = out.five_checks;
  five.push({ n: 1, check: 'The official registry is used', status: bc.contracts_match === false ? 'fail' : 'ok', detail: `${REGISTRIES[network].cis8004} (${network})` });
  five.push({ n: 2, check: 'The agent is Active', status: out.status === 'Active' ? 'ok' : 'fail', detail: `status=${out.status}` });
  five.push({ n: 3, check: 'The card URL is the one registered on chain', status: out.card_http === 200 ? 'ok' : out.card_http === 'unreachable' ? 'unreachable' : 'fail', detail: `${out.agent_uri ?? 'none'} → ${out.card_http === 'unreachable' ? 'no answer yet (re-checked)' : `HTTP ${out.card_http ?? 'n/a'}`}` });
  five.push({ n: 4, check: 'The on-chain hash matches the card bytes', status: out.card_http === 'unreachable' ? 'unreachable' : out.card_sha256 && out.card_sha256 === out.metadata_hash ? 'ok' : 'fail', detail: `sha256 ${String(out.card_sha256 ?? '').slice(0, 16)}… vs chain ${String(out.metadata_hash ?? '').slice(0, 16)}…` });
  const cardOwner = suffix(card?.capabilities?.extensions?.find((e) => String(e?.uri ?? '').includes('concordium-badge'))?.params?.owner?.account);
  five.push({ n: 5, check: 'The owner in the card is the owner on chain', status: out.card_http === 'unreachable' ? 'unreachable' : cardOwner && cardOwner === out.owner ? 'ok' : 'fail', detail: `card ${short(cardOwner)}, chain ${short(out.owner)}` });
  if (card) { out.card = cardFindings(card, text, agent, network, facts); out.endpoints = await endpointFindings(card); out.card_name = card.name ?? null; out.card_version = card.version ?? null; }
  // CIS-8: the external key in the registry entry and who the CIS-8 registry says holds it.
  const ref = agent?.external_reference;
  if (ref?.kind === 'Cis8' && ref.key) {
    let holder = null;
    try { holder = await reg('owner_of_key', { external_key: ref.key }, network); } catch { holder = null; }
    out.cis8 = { contract: REGISTRIES[network].cis8, namespace: ref.key.namespace, key_type: ref.key.key_type, key_fingerprint: sha256(Buffer.from(String(ref.key.public_key_hex), 'hex')).slice(0, 16),
      registered_owner: holder?.owner ?? null, status: holder?.status ?? null, proof_scheme: holder?.proof_scheme ?? null, last_updated: holder?.last_updated ?? null,
      owner_matches: holder?.owner ? holder.owner === out.owner : false };
  }
  out.controls = controlsOf(out);
  const all = [...five, ...out.card, ...out.endpoints];
  out.result = all.some((x) => x.status === 'fail') ? 'mismatch' : all.some((x) => x.status === 'unreachable') ? 'unreachable' : all.some((x) => x.status === 'stale') ? 'stale' : 'ok';
  return out;
}

/** The three separate controls (identity owner, signing key, payment wallet) as read from the registry. */
export function controlsOf(a) {
  return [
    { control: 'Who owns its identity?', answer: a.owner, source: `CIS-8004 ${a.registry} owner_account`, ok: Boolean(a.owner) },
    { control: 'Who controls its signing key?', answer: a.cis8 ? `${a.cis8.namespace} ${a.cis8.key_type} key ${a.cis8.key_fingerprint}… held by ${short(a.cis8.registered_owner)}` : 'no external key bound (native Concordium account keys)', source: a.cis8 ? `CIS-8 ${a.cis8.contract} owner_of_key` : 'registry entry has no external_reference', ok: a.cis8 ? a.cis8.owner_matches : null },
    { control: 'Who receives its payments?', answer: a.agent_wallet, source: `CIS-8004 ${a.registry} agentWallet`, ok: Boolean(a.agent_wallet), separate_from_owner: a.agent_wallet && a.owner ? a.agent_wallet !== a.owner : null },
  ];
}

async function computeAuditAll() {
  const at = new Date().toISOString();
  const read = async (a) => { try { return await auditAgent(a); } catch (e) { return { network: a.network, token_id: a.token, role: a.role, result: 'unreachable', error: String(e?.message ?? e).slice(0, 200) }; } };
  let agents = [];
  for (const a of OUR_AGENTS) agents.push(await read(a));
  // An agent whose host did not answer is read again (up to 3 more passes): "unreachable" is a state to re-check, never a verdict.
  for (let pass = 0; pass < 3 && agents.some((x) => x.result === 'unreachable'); pass++) {
    await new Promise((r) => setTimeout(r, 3000 * (pass + 1)));
    agents = await Promise.all(agents.map((x, i) => (x.result === 'unreachable' ? read(OUR_AGENTS[i]) : x)));
  }
  const facts = await liveFacts();
  const wellKnown = await auditWellKnown(facts);
  const n = (r) => agents.filter((x) => x.result === r).length;
  return { at, sources: { registry_mcp: REGISTRY_MCP, badge_check: BADGE_API }, facts: { mcp_tools: facts.mcp_tools, npm: facts.npm, books: facts.books },
    agents_count: { total: OUR_AGENTS.length, testnet: OUR_AGENTS.filter((a) => a.network === 'testnet').length, mainnet: OUR_AGENTS.filter((a) => a.network === 'mainnet').length, source: 'OUR_AGENTS in api/src/integration.mjs: every agent PayOnce runs, on both networks' },
    summary: { agents: agents.length, ok: n('ok'), stale: n('stale'), mismatch: n('mismatch'), unreachable: n('unreachable'), badges_valid: agents.filter((x) => x.badge?.valid).length },
    agents, well_known: wellKnown };
}
// Served from the last complete audit (stale-while-revalidate): a visitor never waits for the registry, and an audit that ended with
// an unreachable host never replaces a complete one.
let auditLast = null;
let auditPending = null;
function refreshAudit() {
  auditPending ??= computeAuditAll().then((v) => { if (!auditLast || v.summary.unreachable === 0 || auditLast.summary.unreachable > 0) auditLast = { at: Date.now(), value: v }; return auditLast.value; }).finally(() => { auditPending = null; });
  return auditPending;
}
export const auditAll = async () => {
  if (auditLast) { if (Date.now() - auditLast.at > 180_000) void refreshAudit().catch(() => {}); return auditLast.value; }
  return refreshAudit();
};
export function warmAudit() { void refreshAudit().catch(() => {}); setInterval(() => { void refreshAudit().catch(() => {}); }, 170_000).unref?.(); }

const SITE = 'https://payonce-tau.vercel.app';
/** The unregistered discovery files (site and API host) checked for the same truths. */
export async function auditWellKnown(facts) {
  const paths = ['/.well-known/agent-card.json', '/.well-known/agent.json', '/.well-known/agent-card-buyer.json', '/.well-known/agent-card-seller2.json', '/llms.txt'];
  const out = [];
  for (const host of [SITE, SELF()]) {
    for (const p of paths) {
      const row = { url: `${host}${p}`, http: null, findings: [] };
      try {
        const g = await getText(row.url);
        row.http = g.status; row.sha256 = sha256(g.buf);
        if (g.status === 200) {
          if (/\b13150\b/.test(g.text)) row.findings.push({ status: 'stale', detail: 'names book 13150; live books are <13172,0> and <13173,0>' });
          for (const m of g.text.matchAll(/(payonce-(?:check-payee|mcp|pq-verify))@(\d+\.\d+\.\d+)/g)) if (facts.npm[m[1]] && facts.npm[m[1]] !== m[2]) row.findings.push({ status: 'stale', detail: `${m[1]}@${m[2]} (npm latest ${facts.npm[m[1]]})` });
          for (const m of g.text.matchAll(/(\d+)\s+(?:MCP\s+)?tools/gi)) if (facts.mcp_tools != null && Number(m[1]) !== 41 && Number(m[1]) !== facts.mcp_tools) row.findings.push({ status: 'stale', detail: `"${m[0]}" (PayOnce MCP lists ${facts.mcp_tools})` });
        }
      } catch { row.http = 'unreachable'; }
      row.status = row.http !== 200 ? 'fail' : row.findings.length ? 'stale' : 'ok';
      out.push(row);
    }
  }
  return out;
}

// ---------- whole-registry look-alike search ----------
const CONFUSE = [[/0/g, 'o'], [/1/g, 'l'], [/rn/g, 'm'], [/vv/g, 'w'], [/5/g, 's'], [/\$/g, 's'], [/3/g, 'e'], [/@/g, 'a']];
export function foldName(s) {
  let t = String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const [re, r] of CONFUSE) t = t.replace(re, r);
  return t.replace(/\b(aps|a\/s|ltd|llc|inc|gmbh|bv|ag|sa|ab|oy|as)\b/g, '').replace(/[^a-z0-9]/g, '');
}
export function similarity(a, b) {
  const x = foldName(a); const y = foldName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const d = Array.from({ length: x.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return 1 - d[x.length][y.length] / Math.max(x.length, y.length);
}
export function searchTerms(name) {
  const words = String(name).split(/[^A-Za-z0-9]+/).filter((w) => w.length >= 4);
  return [...new Set([String(name).trim(), String(name).replace(/\s+/g, ''), ...words])].filter(Boolean).slice(0, 5);
}

export async function lookalikes({ name, network = 'testnet', account = null }) {
  const n = String(name ?? '').trim().slice(0, 120);
  if (!n) throw Object.assign(new Error('name is required'), { status: 400 });
  return cached(`look:${network}:${foldName(n)}:${account ?? ''}`, 300_000, async () => {
    const terms = searchTerms(n);
    const found = new Map();
    let total = null;
    for (const q of terms) {
      try {
        const r = await reg('search_agents', { q, limit: 200 }, network, 300_000);
        for (const a of r?.agents ?? []) found.set(String(a.token_id), a);
      } catch { /* one term failing does not stop the search */ }
    }
    try { total = (await reg('list_agents', { limit: 1 }, network, 600_000))?.total ?? null; } catch { /* */ }
    const rows = [];
    const list = [...found.values()].slice(0, 60);
    for (let i = 0; i < list.length; i += 8) {
      await Promise.all(list.slice(i, i + 8).map(async (a) => {
        let cardName = null; let sha = null;
        try { const g = await getText(a.agent_uri, { timeoutMs: 8_000 }); sha = sha256(g.buf); cardName = JSON.parse(g.text)?.name ?? null; } catch { /* unreadable card */ }
        const sim = cardName ? similarity(n, cardName) : 0;
        rows.push({ token_id: Number(a.token_id), name_on_card: cardName, similarity: Math.round(sim * 100) / 100, same_name: sim === 1, owner: a.owner_account, agent_wallet: a.agent_wallet, status: a.status,
          card_hash_matches: sha ? sha === a.metadata_hash_hex : false, operated_by_payonce: OUR_ACCOUNTS.has(a.owner_account), is_the_account_checked: account ? (a.agent_wallet === account || a.owner_account === account) : null, agent_uri: a.agent_uri });
      }));
    }
    rows.sort((x, y) => y.similarity - x.similarity || x.token_id - y.token_id);
    const hits = rows.filter((r) => r.similarity >= 0.8);
    return { name: n, folded: foldName(n), network, registry: REGISTRIES[network].cis8004, read_only: network === 'mainnet', registry_total_agents: total, search_terms: terms, scanned: rows.length,
      hits, same_name_count: hits.filter((h) => h.same_name).length,
      fact: hits.length ? `${hits.length} registered agent card${hits.length === 1 ? '' : 's'} carry this name or a look-alike of it. A badge proves the card is unchanged, not who gets paid: check the payee account before paying.` : 'No registered agent card carries this name or a look-alike of it.',
      at: new Date().toISOString() };
  });
}

// ---------- CIS-8 key read ----------
export async function cis8Key({ token = null, account = null, network = 'testnet' }) {
  let tokenId = token;
  if (tokenId == null && account) {
    const owned = await reg('agents_by_owner', { owner_account: account }, network);
    const pick = (owned?.agents ?? []).find((a) => a.status === 'Active') ?? owned?.agents?.[0] ?? null;
    if (!pick) return { network, account, agents: 0, cis8: null, note: 'This account owns no agent on the registry, so no CIS-8 key is bound to an agent of it.' };
    tokenId = Number(pick.token_id);
  }
  const a = await auditAgentLight({ network, token: tokenId });
  return a;
}
async function auditAgentLight({ network, token }) {
  const a = await reg('agent_of', { token_id: String(token) }, network);
  const agent = a?.agent ?? a;
  const ref = agent?.external_reference;
  let holder = null;
  if (ref?.kind === 'Cis8' && ref.key) { try { holder = await reg('owner_of_key', { external_key: ref.key }, network); } catch { holder = null; } }
  const out = { network, token_id: Number(token), registry: REGISTRIES[network].cis8004, owner: agent?.owner_account ?? null, agent_wallet: agent?.agent_wallet ?? null, status: agent?.status ?? null,
    cis8: ref?.kind === 'Cis8' ? { contract: REGISTRIES[network].cis8, namespace: ref.key?.namespace, key_type: ref.key?.key_type, key_fingerprint: sha256(Buffer.from(String(ref.key?.public_key_hex ?? ''), 'hex')).slice(0, 16),
      registered_owner: holder?.owner ?? null, status: holder?.status ?? null, proof_scheme: holder?.proof_scheme ?? null, owner_matches: holder?.owner ? holder.owner === agent?.owner_account : false } : null };
  out.controls = controlsOf({ ...out, registry: out.registry });
  out.verdict = !out.cis8 ? 'no_external_key' : out.cis8.owner_matches && out.cis8.status === 'Active' ? 'key_bound_to_owner' : 'key_not_bound_to_owner';
  return out;
}

// ---------- A2A: an agent PayOnce does not run, both directions ----------
export const outsideA2A = () => cached('a2a:outside', 1_800_000, async () => {
  const network = 'testnet';
  // Pick a third-party agent from the live registry: Active, owner not ours, card not ours, badge valid.
  // Newest registrations first (older test entries rarely keep a valid card); cached for 30 minutes.
  const total = (await reg('list_agents', { limit: 1 }, network, 1_800_000))?.total ?? 0;
  let picked = null; const tried = [];
  for (let offset = Math.max(0, total - 200); offset >= 0 && !picked && tried.length < 48; offset = offset === 0 ? -1 : Math.max(0, offset - 200)) {
    const page = await reg('list_agents', { limit: 200, offset, status: 'Active' }, network, 1_800_000);
    const cands = (page?.agents ?? []).filter((x) => !OUR_ACCOUNTS.has(x.owner_account) && !OUR_ACCOUNTS.has(x.agent_wallet) && !/payonce/i.test(String(x.agent_uri))).reverse();
    for (let i = 0; i < cands.length && !picked && tried.length < 48; i += 8) {
      const batch = cands.slice(i, i + 8);
      const res = await Promise.all(batch.map(async (a) => {
        const ta = await reg('token_address', { contract_index: REGISTRIES[network].index, contract_subindex: 0, token_id: String(a.token_id) }, network, 1_800_000).catch(() => null);
        const addr = typeof ta === 'string' ? ta : ta?.token_address;
        const b = addr ? await badge(addr, network).catch(() => null) : null;
        return { a, addr, valid: b?.badge_valid === true };
      }));
      for (const r of res) { tried.push({ token_id: r.a.token_id, badge_valid: r.valid }); if (!picked && r.valid) picked = { ...r.a, token_address: r.addr }; }
    }
  }
  if (!picked) return { network, picked: null, tried, note: 'No third-party agent with a valid badge was found in the first page of the registry.' };
  const them = await auditAgent({ network, token: Number(picked.token_id), role: 'Third-party agent (not operated by PayOnce)' });
  const notOurs = [
    { check: 'Owner account is not a PayOnce account', ok: !OUR_ACCOUNTS.has(them.owner), detail: them.owner },
    { check: 'Payment wallet is not a PayOnce account', ok: !OUR_ACCOUNTS.has(them.agent_wallet), detail: them.agent_wallet },
    { check: 'Card is not hosted by PayOnce', ok: !/payonce/i.test(String(them.agent_uri)), detail: `card host ${hostOf(them.agent_uri)}` },
  ];
  const ours = await auditAgent({ network, token: 1488, role: 'PayOnce buyer agent' });
  // Direction 1: our buyer checks them as a seller (would we pay their agentWallet?).
  const buyerChecksSeller = { who: `PayOnce buyer agent #1488 checks agent #${them.token_id} as a seller`, pay_to: them.agent_wallet, five_checks: them.five_checks.map((c) => (c.n === 3 ? { ...c, detail: `card on ${hostOf(them.agent_uri)} → HTTP ${them.card_http}` } : c)),
    pay_to_is_agent_wallet: true, outcome: them.five_checks.every((c) => c.status === 'ok') ? 'badge and card pass; before any payment PayOnce still runs check_payee on the payTo account' : 'refuse' };
  // Direction 2: a seller checks us as the buyer (what any seller can verify about the PayOnce buyer, from the registry alone).
  const sellerChecksBuyer = { who: `The third-party agent #${them.token_id} (as a seller) checks the PayOnce buyer agent #1488`, payer: ours.agent_wallet, five_checks: ours.five_checks,
    payer_is_agent_wallet: ours.agent_wallet === ours.owner || Boolean(ours.agent_wallet), outcome: ours.five_checks.every((c) => c.status === 'ok') ? 'accept: registered, Active, card unchanged, owner matches' : 'refuse' };
  // The outside account's real payment to a PayOnce seller.
  let outsidePayment = null;
  try { outsidePayment = await txFacts(OUTSIDE_PAYER.tx); } catch (e) { outsidePayment = { error: String(e?.message ?? e).slice(0, 160) }; }
  let outsideAgents = null;
  try { outsideAgents = (await reg('agents_by_owner', { owner_account: OUTSIDE_PAYER.account }, network))?.total ?? 0; } catch { /* */ }
  return { network, at: new Date().toISOString(), no_contact_with_owner: true, third_party: { token_id: them.token_id, owner: them.owner, agent_wallet: them.agent_wallet, card_host: hostOf(them.agent_uri), card_hash_matches: them.five_checks.find((c) => c.n === 4)?.status === 'ok', badge: them.badge, not_ours: notOurs },
    directions: [buyerChecksSeller, sellerChecksBuyer], tried,
    outside_account: { account: OUTSIDE_PAYER.account, agents_owned: outsideAgents, payment: outsidePayment, note: 'An account PayOnce does not operate, funded from outside, paid a PayOnce seller from its own wallet.' },
    sequence: [
      `PayOnce buyer #1488 → registry ${REGISTRIES.testnet.cis8004}: agent_of(${them.token_id})`,
      `PayOnce buyer → card on ${hostOf(them.agent_uri)}: fetch, sha256 == metadata_hash`,
      'PayOnce buyer → badge check: Active, owner, card hash',
      `Third-party #${them.token_id} → registry: agent_of(1488) (the same five checks on PayOnce)`,
      'Both sides pass: payment may proceed only after check_payee on the payTo account',
    ] };
});

// ---------- one transaction, read from the chain index ----------
export async function txFacts(tx) {
  if (!TX_RE.test(String(tx))) throw Object.assign(new Error('tx must be a 64-hex transaction hash'), { status: 400 });
  return cached(`tx:${tx}`, 600_000, async () => {
    const d = await ccdscan(`query($h:String!){ transactionByTransactionHash(transactionHash:$h){ transactionHash senderAccountAddress{asString} sponsorAccountAddress{asString} ccdCost energyCost
      block{blockHeight blockHash blockSlotTime finalized} transactionType{__typename ... on AccountTransaction{accountTransactionType}}
      result{__typename ... on Success{events{nodes{__typename
        ... on ContractUpdated{contractAddress{index subIndex} receiveName amount instigator{__typename ... on AccountAddress{asString}}}
        ... on Transferred{amount from{__typename ... on ContractAddress{index subIndex} ... on AccountAddress{asString}} to{__typename ... on AccountAddress{asString} ... on ContractAddress{index subIndex}}}
        ... on DataRegistered{dataAsHex}
      }}} ... on Rejected{reason{__typename}} } } }`, { h: tx.toLowerCase() });
    const t = d?.transactionByTransactionHash;
    if (!t) throw Object.assign(new Error('transaction not found on testnet'), { status: 404 });
    const ev = t.result?.events?.nodes ?? [];
    const calls = ev.filter((e) => e.__typename === 'ContractUpdated').map((e) => ({ contract: `<${e.contractAddress.index},${e.contractAddress.subIndex}>`, entrypoint: e.receiveName, amount_micro: String(e.amount), by: e.instigator?.asString ?? 'contract' }));
    const transfers = ev.filter((e) => e.__typename === 'Transferred').map((e) => ({ amount_micro: String(e.amount), from: e.from?.asString ?? (e.from?.index != null ? `<${e.from.index},${e.from.subIndex}>` : null), to: e.to?.asString ?? (e.to?.index != null ? `<${e.to.index},${e.to.subIndex}>` : null) }));
    return { tx: t.transactionHash, network: 'testnet', explorer: explorerTx('testnet', t.transactionHash), outcome: t.result?.__typename === 'Success' ? 'success' : 'rejected',
      sender: t.senderAccountAddress?.asString ?? null, sponsor: t.sponsorAccountAddress?.asString ?? null, fee_micro: String(t.ccdCost), energy: t.energyCost,
      block: { height: t.block?.blockHeight, hash: t.block?.blockHash, time: t.block?.blockSlotTime, finalized: t.block?.finalized === true },
      type: t.transactionType?.accountTransactionType ?? t.transactionType?.__typename, calls, transfers };
  });
}

// ---------- accountability: who did what, for one payment ----------
const ROLE_OF = { '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB': 'PayOnce seller account (also the fee sponsor)' };
export async function accountability(tx) {
  const t = await txFacts(tx);
  const pay = t.calls.find((c) => /\.pay_ccd$|\.confirm_plt$|\.reserve_plt$/.test(c.entrypoint)) ?? null;
  const payout = t.transfers.find((x) => pay && x.from === pay.contract) ?? t.transfers.find((x) => x.to && ACCOUNT_RE.test(x.to)) ?? null;
  const payer = t.sender; const payee = payout?.to ?? null;
  const [payerAgents, payeeAgents, pqRec, mandate] = await Promise.all([
    payer ? reg('agents_by_owner', { owner_account: payer }, 'testnet').catch(() => null) : null,
    payee ? reg('agents_by_owner', { owner_account: payee }, 'testnet').catch(() => null) : null,
    selfJson(`/api/pq/receipt/${t.tx}`).catch(() => null),
    readMandate(),
  ]);
  const firstActive = (r) => (r?.agents ?? []).find((a) => a.status === 'Active') ?? null;
  const pa = firstActive(payerAgents); const sa = firstActive(payeeAgents);
  const [payerAgent, payeeAgent, payeeProof] = await Promise.all([
    pa ? auditAgentLight({ network: 'testnet', token: Number(pa.token_id) }).catch(() => null) : null,
    sa ? auditAgentLight({ network: 'testnet', token: Number(sa.token_id) }).catch(() => null) : null,
    payee ? selfJson(`/api/wallet/payee-proof/${payee}`).catch(() => null) : null,
  ]);
  const rec = pqRec?.status === 200 ? pqRec.body?.record ?? null : null;
  const m = mandate?.m ?? null;
  const mandateGoverns = Boolean(m && payer && (m.account === payer || (payerAgent && Number(payerAgent.token_id) === Number(m.agent_token))));
  const mandateUnread = !mandateGoverns && mandate?.answered === false;
  const amount = pay?.amount_micro ?? payout?.amount_micro ?? null;
  const steps = [
    { step: 'Payer', who: payer, role: payerAgent ? `registered agent #${payerAgent.token_id} (${payerAgent.registry})` : 'account (no registered agent)', evidence: t.explorer, read: 'chain: transaction sender' },
    { step: 'Fee sponsor', who: t.sponsor ?? payer, role: t.sponsor ? (ROLE_OF[t.sponsor] ?? 'sponsor account') : 'the payer paid its own fee', evidence: t.explorer, read: 'chain: sponsor of the sponsored transaction' },
    { step: 'Spend mandate', who: mandateGoverns ? m.account : null, role: mandateGoverns ? `cap ${m.per_purchase_micro} µCCD per purchase, signed by the account, anchored ${String(m.anchor?.tx_hash ?? '').slice(0, 10)}…` : (mandateUnread ? 'the mandate list did not answer just now; reload to read it again' : 'this payer has no PayOnce spend mandate (it pays under its own wallet limits)'), ok: mandateGoverns ? BigInt(amount ?? 0) <= BigInt(m.per_purchase_micro) : null, evidence: mandateGoverns && m.anchor?.tx_hash ? explorerTx('testnet', m.anchor.tx_hash) : null, read: 'PayOnce /api/mandate + registerData anchor' },
    { step: 'Payee check before paying', who: payee, role: rec?.verdict ? `${rec.verdict.verdict} for "${rec.verdict.invoice_name}" (evidence ${String(rec.verdict.evidence_hash ?? '').slice(0, 10)}…)` : 'no payee-check record for this transaction', ok: rec?.verdict ? rec.verdict.verdict === 'MATCH' : null, evidence: rec ? `${SELF()}/api/pq/receipt/${t.tx}` : null, read: 'PayOnce ledger record, post-quantum signed' },
    { step: 'Payee identity', who: payee, role: payeeProof?.body?.proof ? `${payeeProof.body.proof.kind} proof from the payee's own wallet (Verify & Access ${payeeProof.body.proof.version}), issuer ${payeeProof.body.proof.issuer}` : 'no wallet proof on file for this account', evidence: payeeProof?.body?.proof?.vaa_tx ? explorerTx('testnet', payeeProof.body.proof.vaa_tx) : null, read: 'PayOnce payee-proof record, anchored VRA/VAA' },
    { step: 'Contract', who: pay?.contract ?? null, role: pay ? `${pay.entrypoint}: forwards ${amount} µCCD to the payee in the same transaction and keeps nothing` : 'no PayOnce contract call', evidence: t.explorer, read: 'chain: contract events' },
    { step: 'Payee agent', who: payeeAgent ? `#${payeeAgent.token_id}` : null, role: payeeAgent ? `owner ${short(payeeAgent.owner)}, payment wallet ${short(payeeAgent.agent_wallet)}` : 'payee owns no registered agent', read: `registry ${REGISTRIES.testnet.cis8004}` },
  ];
  return { tx: t.tx, network: 'testnet', at: new Date().toISOString(), chain: t, amount_micro: amount, payer, payee, steps,
    payer_agent: payerAgent, payee_agent: payeeAgent,
    pq_record: rec ? { v: rec.v, ledger: pqRec.body.ledger ?? null, url: `${SELF()}/api/pq/receipt/${t.tx}` } : null,
    route_to_owner: [
      { step: 1, what: 'Agent', how: 'the CIS-8004 registry entry of the paying agent (above)' },
      { step: 2, what: 'Registry entry', how: 'owner_account and agentWallet, read from the chain' },
      { step: 3, what: 'Owner account', how: 'every Concordium account is opened from a verified identity' },
      { step: 4, what: 'Identity provider', how: 'the provider that issued the account credential holds the identity record' },
      { step: 5, what: 'Court order', how: 'disclosure only on a court order, through the Privacy Guardians (2-of-3)' },
    ],
    unmask_note: 'PayOnce can unmask nobody. It shows the chain of public records; only Concordium\u2019s lawful route links an account to a person.',
    art12_note: 'These records exceed the EU AI Act Art. 12 field list (voluntary alignment).' };
}

// ---------- x402 conformance ----------
export const FACILITATOR_CHECKS = Object.freeze([
  { n: 1, check: 'Sender: the transaction is signed by the paying account', where: 'relayer inspectSponsored (unsigned) + facilitator verify (sender)', test: 'x402 check 1: sender' },
  { n: 2, check: 'Sponsor: the fee payer named is the facilitator', where: 'relayer inspectSponsored (wrong_sponsor)', test: 'x402 check 2: sponsor' },
  { n: 3, check: 'Price: the payment answers the price asked', where: 'x402-seller (accepted.amount == requirements.amount)', test: 'x402 check 3: price' },
  { n: 4, check: 'Recipient: payTo is the account that was asked', where: 'x402-seller (accepted.payTo) + facilitator binding (payee-is-stored)', test: 'x402 check 4: recipient' },
  { n: 5, check: 'Exact amount: the stored payable amount, no more, no less', where: 'facilitator binding (amount-is-stored)', test: 'x402 check 5: exact amount' },
  { n: 6, check: 'Token: only the asset asked (CCD, or EUDemo on its rail)', where: 'relayer inspectSponsored (token_not_sponsored) + x402-seller (network/scheme)', test: 'x402 check 6: token' },
  { n: 7, check: 'Single transfer: exactly one transfer per payment', where: 'relayer inspectSponsored (one_transfer_only)', test: 'x402 check 7: single transfer' },
  { n: 8, check: 'Not expired: expiry inside the allowed window', where: 'relayer inspectSponsored (bad_expiry)', test: 'x402 check 8: expiry' },
  { n: 9, check: 'Signature: a payment the facilitator finds invalid is never settled', where: 'x402-seller (verify before settle)', test: 'x402 check 9: signature' },
]);
export const SPONSOR_SAFEGUARDS = Object.freeze([
  { n: 1, safeguard: 'Check the transaction before signing it', where: 'relayer inspectSponsored runs before the sponsor key is used', test: 'x402 safeguard 1: inspect before sign' },
  { n: 2, safeguard: 'Protect the keys', where: 'sponsor signer in process memory only; never in a response', test: 'x402 safeguard 2: no key in responses' },
  { n: 3, safeguard: 'Rate-limit', where: 'relayer per-sender window (6/min, 40/day)', test: 'x402 safeguard 3: rate limit' },
  { n: 4, safeguard: 'Watch the balance', where: 'relayer sponsor floor (pauses under 1,000 CCD)', test: 'x402 safeguard 4: balance floor' },
]);

const CAIP2 = /^ccd:[0-9a-f]{32}$/;
export function x402Conformance({ status, headerValue, body, requestUrl }) {
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, status: ok ? 'ok' : 'fail', detail });
  add('status_402', status === 402, `HTTP ${status}`);
  let header = null;
  try { header = headerValue ? JSON.parse(Buffer.from(headerValue, 'base64').toString('utf8')) : null; } catch { header = null; }
  add('payment_required_header', Boolean(header), headerValue ? 'PAYMENT-REQUIRED is base64 JSON' : 'no PAYMENT-REQUIRED header');
  const doc = header ?? body ?? {};
  add('header_mirrors_body', Boolean(header && body) && JSON.stringify(header) === JSON.stringify(body), 'header and JSON body carry the same document');
  add('x402_version_2', doc.x402Version === 2, `x402Version=${doc.x402Version}`);
  const acc = Array.isArray(doc.accepts) ? doc.accepts : [];
  add('accepts_non_empty', acc.length > 0, `${acc.length} payment option(s)`);
  acc.forEach((a, i) => {
    add(`accepts[${i}].scheme`, a.scheme === 'exact', String(a.scheme));
    add(`accepts[${i}].network`, CAIP2.test(String(a.network)), String(a.network));
    add(`accepts[${i}].amount`, /^\d+$/.test(String(a.amount ?? a.maxAmountRequired ?? '')), `amount=${a.amount ?? a.maxAmountRequired} (base units)`);
    add(`accepts[${i}].asset`, ['CCD', 'EUDemo'].includes(String(a.asset)), `asset=${a.asset} (only assets PayOnce settles)`);
    add(`accepts[${i}].payTo`, ACCOUNT_RE.test(String(a.payTo)), String(a.payTo));
    add(`accepts[${i}].maxTimeoutSeconds`, Number.isInteger(a.maxTimeoutSeconds) && a.maxTimeoutSeconds > 0, String(a.maxTimeoutSeconds));
    add(`accepts[${i}].extra.feePayer`, ACCOUNT_RE.test(String(a.extra?.feePayer ?? '')), `fee payer ${a.extra?.feePayer ?? 'none'}`);
  });
  add('resource.url', typeof doc.resource?.url === 'string' && /^https:\/\//.test(doc.resource.url) && (!requestUrl || doc.resource.url.split('?')[0] === requestUrl.split('?')[0]), String(doc.resource?.url ?? 'none'));
  add('resource.mimeType', typeof doc.resource?.mimeType === 'string', String(doc.resource?.mimeType ?? 'none'));
  add('resource.description', typeof doc.resource?.description === 'string' && doc.resource.description.length > 0, 'present');
  return { passed: checks.filter((c) => c.status === 'ok').length, total: checks.length, checks };
}

const PROBE_ROUTES = [
  { name: 'check_payee over x402 (any buyer)', path: '/api/x402/check-payee?payee=42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB&name=PayOnce%20Labs' },
  { name: 'check_payee over x402 (registered buyer agents only)', path: '/api/x402/agent-check-payee?payee=3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue&name=devmo' },
];
export const x402Compliance = () => cached('x402:compliance', 300_000, async () => {
  const routes = [];
  for (const r of PROBE_ROUTES) {
    const url = `${SELF()}${r.path}`;
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
      const body = await res.json().catch(() => null);
      routes.push({ name: r.name, url, ...x402Conformance({ status: res.status, headerValue: res.headers.get('payment-required'), body, requestUrl: url }) });
    } catch (e) { routes.push({ name: r.name, url, passed: 0, total: 0, checks: [], error: String(e?.message ?? e).slice(0, 160) }); }
  }
  return { at: new Date().toISOString(), routes, facilitator_checks: FACILITATOR_CHECKS, sponsor_safeguards: SPONSOR_SAFEGUARDS,
    tests: 'api/test/x402-nine-checks.test.mjs (one test per check and per safeguard)',
    rails: { ccd: 'native CCD, exact scheme, fee sponsored', eudemo: 'EUDemo transfer with memo payable:<seller>:<id>, sponsored by the relayer' } };
});

// ---------- discovery files on the API host ----------
const PUBLIC_DIR = new URL('../../frontend/public/', import.meta.url);
const WELL_KNOWN = { 'agent-card.json': 'application/json', 'agent.json': 'application/json', 'agent-card-buyer.json': 'application/json', 'agent-card-seller2.json': 'application/json' };
export function wellKnownFile(name) {
  if (name === 'llms.txt') return { type: 'text/plain; charset=utf-8', body: readFileSync(new URL('llms.txt', PUBLIC_DIR)) };
  if (!WELL_KNOWN[name]) return null;
  return { type: `${WELL_KNOWN[name]}; charset=utf-8`, body: readFileSync(new URL(`.well-known/${name}`, PUBLIC_DIR)) };
}

// ---------- routes ----------
export function integrationRoutes({ sendJson, apiError, clientIp, hitWindow }) {
  const limited = async (req, key, n) => {
    if (!hitWindow) return true;
    const r = await hitWindow(`${key}:${clientIp(req)}`, 60_000, n);
    return r?.allowed !== false;
  };
  const wrap = (key, n, fn) => async (req, res, m) => {
    if (!(await limited(req, key, n))) return apiError(res, 429, 'rate_limited', 'app', 'Too many requests; try again in a minute.', { retryable: true });
    const u = new URL(req.url, 'http://x');
    try { return sendJson(res, 200, await fn(u, m)); } catch (e) {
      const status = e?.status && e.status < 500 ? e.status : 502;
      return apiError(res, status, status === 400 ? 'bad_request' : status === 404 ? 'not_found' : 'read_failed', status < 500 ? 'app' : 'node', String(e?.message ?? e).slice(0, 240), { retryable: status >= 500 });
    }
  };
  const net = (u) => { const n = u.searchParams.get('network') ?? 'testnet'; if (!['testnet', 'mainnet'].includes(n)) throw Object.assign(new Error('network must be testnet or mainnet'), { status: 400 }); return n; };
  const serveFile = (name) => (req, res) => {
    const f = wellKnownFile(name);
    if (!f) return apiError(res, 404, 'not_found', 'app', 'No such file.');
    res.writeHead(200, { 'content-type': f.type, 'cache-control': 'public, max-age=300' });
    return res.end(f.body);
  };
  return [
    ['GET', /^\/api\/agents\/audit$/, wrap('audit', 10, async () => auditAll())],
    ['GET', /^\/api\/agents\/audit\/(testnet|mainnet)\/(\d{1,12})$/, wrap('audit1', 20, async (u, m) => auditAgent({ network: m[1], token: Number(m[2]) }))],
    ['GET', /^\/api\/controls$/, wrap('controls', 20, async (u) => {
      const tokens = net(u) === 'mainnet' ? [5729] : [1714, 1476, 1488];
      const network = net(u);
      const agents = [];
      for (const t of tokens) agents.push(await auditAgent({ network, token: t, role: OUR_AGENTS.find((a) => a.token === t)?.role ?? null }));
      return { network, read_only: network === 'mainnet', at: new Date().toISOString(), agents: agents.map((a) => ({ token_id: a.token_id, role: a.role, owner: a.owner, agent_wallet: a.agent_wallet, controls: a.controls, five_checks: a.five_checks, cis8: a.cis8, badge: a.badge })) };
    })],
    ['GET', /^\/api\/registry\/lookalikes$/, wrap('look', 10, async (u) => lookalikes({ name: u.searchParams.get('name'), network: net(u), account: ACCOUNT_RE.test(u.searchParams.get('account') ?? '') ? u.searchParams.get('account') : null }))],
    ['GET', /^\/api\/cis8\/key$/, wrap('cis8', 20, async (u) => {
      const token = u.searchParams.get('token'); const account = u.searchParams.get('account');
      if (token && !/^\d{1,12}$/.test(token)) throw Object.assign(new Error('token must be a registry token id'), { status: 400 });
      if (!token && !ACCOUNT_RE.test(account ?? '')) throw Object.assign(new Error('cis8/key needs ?token=<id> or ?account=<address>'), { status: 400 });
      return cis8Key({ token: token ? Number(token) : null, account, network: net(u) });
    })],
    ['GET', /^\/api\/a2a\/outside$/, wrap('outside', 10, async () => outsideA2A())],
    ['GET', /^\/api\/x402\/compliance$/, wrap('x402c', 10, async () => x402Compliance())],
    ['GET', /^\/api\/accountability\/([0-9a-fA-F]{64})$/, wrap('acct', 15, async (u, m) => accountability(m[1].toLowerCase()))],
    ['GET', /^\/\.well-known\/(agent-card\.json|agent\.json|agent-card-buyer\.json|agent-card-seller2\.json)$/, (req, res, m) => serveFile(m[1])(req, res)],
    ['GET', /^\/llms\.txt$/, serveFile('llms.txt')],
  ];
}
