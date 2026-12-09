// Agent-to-agent badge check (workshop 6 five checks + Concordium custody article, 1 Dec 2026).
// The authority is the registry contract read at the last FINALIZED block (CIS-8004.agentOf on <12802,0>).
// The hosted registry MCP (check_badge / agent_of / verify_agent_card) is a convenience that adds the card
// and badge checks. When a payTo is given, the agent's payment wallet (agentWallet) is compared to it:
// "who receives its payments?" must be the agent that was checked.
// Read-only: nothing is signed or sent. Testnet by default; network=mainnet (or auto-detect) checks the mainnet registry <10082,0>.
import { CIS8004_OFFICIAL, instanceUrl } from './config.mjs';
import { agentOf, grpc } from './chain-v2.mjs';
import { mcpAgentOf, mcpAgentsByOwner, mcpCheckBadge, mcpVerifyAgentCard, mcpCallTool, mcpToolJson, badgeUpstreamError } from './mcp-client.mjs';

const UPSTREAM_RE = /\b(429|50[0-4])\b|too many requests|rate.?limit|timed? ?out|timeout|unavailable|ECONNRESET|ETIMEDOUT|failed to reach|aborted/i;
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

const ACCOUNT_RE = /^[1-9A-HJ-NP-Za-km-z]{50}$/;

async function tokenAddressFor(tokenId) {
  try {
    const { message } = await mcpCallTool({ name: 'token_address', arguments: { contract_index: Number(CIS8004_OFFICIAL.index), contract_subindex: Number(CIS8004_OFFICIAL.subindex ?? 0), token_id: tokenId } });
    const p = mcpToolJson(message);
    return typeof p === 'string' ? p : (p?.token_address ?? p?.address ?? null);
  } catch { return null; }
}

/**
 * @param o.agent   numeric CIS-8004 token id, badge token address or owner account
 * @param o.payTo   optional: the account that would receive the payment
 */
const BADGE_API = 'https://agent-registry-mcp.concordium.com/v1/check-badge';
const REGISTRY_MCP = process.env.AGENT_REGISTRY_MCP_URL ?? 'https://agent-registry-mcp.concordium.com/mcp';
const MAINNET_REGISTRY = { index: 10082, subindex: 0 };
const getJson = async (url, fetchImpl) => { const r = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) }); return r.ok || r.status === 400 ? r.json() : null; };

async function mcpMainnet(name, args, fetchImpl) {
  const r = await fetchImpl(REGISTRY_MCP, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { network: 'mainnet', ...args } } }), signal: AbortSignal.timeout(20_000) });
  if (!r.ok) return null;
  let s = (await r.text()).trim();
  if (!s.startsWith('{')) s = s.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? '';
  const res = JSON.parse(s)?.result; return res?.structuredContent ?? JSON.parse(res?.content?.[0]?.text ?? 'null');
}

/** Which registry does this id live on? A badge token address carries its network; an account is looked up on both. */
export async function detectNetwork(id, fetchImpl = fetch) {
  if (/^\d{1,20}$/.test(id)) return 'testnet';
  try {
    if (ACCOUNT_RE.test(id)) {
      const [m, tn] = await Promise.all([getJson(`${BADGE_API}/${id}?network=mainnet`, fetchImpl), getJson(`${BADGE_API}/${id}?network=testnet`, fetchImpl)]);
      return (m?.agent_count ?? 0) > 0 && !((tn?.agent_count ?? 0) > 0) ? 'mainnet' : 'testnet';
    }
    const j = await getJson(`${BADGE_API}/${id}?network=mainnet`, fetchImpl);
    return j?.network === 'mainnet' ? 'mainnet' : 'testnet';
  } catch { return 'testnet'; }
}

/** Mainnet: the official badge check (15 checks) plus agent_of for the payment wallet. Read-only. */
async function mainnetBadge({ id, payTo, fetchImpl }) {
  let badgeId = id;
  if (/^\d{1,20}$/.test(id)) { const ta = await mcpMainnet('token_address', { contract_index: MAINNET_REGISTRY.index, contract_subindex: 0, token_id: id }, fetchImpl).catch(() => null); badgeId = typeof ta === 'string' ? ta : (ta?.token_address ?? ta?.address ?? id); }
  let b = await getJson(`${BADGE_API}/${badgeId}?network=mainnet`, fetchImpl).catch(() => null);
  if (b?.agents) b = b.agents.find((a) => a?.on_chain?.status === 'Active') ?? b.agents[0] ?? null;
  const c = b?.checks ?? {};
  const tokenId = b?.token_id ?? null;
  const ao = tokenId != null ? await mcpMainnet('agent_of', { token_id: String(tokenId) }, fetchImpl).catch(() => null) : null;
  const agentWallet = ao?.agent_wallet ?? null;
  const checks = [];
  const push = (n, check, status, detail, source) => checks.push({ n, check, status, detail, source });
  const st = (v) => (v === true ? 'ok' : v === false ? 'fail' : 'not_run');
  push(1, 'Agent exists on the official mainnet CIS-8004 registry', b ? st(c.on_chain_agent_found) : 'not_run', b ? `token ${tokenId}` : 'the registry did not answer', 'official badge check (network=mainnet)');
  push(2, 'Agent status is Active (not revoked)', st(c.status_active), `status=${b?.on_chain?.status ?? '?'}`, 'official badge check');
  push(3, 'Agent card hash equals the on-chain metadata hash', st(c.hash_matches_on_chain), b?.card_sha256 ? `card ${b.card_sha256.slice(0, 12)}…` : 'card not available', 'official badge check');
  push(4, 'Owner in the badge equals the on-chain owner', st(c.owner_matches), `owner=${b?.on_chain?.owner_account ?? '?'}`, 'official badge check');
  if (payTo) push(5, "Agent's payment wallet (agentWallet) is the payTo that would receive the payment", agentWallet ? (agentWallet === payTo ? 'ok' : 'fail') : 'not_run', `agentWallet=${agentWallet ?? 'none'}, payTo=${payTo}`, 'registry MCP agent_of (network=mainnet)');
  else push(5, "Agent's payment wallet (agentWallet)", agentWallet ? 'info' : 'not_run', agentWallet ? `agentWallet=${agentWallet}` : 'no agentWallet returned', 'registry MCP agent_of (network=mainnet)');
  push(6, 'Registry is the official mainnet CIS-8004 registry', st(c.contracts_match), `registry <${MAINNET_REGISTRY.index},0>`, 'official badge check');
  push(7, 'Concordium Badge check (15 checks)', b ? (b.badge_valid ? 'ok' : 'fail') : 'not_run', b ? `badge_valid=${b.badge_valid}, issues=${JSON.stringify(b.issues ?? [])}` : 'badge check not available', 'official badge check');
  const failed = checks.filter((x) => x.status === 'fail');
  const core = checks.filter((x) => [1, 2].includes(x.n)).every((x) => x.status === 'ok');
  const verdict = failed.length ? 'refuse' : (core ? 'pass' : 'retry');
  const advice = verdict === 'pass' ? 'The agent is registered and Active on the mainnet registry and its badge is valid.' : verdict === 'retry' ? 'The mainnet registry read did not complete. Retry in a few seconds before deciding.' : `Do not treat this agent as verified: ${failed.map((x) => x.check).join('; ')}.`;
  return { agent: id, token_id: tokenId, token_address: b?.token_address ?? null, network: 'mainnet', registry: `<${MAINNET_REGISTRY.index},0>`, registry_url: `https://ccdexplorer.io/mainnet/instance/${MAINNET_REGISTRY.index}/0`, authority: 'official Concordium badge check on the mainnet registry', on_chain: b?.on_chain ? { owner_account: b.on_chain.owner_account, status: b.on_chain.status } : null, agent_wallet: agentWallet, pay_to: payTo ?? null, payment_wallet_matches_pay_to: payTo && agentWallet ? agentWallet === payTo : null, badge_valid: b?.badge_valid ?? null, card_match: c.hash_matches_on_chain ?? null, agent_uri: b?.agent_uri ?? null, checks, verdict, agent_advice: advice, checked_at: new Date().toISOString() };
}

export async function agentBadgeA2A({ agent, payTo = null, network = 'auto', fetchImpl = fetch } = {}) {
  const id = String(agent ?? '').trim();
  const net = network === 'mainnet' || network === 'testnet' ? network : await detectNetwork(id, fetchImpl);
  if (net === 'mainnet') return { ...(await mainnetBadge({ id, payTo, fetchImpl })), network_source: network === 'mainnet' ? 'argument' : 'auto-detected' };
  const checks = [];
  const push = (n, check, status, detail, source) => checks.push({ n, check, status, detail, source });
  let tokenId = /^\d{1,20}$/.test(id) ? Number(id) : null;
  let tokenAddress = null;
  let mcpAgent = null;
  let resolvedAs = tokenId != null ? 'token_id' : null;
  let ownedCount = null;

  if (tokenId != null) {
    try { mcpAgent = (await mcpAgentOf({ tokenId })).payload; } catch { /* chain read below decides */ }
    tokenAddress = mcpAgent?.token_address ?? (await tokenAddressFor(tokenId));
  } else if (ACCOUNT_RE.test(id)) {
    // An owner account: the registry MCP lists the agents it owns (agents_by_owner).
    resolvedAs = 'owner_account';
    try {
      const owned = (await mcpAgentsByOwner({ owner: id })).payload;
      const list = (Array.isArray(owned?.agents) ? owned.agents : []).filter((a) => a?.owner_account === id);
      const pick = list.find((a) => String(a?.status ?? '').toLowerCase() === 'active') ?? list[0] ?? null;
      if (pick?.token_id != null) tokenId = Number(pick.token_id);
      ownedCount = list.length;
    } catch { /* chain read below decides */ }
    if (tokenId != null) {
      try { mcpAgent = (await mcpAgentOf({ tokenId })).payload; } catch { /* */ }
      tokenAddress = mcpAgent?.token_address ?? (await tokenAddressFor(tokenId));
    }
  } else {
    resolvedAs = 'badge_token_address';
    tokenAddress = id;
    try {
      const b = (await mcpCheckBadge({ id })).payload;
      const t = b?.token_id ?? b?.badges?.[0]?.token_id;
      if (t != null) tokenId = Number(t);
    } catch { /* resolved below */ }
    if (tokenId != null) { try { mcpAgent = (await mcpAgentOf({ tokenId })).payload; } catch { /* */ } }
  }

  // 1–2. Finalized chain read: the authority.
  let chain = null; let chainErr = null;
  let chainBusy = false;
  if (tokenId != null) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try { chain = await agentOf(await grpc(), tokenId, { finalized: true }); chainErr = null; break; } catch (e) {
        chainErr = String(e?.message ?? e).slice(0, 160);
        chainBusy = /RESOURCE_EXHAUSTED|UNAVAILABLE|Too Many Requests|HTTP status code (429|502|503|504)|ECONNRESET|ETIMEDOUT|DEADLINE/i.test(chainErr) || [8, 14, 4].includes(Number(e?.code));
        if (!chainBusy) break;
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
  }
  const finalizedBlock = chain?._finalizedBlock ?? null;
  push(1, 'Agent exists on the official CIS-8004 registry (finalized block)', chain ? 'ok' : (tokenId == null || chainBusy ? 'not_run' : 'fail'),
    chain ? `token ${tokenId}, finalized block ${finalizedBlock}` : (tokenId == null ? 'could not resolve a token id from the given id' : (chainBusy ? 'the node is busy; the finalized read did not complete, retry in a few seconds' : `agentOf(${tokenId}) returned nothing${chainErr ? ` (${chainErr})` : ''}`)),
    'chain: CIS-8004.agentOf at last finalized block');
  push(2, 'Agent status is Active (not revoked)', chain ? (chain.statusName === 'Active' ? 'ok' : 'fail') : 'not_run',
    chain ? `status=${chain.statusName}` : 'no finalized record', 'chain: finalized block');

  // Badge + card via the registry MCP.
  // A 429/5xx or timeout from the registry MCP is retried with backoff; if it persists the answer is
  // verdict "retry" with badge_valid null and upstream_error, never an invalid badge and never "refuse".
  let badge = null; let card = null; let upstreamError = null;
  if (tokenAddress && tokenId != null) {
    for (let i = 0; i < 3; i += 1) {
      try {
        const r = await mcpCheckBadge({ id: tokenAddress, fresh: i > 0 });
        const up = r.upstream_error ?? badgeUpstreamError(r.payload);
        if (!up) { badge = r.payload; upstreamError = null; break; }
        upstreamError = `registry MCP check_badge: ${up}`;
      } catch (e) {
        const msg = String(e?.message ?? e);
        upstreamError = `registry MCP check_badge: ${UPSTREAM_RE.test(msg) ? msg.slice(0, 120) : 'did not answer'}`;
      }
      if (i < 2) await sleepMs(1500 * (i + 1));
    }
  }
  if (tokenId != null) {
    try {
      card = (await mcpVerifyAgentCard({ tokenId })).payload;
      const hs = Number(card?.fetched?.http_status ?? card?.http_status);
      if (card && card.match !== true && (hs === 429 || (hs >= 500 && hs <= 599))) { upstreamError ??= `agent card host: HTTP ${hs}`; card = null; }
    } catch { /* */ }
  }

  const cardHash = card?.fetched?.sha256_hex ?? badge?.card_sha256 ?? null;
  const onChainHash = card?.on_chain_hash_hex ?? badge?.on_chain?.metadata_hash_hex ?? null;
  const hashOk = cardHash && onChainHash ? cardHash.toLowerCase() === onChainHash.toLowerCase() : null;
  push(3, 'Agent card hash equals the on-chain metadata hash', hashOk == null ? 'not_run' : (hashOk ? 'ok' : 'fail'),
    hashOk == null ? 'card or on-chain hash not available' : `card ${cardHash.slice(0, 12)}… / on-chain ${onChainHash.slice(0, 12)}…`, 'registry MCP verify_agent_card');

  const ownerChain = chain?.owner ?? null;
  const ownerMcp = mcpAgent?.owner_account ?? badge?.on_chain?.owner_account ?? null;
  const ownerOk = ownerChain && ownerMcp ? ownerChain === ownerMcp : null;
  push(4, 'Owner on the registry MCP equals the owner in finalized chain state', ownerOk == null ? 'not_run' : (ownerOk ? 'ok' : 'fail'),
    `chain owner=${ownerChain ?? '?'}, MCP owner=${ownerMcp ?? '?'}`, 'chain + registry MCP');

  const agentWallet = mcpAgent?.agent_wallet ?? null;
  if (payTo) {
    const ok = agentWallet ? agentWallet === payTo : null;
    push(5, "Agent's payment wallet (agentWallet) is the payTo that would receive the payment", ok == null ? 'not_run' : (ok ? 'ok' : 'fail'),
      `agentWallet=${agentWallet ?? 'none'}, payTo=${payTo}`, 'registry MCP agent_of (agentWallet)');
  } else {
    push(5, "Agent's payment wallet (agentWallet)", agentWallet ? 'info' : 'not_run',
      agentWallet ? `agentWallet=${agentWallet}${ownerChain && agentWallet === ownerChain ? ' (same as the owner account)' : ' (separate from the owner account)'}` : 'no agentWallet returned', 'registry MCP agent_of (agentWallet)');
  }

  const moduleRef = badge?.expected?.contracts?.cis8004 ?? `${CIS8004_OFFICIAL.index},${CIS8004_OFFICIAL.subindex}`;
  const moduleOk = String(moduleRef).replace(/\s/g, '') === `${CIS8004_OFFICIAL.index},${CIS8004_OFFICIAL.subindex}` || String(moduleRef).toLowerCase() === String(CIS8004_OFFICIAL.moduleRef ?? '').toLowerCase();
  push(6, 'Registry module reference is the official CIS-8004 registry', badge ? (moduleOk ? 'ok' : 'fail') : 'info',
    `registry <${CIS8004_OFFICIAL.index},${CIS8004_OFFICIAL.subindex}>${badge?.expected?.chain ? `, chain ${badge.expected.chain}` : ''}`, 'registry MCP check_badge');

  const badgeValid = badge?.badge_valid === true;
  push(7, 'Concordium Badge check (15 checks)', badge ? (badgeValid ? 'ok' : 'fail') : 'not_run',
    badge ? `badge_valid=${badge.badge_valid}, issues=${JSON.stringify(badge.issues ?? [])}` : (upstreamError ? `${upstreamError}; retry in a few seconds` : 'badge check not available'), 'registry MCP check_badge');

  const failed = checks.filter((c) => c.status === 'fail');
  const core = checks.filter((c) => [1, 2].includes(c.n)).every((c) => c.status === 'ok');
  const verdict = failed.length ? 'refuse' : (core && !upstreamError ? 'pass' : 'retry');
  let advice;
  if (verdict === 'pass' && payTo) advice = 'The agent is registered and Active in finalized chain state, and its payment wallet is the payTo. Run check_payee on the payTo for the name on the invoice before paying.';
  else if (verdict === 'pass') advice = 'The agent is registered and Active in finalized chain state. Pass pay_to to compare its payment wallet with the account that would be paid.';
  else if (verdict === 'retry' && tokenId == null) advice = 'No agent on the official CIS-8004 registry was found for this id. Check the token id, badge token address or owner account before dealing with this agent.';
  else if (verdict === 'retry' && upstreamError && core) advice = `The agent is registered and Active in finalized chain state, but the registry MCP badge check did not complete (${upstreamError}). Retry in a few seconds before deciding.`;
  else if (verdict === 'retry') advice = 'The finalized registry read did not complete (node busy). Retry in a few seconds before deciding.';
  else advice = `Do not treat this agent as verified: ${failed.map((c) => c.check).join('; ') || 'no finalized registry record'}.`;

  return {
    agent: id,
    token_id: tokenId,
    token_address: tokenAddress,
    resolved_as: resolvedAs,
    ...(ownedCount != null && ownedCount > 1 ? { agents_owned_by_account: ownedCount, note: `This account owns ${ownedCount} agents; the Active one is checked. Pass a token id to check another.` } : {}),
    network: 'testnet',
    network_source: network === 'testnet' ? 'argument' : 'auto-detected',
    registry: `<${CIS8004_OFFICIAL.index},${CIS8004_OFFICIAL.subindex}>`,
    registry_url: instanceUrl(CIS8004_OFFICIAL.index, CIS8004_OFFICIAL.subindex ?? 0),
    authority: 'finalized chain state (CIS-8004.agentOf); the registry MCP adds the badge and card checks',
    finalized_block: finalizedBlock,
    on_chain: chain ? { owner_account: ownerChain, status: chain.statusName } : null,
    agent_wallet: agentWallet,
    pay_to: payTo ?? null,
    payment_wallet_matches_pay_to: payTo && agentWallet ? agentWallet === payTo : null,
    badge_valid: badge?.badge_valid ?? null,
    upstream_error: upstreamError,
    answered_by: { on_chain: chain ? 'finalized chain read (CIS-8004.agentOf)' : null, badge: badge ? 'registry MCP check_badge' : null, card: card ? 'registry MCP verify_agent_card' : null },
    card_match: typeof card?.match === 'boolean' ? card.match : hashOk,
    card_sha256: cardHash, on_chain_metadata_hash: onChainHash,
    agent_uri: mcpAgent?.agent_uri ?? card?.on_chain_uri ?? null,
    checks,
    verdict,
    agent_advice: advice,
    checked_at: new Date().toISOString(),
  };
}

export const isAccount = (s) => ACCOUNT_RE.test(String(s ?? ''));
