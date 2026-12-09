// GET /api/mainnet — PayOnce on Concordium MAINNET: agent, payee book, anchors, live checks.
//
// Collects, from public sources only (no keys, no writes):
//   - the official mainnet CIS-8004 Agent Registry <10082,0> (contract info + latest finalized block) via the registry MCP,
//   - the PayOnce mainnet agent (when one is registered; configured in MAINNET_AGENT below),
//   - the 6-hourly registry census for mainnet,
//   - two live mainnet check_payee reads (business identity and personal identity), identity-only mode.
// Every source is read independently: a source that does not answer is reported as unavailable and the rest is served.
import { loadCensus } from './census.mjs';
import { checkMainnet } from './vop-mainnet.mjs';

const REGISTRY_MCP = process.env.AGENT_REGISTRY_MCP_URL ?? 'https://agent-registry-mcp.concordium.com/mcp';

/** PayOnce's own agent on the mainnet registry: #5729, registered 4 Dec 2026 12:46 Cairo by sponsored CIS-8004.register; card pinned 12:56 Cairo by sponsored setAgentURI. */
export const MAINNET_AGENT = Object.freeze({
  registry: '<10082,0>',
  token_id: 5729,
  badge: 'Mf22qL3p1w4rvzDsegvv7',
  owner: '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo',
  registration_tx: '40dab06639045a543dbc5d62aca41831a2de5182cf2155a538aca43b2a298bb9',
  card_pin_tx: 'ff00d057a89d6a11bd3ef7b58ccb858c93050d4eca84656a092cb1c967d135f5',
});

/** Live mainnet reads shown on /mainnet. Public mainnet accounts that own registry agents. */
export const MAINNET_SAMPLES = Object.freeze([
  { id: 'payonce_agent', label: 'PayOnce mainnet agent #5729: the account that owns it, payee of the mainnet book <10115,0>', payee: MAINNET_AGENT.owner, name: 'PayOnce' },
  { id: 'business', label: 'Account with a business identity (Global FinReg, mainnet provider 3)', payee: '4VgCemxxqBmz5nzxPWYQUqFgKtLkecFb6Jdx4D73bBTCfiQXEc', name: 'Business' },
  { id: 'person', label: 'Account with a personal identity (Notabene, mainnet provider 1)', payee: '45R4vB9JnXDUkYVNBrQE8yyg6o2qH32g7fX5N7i9yWxHxnFP7J', name: 'Invoice payee' },
]);

function parseMcp(text) {
  let t = String(text ?? '').trim();
  if (!t.startsWith('{')) t = t.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? '';
  const res = JSON.parse(t)?.result;
  return res?.structuredContent ?? JSON.parse(res?.content?.[0]?.text ?? 'null');
}

async function mcpCall(name, args, fetchImpl) {
  const r = await fetchImpl(REGISTRY_MCP, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { network: 'mainnet', ...args } } }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!r.ok) throw new Error(`registry MCP HTTP ${r.status}`);
  return parseMcp(await r.text());
}

async function badgeCheck(badge, fetchImpl) {
  const url = `https://agent-registry-mcp.concordium.com/v1/check-badge/${badge}?network=mainnet`;
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error(`badge check HTTP ${r.status}`);
  const j = await r.json();
  return { url, badge_valid: j.badge_valid ?? null, issues: j.issues ?? [] };
}

const explorerTx = (h) => `https://ccdexplorer.io/mainnet/transaction/${h}`;
let cache = null;
export const MAINNET_OVERVIEW_TTL_MS = 60_000;

export function createMainnetOverview(deps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const census = deps.census ?? (() => loadCensus());
  const check = deps.check ?? checkMainnet;
  const agent = deps.agent ?? MAINNET_AGENT;
  const now = deps.now ?? Date.now;
  // The bound seller in the mainnet payee book, checked with the name its identity proof revealed.
  const bookMatch = deps.bookMatch ?? (async () => {
    const m = await import('./mainnet-book.mjs');
    const idn = await m.mainnetVop.identityFor({ seller: MAINNET_AGENT.owner, payee: MAINNET_AGENT.owner });
    if (!idn?.name) return null;
    return { name: idn.name, r: await m.mainnetBookCheck({ payee: MAINNET_AGENT.owner, name: idn.name }) };
  });
  return async function mainnetOverview() {
    if (cache && now() - cache.at < MAINNET_OVERVIEW_TTL_MS) return { ...cache.value, cache: { hit: true } };
    const bm = await bookMatch().catch(() => null);
    const [info, net, cen, ...samples] = await Promise.allSettled([
      mcpCall('contract_info', {}, fetchImpl),
      mcpCall('network_status', {}, fetchImpl),
      census(),
      ...MAINNET_SAMPLES.map((s) => check({ payee: s.payee, name: s.name })),
    ]);
    const reg = info.status === 'fulfilled' && info.value ? {
      cis8004: `<${info.value.cis8004_contract?.index},${info.value.cis8004_contract?.subindex}>`,
      cis8: `<${info.value.cis8_contract?.index},${info.value.cis8_contract?.subindex}>`,
      module_ref: info.value.cis8004_module_ref ?? null,
      explorer: `https://ccdexplorer.io/mainnet/instance/${info.value.cis8004_contract?.index}/${info.value.cis8004_contract?.subindex}`,
      source: 'Concordium Agent Registry MCP contract_info (network=mainnet)',
    } : { cis8004: '<10082,0>', cis8: '<10081,0>', explorer: 'https://ccdexplorer.io/mainnet/instance/10082/0', source: 'configured', unavailable: String(info.reason?.message ?? '').slice(0, 120) || undefined };
    const block = net.status === 'fulfilled' && net.value ? {
      latest_height: net.value.latest_block_height ?? null,
      latest_hash: net.value.latest_block_hash ?? null,
    } : null;

    let payonceAgent = { ...agent, status: agent.token_id ? 'registered' : 'scheduled' };
    if (agent.token_id) {
      try {
        const a = await mcpCall('agent_of', { token_id: String(agent.token_id) }, fetchImpl);
        const hist = await mcpCall('agent_history', { token_id: String(agent.token_id) }, fetchImpl).catch(() => null);
        payonceAgent = {
          ...agent, status: a?.status ?? 'registered', token_address: a?.token_address ?? agent.badge, owner: a?.owner_account ?? agent.owner,
          agent_uri: a?.agent_uri ?? null, metadata_hash_hex: a?.metadata_hash_hex ?? null, registered_at: a?.registered_at ?? null,
          history: (hist?.events ?? []).map((e) => ({ event: e.event_name, tx: e.tx_hash, explorer: explorerTx(e.tx_hash), at: e.timestamp ?? null })),
        };
        if (agent.badge) payonceAgent.badge_check = await badgeCheck(agent.badge, fetchImpl).catch((e) => ({ unavailable: String(e.message).slice(0, 100) }));
      } catch (e) { payonceAgent.read_error = String(e?.message ?? e).slice(0, 120); }
    }

    const c = cen.status === 'fulfilled' ? cen.value : null;
    const m = c?.networks?.mainnet ?? null;
    const censusOut = m ? {
      generated_at_utc: c.generated_at_utc ?? null, agents_total: m.agents_total, active: m.active, badge_valid_official: m.badge_valid_official,
      distinct_owners: m.distinct_owners, distinct_owners_with_business_id: m.distinct_owners_with_business_id, stale: c.served?.stale ?? null,
      // Mainnet, read-only: check_payee (identity-only mode) on every distinct owner account of the registered agents,
      // read from a Concordium node by the 6-hourly census. A distribution of facts, not ratings: UNVERIFIED means no
      // proven name binding, not a bad agent.
      ...(c.check_payee_live_on_mainnet_payees?.verdicts ? { verdicts: {
        checked: Number(c.check_payee_live_on_mainnet_payees.accounts_checked ?? 0),
        counts: c.check_payee_live_on_mainnet_payees.verdicts,
        generated_at_utc: c.generated_at_utc ?? null,
      }, verdicts_label: (() => { const v = c.check_payee_live_on_mainnet_payees; const checked = Number(v.accounts_checked ?? 0); const owners = Number(m.distinct_owners ?? 0); const extra = Math.max(0, checked - owners);
          const np = Number(v.verdicts?.UNVERIFIED ?? 0), mt = Number(v.verdicts?.MATCH ?? 0);
          const basis = extra ? `${owners} distinct owner accounts of the ${v.agents_covered ?? m.agents_total} registered mainnet agents + ${extra} agent wallet that is not an owner` : `${owners} distinct owner accounts`;
          return `${checked} registry accounts checked live (${basis}): ${mt} Match, ${np} Not possible (no proven name binding in the mainnet payee book). PayOnce's own payee: ${(bm?.r?.verdict === 'MATCH' ? 'Match' : bm?.r?.verdict ? bm.r.verdict.replace('_',' ').toLowerCase() : 'see the Match card')}.`; })() } : {}),
    } : null;

    const reads = MAINNET_SAMPLES.map((s, i) => {
      const r = samples[i];
      if (r.status !== 'fulfilled') return { id: s.id, label: s.label, payee: s.payee, invoice_name: s.name, unavailable: String(r.reason?.message ?? '').slice(0, 120) };
      const v = r.value;
      return {
        id: s.id, label: s.label, payee: s.payee, invoice_name: s.name, verdict: v.verdict, mode: v.mode, identity_kind: v.identity_kind,
        identity_providers: v.subject?.identity_providers ?? [], source: v.subject?.source ?? null,
        registry_agents_owned: v.subject?.registry_agents_owned?.total ?? null, evidence_hash: v.evidence_hash, checked_at: v.checked_at,
        checks: (v.checks ?? []).map((x) => ({ id: x.id, ok: x.ok, detail: x.detail })),
        endpoint: `/api/vop/check?network=mainnet&payee=${s.payee}&name=${encodeURIComponent(s.name)}`,
      };
    });
    if (bm?.r) {
      const v = bm.r;
      // The book read covers the same account with its proven name; the name-only agent read would contradict it.
      if (v.verdict === 'MATCH') { const i = reads.findIndex((x) => x.id === 'payonce_agent'); if (i >= 0) reads.splice(i, 1); }
      reads.unshift({
        id: 'payonce_book', label: 'PayOnce, bound in the mainnet payee book <10115,0> by its identity name proof', payee: MAINNET_AGENT.owner, invoice_name: bm.name,
        verdict: v.verdict, payable: v.payable === true, mode: v.mode, identity_kind: v.identity_kind, verified_name: v.verified_name ?? null,
        identity_providers: v.subject?.identity_providers ?? [], source: v.subject?.source ?? null,
        registry_agents_owned: v.subject?.registry_agents_owned?.total ?? null, evidence_hash: v.evidence_hash, checked_at: v.checked_at,
        checks: (v.checks ?? []).map((x) => ({ id: x.id, ok: x.ok, detail: x.detail })),
        book: { version: v.subject?.book?.version ?? null, status: v.subject?.book?.status ?? null, proof_anchor: v.subject?.book?.proof_anchor ?? null },
        endpoint: `/api/vop/check?network=mainnet&payee=${MAINNET_AGENT.owner}&name=${encodeURIComponent(bm.name)}`,
      });
    }

    const value = {
      network: 'mainnet',
      keyless_reads: true,
      takes_payments: true,
      generated_at: new Date(now()).toISOString(),
      registry: reg,
      mainnet_block: block,
      payonce_agent: payonceAgent,
      census: censusOut,
      live_reads: reads,
      read_path: {
        check_payee: 'GET /api/vop/check?network=mainnet&payee=<account>&name=<invoice payee name>',
        mcp: 'check_payee { network: "mainnet" } on the hosted MCP https://payonce-api-n98a.onrender.com/mcp',
        mode: 'identity: the mainnet account identity (business or personal provider), the registry agents it owns, and the mainnet payee book <10115,0>',
      },
      pilot: {
        name: 'B2B accounts-payable agent paying verified suppliers',
        story: 'A company\'s accounts-payable agent receives supplier invoices, runs check_payee on the supplier account and the invoice name before every payment, pays only on Match, sends Close match to a person for a wallet-signed approval anchored on chain, and refuses No match. Every decision is a post-quantum signed record anchored on Concordium.',
      },
    };
    cache = { at: now(), value };
    return { ...value, cache: { hit: false } };
  };
}
export const mainnetOverview = createMainnetOverview();
export function clearMainnetOverviewCache() { cache = null; }
