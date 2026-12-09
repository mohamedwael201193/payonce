// Network mode (testnet | mainnet). Testnet is the default and every existing route keeps its exact testnet answer.
// A request with ?network=mainnet gets mainnet data only: mainnet routes answer it, and a testnet route answers
// with a pointer to the mainnet routes instead of testnet data, so a mainnet view never carries a testnet tx or link.
//
//   GET /api/network[?network=]           both network descriptors (explorers, genesis, registry, agent, routes)
//   GET /api/history?network=mainnet      the PayOnce history roots anchored on Concordium mainnet, read back live
//   GET /api/history/roots?network=mainnet  same
//   GET /api/config?network=mainnet       mainnet descriptor
//
// Mainnet history anchor: CIS-8004 setMetadata on PayOnce's own mainnet agent #5729 in the official registry <10082,0>,
// key `payonce.pq_history_root`, value "PVOHR1 root=<n> size=<tree size> merkle=<root hex> stmt=<statement sha256>".
// Fee co-signed by the Concordium registry sponsor (sender cost 0). No CCD moves; nothing on mainnet holds funds.

export const NETWORK_IDS = Object.freeze(['testnet', 'mainnet']);

/** 'mainnet' only for an explicit mainnet value; everything else (absent, 'testnet', junk) stays testnet. */
export function networkOf(v) {
  return String(v ?? '').trim().toLowerCase() === 'mainnet' ? 'mainnet' : 'testnet';
}

const scanTx = { testnet: 'https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=', mainnet: 'https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=' };
const explorerTx = { testnet: 'https://ccdexplorer.io/testnet/transaction/', mainnet: 'https://ccdexplorer.io/mainnet/transaction/' };
const explorerInstance = { testnet: 'https://ccdexplorer.io/testnet/instance/', mainnet: 'https://ccdexplorer.io/mainnet/instance/' };
export const txLinks = (network, hash) => ({ ccdscan: `${scanTx[network]}${hash}`, explorer: `${explorerTx[network]}${hash}` });

export const NETWORKS = Object.freeze({
  testnet: Object.freeze({
    id: 'testnet', label: 'Concordium testnet', default: true,
    genesis_hash: '4221332d34e1694168c2a0c0b3fd0f273809612cb13d000d5c2e00e85f50f796',
    cis8004: '<12802,0>', cis8: '<12801,0>',
    business_idps: [2, 4],
    books: ['<13173,0>', '<13172,0>'],
    explorer: { tx: explorerTx.testnet, instance: explorerInstance.testnet, ccdscan_tx: scanTx.testnet },
    payments: 'v3 payee book: pay_ccd forwards the amount to the payee in the same transaction (zero contract balance)',
  }),
  mainnet: Object.freeze({
    id: 'mainnet', label: 'Concordium mainnet', default: false,
    genesis_hash: '9dd9ca4d19e9393877d2c44b70f89acbfc0883c2243e5eeaecc0d1cd0503f478',
    cis8004: '<10082,0>', cis8: '<10081,0>',
    business_idps: [3],
    books: ['<10115,0>'],
    agent: { token_id: 5729, badge: 'Mf22qL3p1w4rvzDsegvv7', owner: '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo' },
    explorer: { tx: explorerTx.mainnet, instance: explorerInstance.mainnet, ccdscan_tx: scanTx.mainnet },
    payments: 'v3 payee book <10115,0> (same module 8641046e…): pay_ccd forwards the amount to the bound payee in the same transaction (zero contract balance), with the seller agent read from <10082,0> in the same call',
  }),
});

export const MAINNET_ROUTES = Object.freeze([
  'GET /api/network?network=mainnet',
  'GET /api/mainnet',
  'GET /api/mainnet/book',
  'GET /api/mainnet/pay/check?payer=<account>',
  'GET /api/mainnet/tx/<hash>',
  'POST /api/mainnet/vop/proof {payee, presentation}',
  'GET /api/mainnet/pay/tx?payer=<account>&name=<invoice payee name>&payable_id=2',
  'GET /api/controls?network=mainnet',
  'GET /api/vop/check?network=mainnet&payee=<account>&name=<invoice payee name>',
  'GET /api/check-payee?network=mainnet&payee=<account>&name=<invoice payee name>',
  'GET /api/history?network=mainnet',
  'GET /api/history/roots?network=mainnet',
  'GET /api/config?network=mainnet',
  'GET /api/census',
  'GET /api/cosign/key',
]);

export const MAINNET_HISTORY_KEY = 'payonce.pq_history_root';
/** Every PayOnce history root anchored on Concordium mainnet, newest first. */
export const MAINNET_HISTORY_ANCHORS = Object.freeze([
  Object.freeze({
    root: 34, tree_size: 30694,
    merkle_root: 'be3000e064cfaf28e6d1e49e81bce4920944a07a45e368134458e938a7667016',
    statement_sha256: 'aa9e49dd75be0e2c8ebd9ccfe6eabedbccd13be58713133316f3292626e803f3',
    tx: '0dba82f0c37e57d7bcb05bfff72285dcb5a92a842b626e81b3544651feb1170d',
    block_hash: '979367a4c7a5700ef6bdb2eb086141a93bbacecb5aee075f470dee20d0f79a25',
    block_height: null,
    at: '2026-12-09T21:53:16Z',
    entrypoint: 'CIS-8004.setMetadata', contract: '<10082,0>', token_id: 5729, key: MAINNET_HISTORY_KEY,
    sender: '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo',
    fee: 'co-signed by the Concordium registry sponsor 3z9dkoTnLi2HEZvjnmKrMec2Gk2NKcEhdi4PugDWzP4GQtZiFa (sender cost 0 CCD)',
    includes: Object.freeze([Object.freeze({ kind: 'mainnet_payment', tx: 'd605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3', ledger_seq: 30694, record: '/api/pq/receipt/d605502262247b9e7e6e21f66ec935086568a3e7ade560e7bb89f411324d36e3' })]),
  }),
  Object.freeze({
    root: 31, tree_size: 30565,
    merkle_root: 'a64865d2843af44aa659a3bd3e8b59ac02e37a2a6428fa286585f08602499773',
    statement_sha256: 'f0b712620666e1afc8e74da591ec9aff94524fdb4e3053c0780323f177b2c405',
    tx: 'fefb401461ca9a781c6dd49faabe0cead68742a444ffa4a516c7fbfcdf36316d',
    block_hash: '17dea84fa16545fb65e7acdebed740bac01bc3f0d2e1cd034531020f119490df',
    block_height: null,
    at: '2026-12-09T21:11:19Z',
    entrypoint: 'CIS-8004.setMetadata', contract: '<10082,0>', token_id: 5729, key: MAINNET_HISTORY_KEY,
    sender: '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo',
    fee: 'co-signed by the Concordium registry sponsor 3z9dkoTnLi2HEZvjnmKrMec2Gk2NKcEhdi4PugDWzP4GQtZiFa (sender cost 0 CCD)',
  }),
  Object.freeze({
    root: 20, tree_size: 29503,
    merkle_root: 'b6fa83df659f42918e349cb31720620cca05449b1cddf15b4b122377864d0ea5',
    statement_sha256: '7939054189f36f81c8be2c1d40c10d27e531e4d53b415290c1f74b03a4aeb315',
    tx: '0da803c3ad5fc3e891fcd991e1849e9e438da62a8986a4bca5e46abfd901bf6f',
    block_hash: 'b210a9f7bdb009ffa452f2c7d3f9121aeec2d71bd34c2845e7655fc139c949a8',
    block_height: null,
    at: '2026-12-09T18:49:50Z',
    entrypoint: 'CIS-8004.setMetadata', contract: '<10082,0>', token_id: 5729, key: MAINNET_HISTORY_KEY,
    sender: '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo',
    fee: 'co-signed by the Concordium registry sponsor 3z9dkoTnLi2HEZvjnmKrMec2Gk2NKcEhdi4PugDWzP4GQtZiFa (sender cost 0 CCD)',
  }),
  Object.freeze({
    root: 14, tree_size: 29259,
    merkle_root: '392c8d874d1edb5354f2280646e3533e531b08c3f07a3adfed3a088d02f7b487',
    statement_sha256: '24cf07b14ac59184ba5670026d529e558048102050889c6a33fbe4ba0c92ba88',
    tx: '24a6965da61f232b6a25354fc3481a9e190d5d1b6ef5372e1f07260ab28b34a1',
    block_hash: '42ccf627d79b1f126fa162ab7ba505909991978d5ae1790363e062b69dd835ea',
    block_height: 55365356,
    at: '2026-12-09T16:30:13Z',
    entrypoint: 'CIS-8004.setMetadata', contract: '<10082,0>', token_id: 5729, key: MAINNET_HISTORY_KEY,
    sender: '3zs9ScKaXWjiv3iQKTMxTPiyCRJeV4EBZd6bNs1zH8rX4ub9jo',
    fee: 'co-signed by the Concordium registry sponsor 3z9dkoTnLi2HEZvjnmKrMec2Gk2NKcEhdi4PugDWzP4GQtZiFa (sender cost 0 CCD)',
  }),
]);
export const anchorValue = (a) => `PVOHR1 root=${a.root} size=${a.tree_size} merkle=${a.merkle_root} stmt=${a.statement_sha256}`;

export function parseAnchorValue(text) {
  const m = /^PVOHR1 root=(\d+) size=(\d+) merkle=([0-9a-f]{64}) stmt=([0-9a-f]{64})$/.exec(String(text ?? '').trim());
  return m ? { root: Number(m[1]), tree_size: Number(m[2]), merkle_root: m[3], statement_sha256: m[4] } : null;
}

const REGISTRY_MCP = process.env.AGENT_REGISTRY_MCP_URL ?? 'https://agent-registry-mcp.concordium.com/mcp';
async function mcpGetMetadata(fetchImpl) {
  const r = await fetchImpl(REGISTRY_MCP, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_metadata', arguments: { network: 'mainnet', token_id: NETWORKS.mainnet.agent.token_id, key: MAINNET_HISTORY_KEY } } }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`registry MCP HTTP ${r.status}`);
  let t = (await r.text()).trim();
  if (!t.startsWith('{')) t = t.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? '';
  const res = JSON.parse(t)?.result;
  return res?.structuredContent ?? JSON.parse(res?.content?.[0]?.text ?? 'null');
}

let histCache = null;
export async function mainnetHistory({ fetchImpl = fetch, now = () => Date.now() } = {}) {
  if (histCache && now() - histCache.t < 60_000) return histCache.body;
  const anchors = MAINNET_HISTORY_ANCHORS.map((a) => ({ ...a, value: anchorValue(a), links: txLinks('mainnet', a.tx) }));
  let live = null;
  try {
    const md = await mcpGetMetadata(fetchImpl);
    const parsed = parseAnchorValue(md?.value_text);
    const latest = anchors[0];
    live = {
      source: 'Concordium Agent Registry MCP get_metadata (network=mainnet, token 5729, key payonce.pq_history_root)',
      value_text: md?.value_text ?? null,
      parsed,
      matches_latest_anchor: !!parsed && parsed.root === latest.root && parsed.merkle_root === latest.merkle_root && parsed.statement_sha256 === latest.statement_sha256,
    };
  } catch (e) {
    live = { source: 'Concordium Agent Registry MCP', error: String(e?.message ?? e).slice(0, 160), retry: true };
  }
  const body = {
    format: 'PVOHR1-MAINNET', network: 'mainnet', generated_at: new Date(now()).toISOString(),
    registry: NETWORKS.mainnet.cis8004, agent: NETWORKS.mainnet.agent, key: MAINNET_HISTORY_KEY,
    count: anchors.length, head: { root: anchors[0].root, merkle_root: anchors[0].merkle_root, tx: anchors[0].tx },
    anchors, live,
    verify: {
      cli: 'npx payonce-pq-verify history --network mainnet',
      mcp: 'agent-registry-mcp.concordium.com get_metadata {"network":"mainnet","token_id":5729,"key":"payonce.pq_history_root"}',
      statement: 'value = "PVOHR1 root=<n> size=<tree size> merkle=<RFC 6962 root> stmt=<sha256 of the PVOHR1 statement>"; compare with the signed root of the same number',
    },
  };
  if (!live.error) histCache = { t: now(), body };
  return body;
}

export function networkDescriptor(selected = 'testnet') {
  return { selected: networkOf(selected), default: 'testnet', networks: NETWORKS, mainnet_routes: MAINNET_ROUTES, mainnet_history_anchors: MAINNET_HISTORY_ANCHORS.length };
}

/** Testnet routes asked for mainnet: point at the mainnet routes, never serve testnet data under a mainnet label. */
export function mainnetNotServed(pathname) {
  return {
    error: 'network', code: 'testnet_route', network: 'mainnet', path: pathname,
    message: `${pathname} answers for Concordium testnet. Drop network=mainnet for the testnet answer, or use a mainnet route.`,
    mainnet_routes: MAINNET_ROUTES,
  };
}

/** Paths that answer ?network=mainnet themselves (they read the parameter). */
const MAINNET_SELF = [/^\/api\/vop\/check$/, /^\/api\/check-payee$/, /^\/api\/mainnet(\/.*)?$/, /^\/api\/census(\/.*)?$/, /^\/api\/cosign\/key$/, /^\/api\/network$/, /^\/api\/vop\/config$/, /^\/api\/controls$/, /^\/api\/registry\/lookalikes$/, /^\/api\/cis8\/key$/];

/** Returns a handler result for a mainnet request, or null to let the normal (testnet) routing run. */
export async function routeMainnet(req, url, { sendJson, fetchImpl = fetch } = {}, res) {
  if (networkOf(url.searchParams.get('network')) !== 'mainnet') return false;
  const p = url.pathname;
  if (!p.startsWith('/api/')) return false;
  if (MAINNET_SELF.some((re) => re.test(p))) return false;
  if (req.method === 'GET' && (p === '/api/history' || p === '/api/history/roots')) { sendJson(res, 200, await mainnetHistory({ fetchImpl })); return true; }
  if (req.method === 'GET' && p === '/api/config') { sendJson(res, 200, { network: 'mainnet', ...NETWORKS.mainnet, routes: MAINNET_ROUTES, history_anchors: MAINNET_HISTORY_ANCHORS }); return true; }
  sendJson(res, 400, mainnetNotServed(p));
  return true;
}

export function networkRoutes({ sendJson }) {
  return [
    ['GET', /^\/api\/network$/, async (req, res) => { const u = new URL(req.url, 'http://x'); return sendJson(res, 200, networkDescriptor(u.searchParams.get('network'))); }],
  ];
}
