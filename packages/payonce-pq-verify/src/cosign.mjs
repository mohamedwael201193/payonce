// PVOCS1 co-signer approvals: verify one approval offline against the pinned co-signer key, its recorded
// CIS-8004 registry reads, its PQ ledger entry and the entry's inclusion in a signed, anchored history root.
//   payonce-pq-verify cosign <payable_id | seller:payable_id | pay_ccd tx>
import { createHash, createPublicKey, verify as edVerify } from 'node:crypto';
import { canonicalJson, entryHash, checkHistory } from './history.mjs';

export const COSIGN_PIN = Object.freeze({ public_key_hex: 'ac34942be5cd1108a4ad362bae3555f6f95a628cfecd719759beb02d5e9a336b', key_id: '954e214112bd0eab', registry: '<12802,0>' });
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const sha = (s) => createHash('sha256').update(s).digest('hex');

export async function checkCosign({ api, ref = null, pin = COSIGN_PIN, fetchImpl = fetch, tamper = false, history = true } = {}) {
  const rows = [];
  const row = (ok, label, rests_on, detail = '') => rows.push({ ok: !!ok, label, rests_on, detail });
  const path = ref ? `/api/cosign/for/${encodeURIComponent(ref)}` : '/api/cosign/latest';
  const res = await fetchImpl(`${api}${path}`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  let body = await res.json();
  // /api/cosign/latest returns the approval only: its ledger row comes with the by-payable lookup.
  if (!body.ledger_row && body.approval?.intent?.seller && body.approval?.intent?.payable_id) {
    const r2 = await fetchImpl(`${api}/api/cosign/for/${body.approval.intent.seller}:${body.approval.intent.payable_id}`, { signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (r2?.ok) { const b2 = await r2.json(); if (b2?.approval?.id === body.approval.id) body = b2; }
  }
  const doc = structuredClone(body.approval);
  if (tamper && doc?.intent) doc.intent.payer = doc.intent.seller;
  const intent = doc.intent ?? {};
  const message = `PVOCS1\n${canonicalJson(intent)}`;
  row(doc.message === message, 'The signed message is exactly PVOCS1 + canonicalJson(intent)', ['sha256'], tamper ? 'payer replaced' : `${message.length} bytes`);
  row(doc.id === sha(message).slice(0, 32), 'The approval id is the SHA-256 prefix of the message', ['sha256'], doc.id);
  row(doc.public_key_hex === pin.public_key_hex, 'Signed by the pinned co-signer key (separate from the payer and fee sponsor keys)', ['pin'], `key ${pin.key_id}`);
  let sigOk = false;
  try { sigOk = edVerify(null, Buffer.from(message), createPublicKey({ key: Buffer.concat([SPKI_PREFIX, Buffer.from(pin.public_key_hex, 'hex')]), format: 'der', type: 'spki' }), Buffer.from(doc.signature_b64, 'base64')); } catch { sigOk = false; }
  row(sigOk, 'The Ed25519 co-signature verifies against the pinned key', ['ed25519'], `approval ${doc.id}`);
  const r = intent.registry_reads;
  row(!!r && r.registry === pin.registry, `The signed approval carries the co-signer's registry reads (CIS-8004 ${pin.registry})`, ['ed25519'], r ? `read at ${r.read_at}` : 'no registry reads in this approval');
  if (r) {
    const { reads_sha256, ...rest } = r;
    row(reads_sha256 === sha(canonicalJson(rest)), 'The recorded reads recompute to their reads_sha256', ['sha256'], String(reads_sha256).slice(0, 16));
    if (r.payer_kind === 'agent') {
      const a = r.payer_agent ?? {};
      row(/^[0-9a-f]{64}$/.test(String(a.block_hash)) && a.status === 'Active', `Payer agent ${a.token_id}: Active at finalized block ${String(a.block_hash).slice(0, 12)}…`, ['ed25519'], `owner ${a.owner}`);
      row(a.badge_valid === true && a.card_sha256 && a.card_sha256 === a.on_chain_metadata_hash, 'Payer agent: badge valid, card hash equals the on-chain metadata hash', ['ed25519'], String(a.card_sha256).slice(0, 16));
      row(a.agent_wallet === intent.payer, "The paying account is the payer agent's agentWallet", ['ed25519'], String(a.agent_wallet));
    } else {
      const w = r.payer_wallet_account;
      row(!w || (w.agent_found === false && /^[0-9a-f]{64}$/.test(String(w.finalized_block))), 'Payer is a Concordium wallet account: the registry was read at a finalized block and holds no agent for it; the seller agent and the payee verdict are the checks before signing', ['ed25519'], w ? `finalized block ${String(w.finalized_block).slice(0, 12)}…` : intent.payer);
    }
    const s = r.seller_agent ?? {};
    row(s.status === 'Active' && s.badge_valid === true, `Seller agent ${s.token_id}: Active, badge valid`, ['ed25519'], String(s.block_hash).slice(0, 12));
    row(r.payee_verdict?.verdict === 'MATCH' && r.payee_verdict?.payable === true, 'Payee verdict recorded before signing: Match', ['ed25519'], String(r.payee_verdict?.evidence_hash ?? '').slice(0, 16));
    row(Array.isArray(r.checks) && r.checks.length > 0 && r.checks.every((c) => c.ok), `Every recorded registry check passed (${(r.checks ?? []).filter((c) => c.ok).length}/${(r.checks ?? []).length})`, ['ed25519']);
    row(String(r.payable?.payable_id) === String(intent.payable_id) && r.payable?.seller === intent.seller, 'The reads are for this payable', ['ed25519'], `${intent.seller?.slice(0, 8)}…:${intent.payable_id}`);
  }
  const lr = body.ledger_row;
  const seq = doc.ledger?.seq ?? lr?.seq ?? null;
  row(!!lr && lr.entry?.kind === 'cosign_approval' && lr.entry.approval_sha256 === sha(message), 'The approval hash is a PQ ledger entry (cosign_approval)', ['sha256'], seq ? `seq ${seq}` : 'no ledger entry');
  row(!!lr && entryHash(lr.seq, lr.prev, lr.entry) === lr.hash, 'The ledger row recomputes to its entry hash', ['sha256'], lr ? String(lr.hash).slice(0, 16) : '-');
  let hist = null;
  if (history && seq) {
    // The first signed root whose tree covers the approval's ledger seq.
    let rootN = null;
    try { const l = await (await fetchImpl(`${api}/api/history/roots`, { signal: AbortSignal.timeout(30_000) })).json(); const cover = (l.roots ?? []).filter((x) => Number(x.tree_size) >= Number(seq)).sort((a, b) => a.n - b.n)[0]; rootN = cover ? String(cover.n) : null; } catch { rootN = null; }
    if (!rootN) row(!!lr && entryHash(lr.seq, lr.prev, lr.entry) === lr.hash, `Ledger seq ${seq} is newer than the latest signed root: the next root covers it (cut within a minute); re-run to see its inclusion`, ['sha256'], 'pending root');
    else hist = await checkHistory({ api, root: rootN, record: String(seq), fetchImpl }).catch((e) => ({ ok: false, rows: [{ ok: false, label: `History inclusion: ${String(e?.message ?? e).slice(0, 120)}`, rests_on: ['sha256'], detail: '' }] }));
    for (const h of hist?.rows ?? []) rows.push({ ...h, label: `history: ${h.label}` });
  }
  const passed = rows.filter((x) => x.ok).length;
  return { ok: passed === rows.length, passed, total: rows.length, rows, approval_id: doc.id, payable: `${intent.seller}:${intent.payable_id}`, ledger_seq: seq, root: hist?.root ?? null, anchor_tx: hist?.anchor_tx ?? null, resolved: body.resolved ?? null };
}
