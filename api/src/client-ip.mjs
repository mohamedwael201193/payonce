// Client address for per-IP rate limits.
//
// Public traffic reaches the API through Cloudflare and Render's proxy. Cloudflare sets CF-Connecting-IP to the
// real client and refuses a request that supplies its own (error 1000), while X-Forwarded-For keeps whatever the
// client sent and only appends to it, so its leftmost entry is chosen by the caller. Order used here:
//   1. in-process calls (the agent runner and the open-seller agent call this server on loopback) carry the
//      original caller's key in X-Forwarded-For; it is trusted only when the socket peer is loopback and no
//      Cloudflare header is present;
//   2. CF-Connecting-IP;
//   3. the rightmost X-Forwarded-For entry (the hop our own proxy appended), never the leftmost;
//   4. the socket peer.
const LOOPBACK = /^(127\.|::1$|::ffff:127\.)/;

const first = (v) => (Array.isArray(v) ? v[0] : v);

export function clientIp(req) {
  const h = req?.headers ?? {};
  const peer = req?.socket?.remoteAddress ?? 'unknown';
  const cf = first(h['cf-connecting-ip']);
  const fwd = first(h['x-forwarded-for']);
  const parts = typeof fwd === 'string' ? fwd.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (LOOPBACK.test(peer) && !cf && parts.length) return parts[0];
  if (typeof cf === 'string' && cf.trim()) return cf.trim().slice(0, 64);
  if (parts.length) return parts[parts.length - 1].slice(0, 64);
  return peer;
}
