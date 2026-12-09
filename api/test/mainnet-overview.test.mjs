// GET /api/mainnet: read-only mainnet overview (registry <10082,0>, PayOnce mainnet agent, census, live identity reads).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMainnetOverview, clearMainnetOverviewCache, MAINNET_AGENT } from '../src/mainnet-overview.mjs';

const mcp = (payload) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }), { status: 200 });
function fakeFetch(calls) {
  return async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push(body?.params?.name ?? String(url));
    if (String(url).includes('/v1/check-badge/')) return new Response(JSON.stringify({ badge_valid: true, issues: [] }), { status: 200 });
    if (body?.params?.name === 'contract_info') return mcp({ cis8004_contract: { index: 10082, subindex: 0 }, cis8_contract: { index: 10081, subindex: 0 }, cis8004_module_ref: 'ab' });
    if (body?.params?.name === 'network_status') return mcp({ latest_block_height: 55_000_000, latest_block_hash: 'cd' });
    if (body?.params?.name === 'agent_of') return mcp({ token_id: '6000', token_address: 'Badge6000', owner_account: '3Owner', status: 'Active', agent_uri: 'https://example.test/card.json' });
    if (body?.params?.name === 'agent_history') return mcp({ events: [{ event_name: 'Registered', tx_hash: 'ee'.repeat(32) }] });
    throw new Error(`unexpected ${url}`);
  };
}
const census = async () => ({ generated_at_utc: '2026-12-04T00:00:00Z', networks: { mainnet: { agents_total: 10, active: 9, badge_valid_official: 3, distinct_owners: 2, distinct_owners_with_business_id: 1 } }, served: { stale: false } });
const check = async ({ payee }) => ({ verdict: 'UNVERIFIED', mode: 'identity_only', identity_kind: payee.startsWith('4V') ? 'business' : 'person', subject: { identity_providers: [], source: 'node' }, checks: [], evidence_hash: 'ff' });

test.beforeEach(() => clearMainnetOverviewCache());
test('mainnet overview: registry, block, census and two live reads; no agent id before registration', async () => {
  const calls = [];
  const ov = createMainnetOverview({ fetchImpl: fakeFetch(calls), census, check, agent: { ...MAINNET_AGENT, token_id: null } });
  const r = await ov();
  assert.equal(r.network, 'mainnet');
  assert.equal(r.keyless_reads, true); assert.equal(r.read_only, undefined);
  assert.equal(r.registry.cis8004, '<10082,0>');
  assert.equal(r.mainnet_block.latest_height, 55_000_000);
  assert.equal(r.census.agents_total, 10);
  assert.equal(r.live_reads.length, 3);
  assert.deepEqual(r.live_reads.map((x) => x.identity_kind), ['person', 'business', 'person']);
  assert.equal(r.payonce_agent.status, 'scheduled');
  assert.match(r.pilot.name, /accounts-payable/);
});

test('mainnet overview: a registered agent is read from the registry with its history and badge check', async () => {
  const calls = [];
  const ov = createMainnetOverview({ fetchImpl: fakeFetch(calls), census, check, agent: { ...MAINNET_AGENT, token_id: 6000, badge: 'Badge6000' } });
  const r = await ov();
  assert.equal(r.payonce_agent.status, 'Active');
  assert.equal(r.payonce_agent.token_address, 'Badge6000');
  assert.equal(r.payonce_agent.history[0].explorer, `https://ccdexplorer.io/mainnet/transaction/${'ee'.repeat(32)}`);
  assert.equal(r.payonce_agent.badge_check.badge_valid, true);
});

test('mainnet overview: one failing source does not remove the others', async () => {
  const ov = createMainnetOverview({ fetchImpl: async () => { throw new Error('down'); }, census: async () => { throw new Error('down'); }, check, agent: MAINNET_AGENT });
  const r = await ov();
  assert.equal(r.registry.cis8004, '<10082,0>');
  assert.equal(r.census, null);
  assert.equal(r.live_reads.length, 3);
});

test('x402 agents-only seller route wires the buyer gate as required', () => {
  const src = readFileSync(new URL('../src/vop-routes.mjs', import.meta.url), 'utf8');
  const agents = src.slice(src.indexOf('export const x402SellerAgents'), src.indexOf('const a2a ='));
  assert.match(agents, /gate: buyerGate\('required'\)/);
  assert.match(src, /\['GET', \/\^\\\/api\\\/x402\\\/agent-check-payee\$\/, \(req, res\) => sellRoute\(x402SellerAgents, req, res\)\]/);
  assert.match(src, /\['GET', \/\^\\\/api\\\/mainnet\$\//);
});
