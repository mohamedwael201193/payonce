// Node transport fallback (R22). Testnet.
//
// Some networks cannot open grpc.testnet.concordium.com:20000 (the box gets a TLS EOF). The PayOnce API on Render
// relays gRPC-web for the testnet node at https://payonce-api-n98a.onrender.com/concordium.v2.Queries/*.
// This wraps a native gRPC client: a READ that fails with a connection error is retried once through the gRPC-web
// relay. Sends (sendTransaction) are never retried here: an unknown send outcome must not be sent twice.
// PAYONCE_NODE_TRANSPORT=grpcweb forces the relay; =grpc disables the fallback.
const RELAY = process.env.PAYONCE_NODE_RELAY ?? 'https://payonce-api-n98a.onrender.com';
const CONN = /No connection established|UNAVAILABLE|ECONNRESET|ECONNREFUSED|EAI_AGAIN|socket hang up|tls|SSL|unexpected eof|Connection dropped|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|Too Many Requests|RESOURCE_EXHAUSTED|\b429\b/i;
const NO_FALLBACK = new Set(['sendTransaction']);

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
      if (typeof v !== 'function' || NO_FALLBACK.has(prop)) return typeof v === 'function' ? v.bind(target) : v;
      return async function (...args) {
        try { return await v.apply(target, args); }
        catch (e) {
          if (!isConnectionError(e)) throw e;
          const r = getRelay();
          if (typeof r[prop] !== 'function') throw e;
          return await r[prop](...args);
        }
      };
    },
  });
}

export const nodeRelayUrl = () => RELAY;
