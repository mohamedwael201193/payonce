// Layered chain reader for `payonce-pq-verify all`. Every read is tried on the sources in a fixed order:
//   1. native   Concordium's own gRPC node (port 20000), when it answers
//   2. public   Concordium's public HTTPS endpoints (wallet-proxy + CCDScan indexer), which PayOnce does not operate
//   3. relay    the PayOnce gRPC-web relay, last
// A source that cannot serve a call (the public endpoints offer no contract dry runs) passes it to the next one.
// Each row records the sources that answered its reads, so the CLI prints the source on every row.
export const SOURCE_LABEL = { native: 'native node', public: 'public (wallet-proxy/CCDScan)', relay: 'PayOnce relay' };

export function layeredClient(sources) {
  let used = new Set();
  const call = async (name, args) => {
    let last;
    for (const s of sources) {
      if (typeof s.client[name] !== 'function') continue;
      try { const v = await s.client[name](...args); used.add(s.name); return v; } catch (e) { last = e; }
    }
    throw last ?? new Error(`no source can serve ${name}`);
  };
  return {
    layered: true,
    sources: sources.map((s) => s.name),
    rowStart() { used = new Set(); },
    rowSources() { const order = sources.map((s) => s.name).filter((n) => used.has(n)); return order.length ? order.map((n) => SOURCE_LABEL[n] ?? n).join(' + ') : 'none'; },
    getBlockItemStatus: (...a) => call('getBlockItemStatus', a),
    getBlockInfo: (...a) => call('getBlockInfo', a),
    getConsensusStatus: (...a) => call('getConsensusStatus', a),
    invokeContract: (...a) => call('invokeContract', a),
  };
}
