// HTTPS-only chain reader for Concordium testnet, used when neither the native gRPC node (port 20000) nor the gRPC-web
// relay answers. It reads finalized transactions from Concordium's public wallet-proxy (the same submissionStatus view
// the `receipt` command uses) and block heights from the public CCDScan indexer, and presents them in the node
// getBlockItemStatus shape, so demo and reconcile derive the same PCR1 receipts. Contract dry runs (InvokeInstance)
// are not offered over these HTTPS endpoints, so `attacks` keeps using a gRPC transport.
const WP = 'https://wallet-proxy.testnet.concordium.com';
const SCAN = 'https://api-ccdscan.testnet.concordium.com/api/graphql';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (t) => String(t?.hex ?? t ?? '').toLowerCase();

async function getJson(url, init, tries = 4) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), ...init });
      if (r.ok) return await r.json();
      last = new Error(`HTTP ${r.status}`);
      if (![429, 500, 502, 503, 504].includes(r.status)) break;
    } catch (e) { last = e; }
    await sleep(700 * 2 ** i);
  }
  throw last ?? new Error('request failed');
}

const addr = (a) => (a && typeof a === 'object' && a.index != null ? { type: 'AddressContract', index: a.index, subindex: a.subindex ?? 0 } : a);

/** wallet-proxy submissionStatus -> node getBlockItemStatus shape. */
export function walletProxyToNodeStatus(ws) {
  if (!ws || typeof ws !== 'object') return { status: 'absent' };
  const status = ws.status === 'finalized' ? 'finalized' : ws.status ?? 'received';
  const blockHash = Array.isArray(ws.blockHashes) ? ws.blockHashes[0] : undefined;
  const summary = { type: 'accountTransaction', sender: ws.sender };
  if (ws.sponsor?.sponsor) summary.sponsor = { sponsor: ws.sponsor.sponsor };
  if (ws.outcome === 'reject') {
    const m = /reason\s+(-?\d+)/i.exec(String(ws.rejectReason ?? ''));
    summary.rejectReason = m ? { tag: 'RejectedReceive', rejectReason: Number(m[1]) } : { tag: 'Rejected', message: ws.rejectReason ?? null };
  } else if (Array.isArray(ws.trace)) {
    summary.transactionType = 'update';
    summary.events = ws.trace.flatMap((e) => {
      if (e.type === 'updated') return [{ tag: 'Updated', address: addr(e.address), instigator: e.instigator?.type === 'AddressContract' ? { type: 'AddressContract', address: addr(e.instigator.address) } : { type: e.instigator?.type, address: e.instigator?.address }, receiveName: e.receiveName, amount: e.amount }];
      if (e.type === 'transferred') return [{ tag: 'Transferred', from: addr(e.from), to: e.to, amount: e.amount }];
      return [];
    });
  } else if (typeof ws.to === 'string' && ws.amount != null) {
    summary.transactionType = 'transfer';
    summary.transfer = { to: ws.to, amount: ws.amount };
  }
  if (typeof ws.registeredData === 'string') summary.dataRegistered = { data: ws.registeredData.toLowerCase() };
  return { status, outcome: { blockHash, outcome: ws.outcome, summary } };
}

export function httpsChainClient({ walletProxy = WP, ccdscan = SCAN } = {}) {
  return {
    https_only: true,
    async getBlockItemStatus(tx) {
      return walletProxyToNodeStatus(await getJson(`${walletProxy}/v0/submissionStatus/${hex(tx)}`));
    },
    async getBlockInfo(blockHash) {
      const h = hex(blockHash);
      try {
        const b = await getJson(`${walletProxy}/v0/blockInfo/${h}`);
        if (b?.blockHeight != null) return { blockHeight: String(b.blockHeight) };
      } catch { /* fall through to the indexer */ }
      const d = await getJson(ccdscan, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: `{ blockByBlockHash(blockHash:"${h}"){ blockHeight } }` }) });
      return { blockHeight: String(d?.data?.blockByBlockHash?.blockHeight) };
    },
    async getConsensusStatus() {
      const c = await getJson(`${walletProxy}/v0/consensusInfo`);
      return { lastFinalizedBlock: c.lastFinalizedBlock, lastFinalizedBlockHeight: c.lastFinalizedBlockHeight };
    },
    async invokeContract() {
      throw new Error('contract dry runs need a gRPC transport (native node or gRPC-web relay)');
    },
  };
}

/** True when the public wallet-proxy answers over HTTPS. */
export async function httpsChainReachable(walletProxy = WP) {
  try { const c = await getJson(`${walletProxy}/v0/consensusInfo`, undefined, 2); return !!c?.lastFinalizedBlock; } catch { return false; }
}
