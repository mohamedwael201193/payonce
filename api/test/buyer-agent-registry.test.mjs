// Regression: GET /api/buyer-agent on a server instance with no local record (fresh store after a redeploy)
// must report the buyer agent as the official CIS-8004 registry has it (MCP agents_by_owner), not not_registered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buyerAgentFromRegistry } from '../src/buyer-agent.mjs';
import { clearMcpCache } from '../src/mcp-client.mjs';
import { PAYER_ADDRESS } from '../src/config.mjs';

const toolResult = (payload) => ({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } });

function fakeMcp(byTool) {
  return async (_url, init) => {
    const body = JSON.parse(init.body);
    const name = body.params?.name;
    const payload = byTool[name];
    const msg = payload === undefined ? { jsonrpc: '2.0', id: body.id, error: { code: -32601, message: `no ${name}` } } : toolResult(payload);
    return new Response(JSON.stringify(msg), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

test('buyer agent resolves from the official registry MCP when no local record exists', async () => {
  clearMcpCache?.();
  const r = await buyerAgentFromRegistry({ fetchImpl: fakeMcp({
    agents_by_owner: { agents: [
      { token_id: 7, owner_account: 'someone-else', status: 'Active' },
      { token_id: 1488, owner_account: PAYER_ADDRESS, status: 'Active', agent_uri: 'https://payonce-tau.vercel.app/.well-known/registry/payonce-buyer.v4.json', agent_wallet: PAYER_ADDRESS },
    ] },
    agent_of: { token_id: 1488, token_address: 'JyP9Xp5bhbLsQrw7yTyph', owner_account: PAYER_ADDRESS },
    check_badge: { badge_valid: true, token_address: 'JyP9Xp5bhbLsQrw7yTyph' },
  }) });
  assert.equal(r.token_id, 1488);
  assert.equal(r.status, 'registered');
  assert.equal(r.on_chain_status, 'Active');
  assert.equal(r.badge_valid, true);
  assert.equal(r.source, 'official_registry_mcp');
  assert.equal(r.registry, '<12802,0>');
});

test('buyer agent stays null when the registry lists no agent for the payer account', async () => {
  clearMcpCache?.();
  const r = await buyerAgentFromRegistry({ fetchImpl: fakeMcp({ agents_by_owner: { agents: [] } }) });
  assert.equal(r, null);
});

test('buyer agent ignores a token owned by another account', async () => {
  clearMcpCache?.();
  const r = await buyerAgentFromRegistry({ fetchImpl: fakeMcp({ agents_by_owner: { agents: [{ token_id: 1488, owner_account: 'other', status: 'Active' }] } }) });
  assert.equal(r, null);
});
