// History root anchored on Concordium MAINNET: `payonce-pq-verify history --network mainnet`.
// The anchor is a CIS-8004 setMetadata on PayOnce's mainnet agent #5729 in the official registry <10082,0>,
// key `payonce.pq_history_root`, value "PVOHR1 root=<n> size=<tree size> merkle=<root hex> stmt=<statement sha256>".
// Sources: the mainnet transaction from the public Concordium mainnet wallet-proxy, the current registry value from the
// Concordium Agent Registry MCP, the signed root from the PayOnce API (its ML-DSA-65 + SLH-DSA signatures are verified
// locally by checkHistory). All hashing runs locally.
import { createHash } from 'node:crypto';
import { checkHistory } from './history.mjs';
import { fetchKeys, verifyReceipt, entryHash } from './index.mjs';
import { leafHash, verifyInclusion } from './history-merkle.mjs';

export const MAINNET = Object.freeze({ registry: { index: 10082, subindex: 0 }, token_id: 5729, key: 'payonce.pq_history_root', wallet_proxy: 'https://wallet-proxy.mainnet.concordium.software', registry_mcp: 'https://agent-registry-mcp.concordium.com/mcp' });
const sha256hex = (s) => createHash('sha256').update(s).digest('hex');
export const anchorValue = (a) => `PVOHR1 root=${a.root} size=${a.tree_size} merkle=${a.merkle_root} stmt=${a.statement_sha256}`;
export function parseAnchorValue(text) {
  const m = /^PVOHR1 root=(\d+) size=(\d+) merkle=([0-9a-f]{64}) stmt=([0-9a-f]{64})$/.exec(String(text ?? '').trim());
  return m ? { root: Number(m[1]), tree_size: Number(m[2]), merkle_root: m[3], statement_sha256: m[4] } : null;
}

async function getJson(fetchImpl, url, init) {
  const r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error(`${url.split('?')[0]} HTTP ${r.status}`);
  return r.json();
}
async function registryValue(fetchImpl) {
  const r = await fetchImpl(MAINNET.registry_mcp, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_metadata', arguments: { network: 'mainnet', token_id: MAINNET.token_id, key: MAINNET.key } } }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!r.ok) throw new Error(`registry MCP HTTP ${r.status}`);
  let t = (await r.text()).trim();
  if (!t.startsWith('{')) t = t.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? '';
  const res = JSON.parse(t)?.result;
  return res?.structuredContent ?? JSON.parse(res?.content?.[0]?.text ?? 'null');
}

export async function checkMainnetAnchor({ api, tx = null, fetchImpl = fetch, history = checkHistory } = {}) {
  const rows = [];
  const row = (ok, label, rests_on, detail = '') => rows.push({ ok: !!ok, label, rests_on, detail: String(detail ?? ''), survives_q_day: false });
  const listed = await getJson(fetchImpl, `${api}/api/history?network=mainnet`);
  const anchor = tx ? listed.anchors?.find((a) => a.tx === tx) : listed.anchors?.[0];
  row(!!anchor && listed.network === 'mainnet', 'PayOnce lists the mainnet anchor', ['payonce-api'], anchor ? `root ${anchor.root}, tx ${anchor.tx}` : 'no anchor listed');
  if (!anchor) return { ok: false, passed: 0, total: rows.length, rows };
  const value = anchorValue(anchor);
  const valueHex = Buffer.from(value, 'utf8').toString('hex');

  // 1. The mainnet transaction itself (public Concordium mainnet wallet-proxy).
  let st = null;
  try { st = await getJson(fetchImpl, `${MAINNET.wallet_proxy}/v0/submissionStatus/${anchor.tx}`); } catch (e) { st = { error: e.message }; }
  row(st?.status === 'finalized' && st?.outcome === 'success', 'Mainnet transaction is finalized and succeeded', ['concordium-mainnet'], st?.error ?? `${st?.status}/${st?.outcome}, block ${st?.blockHashes?.[0] ?? '-'}`);
  const upd = (st?.trace ?? []).find((e) => e.type === 'updated');
  row(upd?.address?.index === MAINNET.registry.index && upd?.address?.subindex === MAINNET.registry.subindex && upd?.receiveName === 'CIS-8004.setMetadata', 'It calls CIS-8004.setMetadata on the official mainnet registry <10082,0>', ['concordium-mainnet'], upd ? `<${upd.address.index},${upd.address.subindex}> ${upd.receiveName}` : 'no contract update in the transaction');
  const tokenKey = '08' + Buffer.alloc(8).fill(0).map((_, i) => Number((BigInt(MAINNET.token_id) >> BigInt(8 * i)) & 0xffn)).toString('hex');
  const keyHex = Buffer.from(MAINNET.key, 'utf8').toString('hex');
  const msg = String(upd?.message ?? '');
  row(msg.startsWith(tokenKey) && msg.includes(keyHex) && msg.endsWith(valueHex), `It writes agent #${MAINNET.token_id}, key ${MAINNET.key}, value = this root`, ['concordium-mainnet'], value);

  // 2. The registry value right now (Concordium Agent Registry MCP).
  let live = null;
  try { live = await registryValue(fetchImpl); } catch (e) { live = { error: e.message }; }
  const parsed = parseAnchorValue(live?.value_text);
  const newest = listed.anchors?.[0];
  row(!!parsed && !!newest && parsed.root === newest.root && parsed.merkle_root === newest.merkle_root, 'Registry value on mainnet now equals the newest anchored root', ['concordium-registry'], live?.error ?? live?.value_text ?? 'not set');

  // 3. The anchored root is a signed PayOnce history root (signatures verified locally).
  const roots = await getJson(fetchImpl, `${api}/api/history/roots`);
  const r = (roots.roots ?? []).find((x) => Number(x.n) === Number(anchor.root));
  row(!!r && r.merkle_root === anchor.merkle_root && Number(r.tree_size) === Number(anchor.tree_size), `Anchored merkle root and size equal signed root ${anchor.root}`, ['sha256'], r ? r.merkle_root : 'root not found');
  row(!!r && sha256hex(r.statement) === anchor.statement_sha256 && r.statement_sha256 === anchor.statement_sha256, 'sha256 of the signed PVOHR1 statement equals the anchored stmt', ['sha256'], anchor.statement_sha256);
  let h = null;
  try { h = await history({ api, root: String(anchor.root), fetchImpl }); } catch (e) { h = { ok: false, error: e.message }; }
  row(!!h?.ok, `History root ${anchor.root}: ML-DSA-65 + SLH-DSA signatures and root chain verify locally`, ['sha256', 'ml-dsa', 'slh-dsa'], h?.error ?? `${h?.passed}/${h?.total} history checks`);

  // 4. A mainnet payment recorded in this root: its PVOPQ2 record verifies against the mainnet chain and sits inside the root.
  for (const inc of anchor.includes ?? []) {
    const label = `Mainnet payment ${String(inc.tx).slice(0, 8)}…`;
    try {
      const keys = await fetchKeys({ api, fetchImpl });
      const receipt = await getJson(fetchImpl, `${api}/api/pq/receipt/${inc.tx}`);
      const led = (await getJson(fetchImpl, `${api}/api/vop/ledger?from=${receipt.ledger.seq}&limit=1`)).entries?.[0] ?? null;
      const mainnetChain = (h) => getJson(fetchImpl, `${MAINNET.wallet_proxy}/v0/submissionStatus/${h}`);
      const v = await verifyReceipt(receipt, keys, { chain: mainnetChain, ledgerEntry: led, books: ['<10115,0>'] });
      row(receipt.record?.network === 'mainnet' && receipt.record?.payment?.tx === inc.tx && receipt.record?.payment?.book === '<10115,0>' && v.ok, `${label}: PVOPQ2 record is labelled mainnet; ML-DSA-65 + SLH-DSA signatures and the mainnet chain re-check pass`, ['ml-dsa', 'slh-dsa', 'sha256', 'concordium-mainnet'], `${v.passed}/${v.total} checks, ledger seq ${receipt.ledger.seq}`);
      const incl = await getJson(fetchImpl, `${api}/api/history/inclusion/${inc.tx}?root=${anchor.root}`);
      const lr = incl.ledger_row;
      const eh = lr ? entryHash(lr.seq, lr.prev, lr.entry) : null;
      const ok = !!eh && eh === lr.hash && lr.entry?.record_sha256 === receipt.record_sha256 && verifyInclusion({ leaf: leafHash(eh).toString('hex'), index: incl.seq - 1, size: anchor.tree_size, path: incl.proof?.path, root: anchor.merkle_root });
      row(ok, `${label}: its record (ledger seq ${incl.seq}) is inside anchored root ${anchor.root} (RFC 6962 inclusion, ${incl.proof?.path?.length ?? 0} hashes)`, ['sha256'], `tree of ${anchor.tree_size}`);
    } catch (e) { row(false, `${label}: record and inclusion in root ${anchor.root}`, ['sha256'], String(e?.message ?? e).slice(0, 140)); }
  }

  const passed = rows.filter((x) => x.ok).length;
  return { ok: passed === rows.length, passed, total: rows.length, rows, network: 'mainnet', root: anchor.root, tx: anchor.tx, ccdscan: `https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=${anchor.tx}` };
}
