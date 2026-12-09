// Co-signer registry gate: before the co-signer signs a payment approval it reads, live,
//   - the payer agent's CIS-8004 entry on the official registry at the last finalized block (exists, Active, not revoked),
//     its Concordium badge (valid), its agent card (hash equals the on-chain metadata hash) and its agentWallet
//     (must be the account that pays);
//   - the seller agent named on the payable (exists, Active, badge valid);
//   - the payee verdict for the payable's payee (must be Match and payable).
// Every read is recorded (registry contract, token id, finalized block hash, card hash, each check's result) and the
// record goes inside the signed approval. Any failed check: the co-signer refuses and nothing is signed.
import { createHash } from 'node:crypto';
import { agentBadgeA2A } from './agent-badge-a2a.mjs';
import { CIS8004_OFFICIAL } from './config.mjs';
import { canonicalJson } from './vop.mjs';
import { mcpCallTool, mcpToolJson } from './mcp-client.mjs';

/** agentWallet straight from the registry MCP (get_agent_wallet), used when agent_of did not return it. */
export async function registryWalletOf(tokenId) {
  for (let i = 0; i < 3; i += 1) {
    try { const { message } = await mcpCallTool({ name: 'get_agent_wallet', arguments: { token_id: Number(tokenId) } }); const w = mcpToolJson(message)?.agent_wallet; if (w) return String(w); } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
  }
  return null;
}

const ADDR = /^[1-9A-HJ-NP-Za-km-z]{50}$/;
const REGISTRY = `<${CIS8004_OFFICIAL.index},${CIS8004_OFFICIAL.subindex ?? 0}>`;
const sha = (s) => createHash('sha256').update(s).digest('hex');
const st = (r, n) => r?.checks?.find((c) => c.n === n)?.status ?? 'not_run';

/** Normalised registry read of one agent (what the co-signer saw). */
export function agentRead(r, role) {
  if (!r) return null;
  return {
    role, registry: r.registry ?? REGISTRY, token_id: r.token_id ?? null, block_hash: r.finalized_block ?? null,
    status: r.on_chain?.status ?? null, owner: r.on_chain?.owner_account ?? null, agent_wallet: r.agent_wallet ?? null,
    badge_valid: r.badge_valid ?? null, card_sha256: r.card_sha256 ?? null, on_chain_metadata_hash: r.on_chain_metadata_hash ?? null,
    card_match: r.card_match ?? null, upstream_error: r.upstream_error ?? null, source: 'CIS-8004.agentOf at the last finalized block + registry MCP check_badge / verify_agent_card',
  };
}

const ORDER = ['payer_wallet_account', 'payer_registered', 'payer_active', 'payer_badge', 'payer_card', 'payer_wallet', 'seller_active', 'seller_badge', 'payee_match'];
const CODE = { payer_registered: 'agent_not_registered', payer_active: 'agent_revoked', payer_badge: 'agent_badge_invalid', payer_card: 'agent_card_stale', payer_wallet: 'agent_wallet_mismatch', seller_active: 'seller_agent_inactive', seller_badge: 'seller_badge_invalid', payee_match: 'payee_not_match' };

/**
 * @param o.payer        paying account
 * @param o.payer_agent  CIS-8004 token id the payer declares (optional: otherwise the agent owned by the payer, if any)
 * @param o.payable      the payable read from the payee book ({ seller, payable_id, payee, agent_token, amount, status })
 * @param o.name         invoice name (optional: otherwise the payee's verified name on the book)
 * @param o.vop          check_payee service for the payable's book
 */
export async function registryGate({ payer, payer_agent = null, payable, name = null, vop, book = null, badge = agentBadgeA2A, walletOf = registryWalletOf, now = () => new Date() }) {
  const checks = [];
  const push = (id, ok, label, detail = null) => checks.push({ id, ok, label, ...(detail ? { detail } : {}) });
  const declared = payer_agent != null && String(payer_agent).trim() !== '' ? String(payer_agent).trim() : null;
  if (declared && !/^\d{1,20}$/.test(declared)) throw Object.assign(new Error('payer_agent must be a CIS-8004 token id.'), { code: 'bad_payer_agent' });
  const sellerToken = payable?.agent_token != null ? String(payable.agent_token) : null;
  const [p, s, pv] = await Promise.all([
    badge({ agent: declared ?? payer, network: 'testnet' }).catch((e) => ({ error: String(e?.message ?? e).slice(0, 120) })),
    sellerToken ? badge({ agent: sellerToken, network: 'testnet' }).catch((e) => ({ error: String(e?.message ?? e).slice(0, 120) })) : null,
    (async () => {
      if (!payable) return { verdict: null, payable: false, error: 'no payable' };
      let nm = name ? String(name).trim() : null; let src = 'invoice';
      if (!nm && vop?.identityFor) { const id = await vop.identityFor({ seller: payable.seller, payee: payable.payee }).catch(() => null); nm = id?.name ?? null; src = 'verified name on the payee book'; }
      if (!nm) return { verdict: null, payable: false, error: 'no name to check' };
      const r = await vop.check({ seller: payable.seller, payee: payable.payee, legal_name: nm });
      return { verdict: r.verdict, payable: !!r.payable, evidence_hash: r.evidence_hash, name_checked: nm, name_source: src };
    })().catch((e) => ({ verdict: null, payable: false, error: String(e?.code ?? e?.message ?? e).slice(0, 120) })),
  ]);
  const payerIsAgent = declared != null || p?.token_id != null;
  const pr = payerIsAgent ? agentRead(p, 'payer agent') : null;
  // Wallet payer with no agent on the registry: say exactly which check was made about the paying account.
  const payerBlock = p?.finalized_block ?? null;
  const payerWalletRead = !payerIsAgent ? { registry: REGISTRY, finalized_block: payerBlock, agent_found: false,
    label: `The paying account ${payer} holds no agent on the CIS-8004 registry ${REGISTRY} at finalized block ${String(payerBlock ?? '?').slice(0, 12)}…: it pays as a Concordium wallet account, and the co-signer checks the seller agent and the payee verdict` } : null;
  if (pr && !pr.agent_wallet && pr.token_id != null) { pr.agent_wallet = await walletOf(pr.token_id).catch(() => null); if (pr.agent_wallet) pr.agent_wallet_source = 'registry MCP get_agent_wallet'; }
  const sr = agentRead(s, 'seller agent');
  if (payerIsAgent) {
    push('payer_registered', st(p, 1) === 'ok', `Payer agent ${p?.token_id ?? declared} exists on the CIS-8004 registry ${REGISTRY} at finalized block ${String(pr?.block_hash ?? '?').slice(0, 12)}…`);
    push('payer_active', pr?.status === 'Active', 'Payer agent status is Active (not revoked)', `status=${pr?.status ?? 'unread'}`);
    push('payer_badge', pr?.badge_valid === true, 'Payer agent Concordium badge is valid', `badge_valid=${pr?.badge_valid}`);
    push('payer_card', st(p, 3) === 'ok', 'Payer agent card hash equals the on-chain metadata hash', `card ${String(pr?.card_sha256 ?? '-').slice(0, 12)}… / on-chain ${String(pr?.on_chain_metadata_hash ?? '-').slice(0, 12)}…`);
    push('payer_wallet', !!pr?.agent_wallet && pr.agent_wallet === payer, "The paying account is the payer agent's agentWallet", `agentWallet=${pr?.agent_wallet ?? 'none'}, payer=${payer}`);
  }
  if (!payerIsAgent) push('payer_wallet_account', true, 'Payer is a Concordium wallet account with no agent on the registry: the seller agent and the payee verdict are checked before signing', payerBlock ? `finalized block ${String(payerBlock).slice(0, 12)}…` : null);
  push('seller_active', sr?.status === 'Active' && st(s, 1) === 'ok', `Seller agent ${sellerToken ?? '-'} on the payable is registered and Active`, `status=${sr?.status ?? 'unread'}`);
  push('seller_badge', sr?.badge_valid === true, 'Seller agent Concordium badge is valid', `badge_valid=${sr?.badge_valid}`);
  push('payee_match', pv?.verdict === 'MATCH' && pv?.payable === true, 'Payee verdict for the payable is Match and payable', `verdict=${pv?.verdict ?? pv?.error ?? '-'}`);
  const failed = ORDER.map((id) => checks.find((c) => c.id === id)).filter((c) => c && !c.ok);
  // A finalized read that did not complete (node busy) or a registry MCP answer that never arrived is "unavailable", not a verdict.
  const busy = (r) => !!r && (r.error || r.upstream_error || (r.token_id != null && st(r, 1) === 'not_run'));
  const walletUnread = !!pr && !pr.agent_wallet;
  const upstream = [busy(p) && 'payer read', walletUnread && 'payer agentWallet read', busy(s) && 'seller read', pv?.error && pv.error !== 'no name to check' && pv.error !== 'no payable' && 'payee check', !payable && 'payable read'].filter(Boolean);
  // A registry answer that never arrived is a refusal too (retryable), never an approval.
  const hardFail = failed.some((c) => (c.id === 'payer_active' && pr?.status && pr.status !== 'Active') || (c.id === 'payee_match' && pv?.verdict && pv.verdict !== 'MATCH') || (c.id === 'payer_wallet' && pr?.agent_wallet && pr.agent_wallet !== payer) || (c.id === 'payer_badge' && pr?.badge_valid === false) || (c.id === 'seller_badge' && sr?.badge_valid === false));
  const code = failed.length ? (upstream.length && !hardFail ? 'registry_unavailable' : CODE[failed[0].id]) : null;
  const reads = {
    format: 'PVOCR1', read_at: now().toISOString(), registry: REGISTRY, payer, payer_kind: payerIsAgent ? 'agent' : 'wallet',
    payer_agent: pr, ...(payerWalletRead ? { payer_wallet_account: payerWalletRead } : {}), seller_agent: sr,
    payable: payable ? { book, seller: payable.seller, payable_id: String(payable.payable_id ?? ''), payee: payable.payee, amount_micro_ccd: payable.amount != null ? String(payable.amount) : null, agent_token: sellerToken } : null,
    payee_verdict: { verdict: pv?.verdict ?? null, payable: pv?.payable ?? false, evidence_hash: pv?.evidence_hash ?? null, name_checked: pv?.name_checked ?? null, name_source: pv?.name_source ?? null },
    checks,
  };
  // reads_sha256 = sha256(canonicalJson(reads without reads_sha256))
  reads.reads_sha256 = sha(canonicalJson(reads));
  return { ok: failed.length === 0, code, failed: failed.map((c) => c.id), reads, checks };
}
