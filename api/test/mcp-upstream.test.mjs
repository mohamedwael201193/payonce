import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeUpstreamError, mcpCheckBadge, clearMcpCache, MCP_ERROR_TTL_MS } from '../src/mcp-client.mjs';

const rpc = (payload) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }), { status: 200, headers: { 'content-type': 'application/json', 'mcp-session-id': 's' } });

test('a 429/5xx inside a badge payload is an upstream error, not an invalid badge', () => {
  assert.equal(badgeUpstreamError({ badge_valid: true, http_status: 429 }), null);
  assert.match(badgeUpstreamError({ badge_valid: false, http_status: 429 }), /429/);
  assert.match(badgeUpstreamError({ badge_valid: false, http_status: 503 }), /503/);
  assert.match(badgeUpstreamError({ badge_valid: false, issues: [{ field: 'card', reason: 'Too Many Requests' }] }), /too many/i);
  assert.equal(badgeUpstreamError({ badge_valid: false, http_status: 200, issues: [{ field: 'owner_matches' }] }), null);
  assert.equal(MCP_ERROR_TTL_MS <= 15_000, true);
});

test('an upstream-error badge payload is cached at most 15 s and fresh:true bypasses the cache', async () => {
  clearMcpCache();
  let n = 0;
  const fetchImpl = async (_u, o) => { const m = JSON.parse(o.body); if (m.method === 'initialize') return rpc({}); n += 1; return rpc(n === 1 ? { badge_valid: false, http_status: 429 } : { badge_valid: true, issues: [] }); };
  const a = await mcpCheckBadge({ id: 'TOKEN_A', fetchImpl });
  assert.match(a.upstream_error, /429/);
  const b = await mcpCheckBadge({ id: 'TOKEN_A', fetchImpl });
  assert.equal(b.cached, true);
  const c = await mcpCheckBadge({ id: 'TOKEN_A', fetchImpl, fresh: true });
  assert.equal(c.payload.badge_valid, true); assert.equal(c.upstream_error, undefined);
  clearMcpCache();
});
