// Node transport fallback (R22). Testnet.
//
// Some networks cannot open grpc.testnet.concordium.com:20000 (the box gets a TLS EOF). The PayOnce API on Render
// relays gRPC-web for the testnet node at https://payonce-api-n98a.onrender.com/concordium.v2.Queries/*.
// This wraps a native gRPC client: a READ that fails with a connection error is retried once through the gRPC-web
// relay. Sends (sendTransaction) are never retried here: an unknown send outcome must not be sent twice.
// PAYONCE_NODE_TRANSPORT=grpcweb forces the relay; =grpc disables the fallback.
const RELAY = process.env.PAYONCE_NODE_RELAY ?? 'https://payonce-api-n98a.onrender.com';
const CONN = /No connection established|UNAVAILABLE|ECONNRESET|ECONNREFUSED|EAI_AGAIN|socket hang up|tls|SSL|unexpected eof|Connection dropped|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|Too Many Requests|RESOURCE_EXHAUSTED|\b429\b|HTTP status code 50[234]|Bad Gateway|Service Unavailable|Gateway Timeout/i;
// Sends are never retried or re-routed: an unknown send outcome must not be sent twice.
const NO_FALLBACK = new Set(['sendTransaction']);
const isSend = (prop) => NO_FALLBACK.has(prop) || /^send/i.test(String(prop));
const RETRY_WAITS_MS = (process.env.PAYONCE_NODE_RETRY_MS ?? '1000,3000').split(',').map(Number).filter((n) => n >= 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function isConnectionError(e) {
  const code = e?.code;
  if (code === 14) return true; // grpc UNAVAILABLE
  return CONN.test(String(e?.message ?? e)) || CONN.test(String(e?.details ?? ''));
}

/**
 * @param primary native client
 * @param makeRelay () => grpc-web client from the SAME @concordium/web-sdk copy as the primary
 */
export function withNodeFallback(primary, makeRelay) {
  const mode = String(process.env.PAYONCE_NODE_TRANSPORT ?? '').toLowerCase();
  if (mode === 'grpc') return primary;
  let relay = null;
  const getRelay = () => (relay ??= makeRelay());
  if (mode === 'grpcweb') return getRelay();
  return new Proxy(primary, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, target);
      if (typeof v !== 'function' || isSend(prop)) return typeof v === 'function' ? v.bind(target) : v;
      // A READ that fails with a connection or upstream 5xx error goes to the relay; if both fail, wait and try the
      // pair again (default waits 1 s, 3 s). A Render or node blip cannot fail a read on its own.
      return async function (...args) {
        let last;
        for (let round = 0; round <= RETRY_WAITS_MS.length; round++) {
          if (round > 0) await sleep(RETRY_WAITS_MS[round - 1]);
          try { return await v.apply(target, args); }
          catch (e) {
            if (!isConnectionError(e)) throw e;
            last = e;
          }
          const r = getRelay();
          if (typeof r[prop] !== 'function') continue;
          try { return await r[prop](...args); }
          catch (e) {
            if (!isConnectionError(e)) throw e;
            last = e;
          }
        }
        throw last;
      };
    },
  });
}

export const nodeRelayUrl = () => RELAY;
