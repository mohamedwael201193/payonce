// Q4: every API timestamp is ISO 8601 with Z. Upstream reads (CCDScan, indexers) return "+00:00"; those are
// rewritten to "Z" on the way out. Signed or hashed material is passed through byte for byte.
const UTC_OFFSET_RE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(?:\+00:00|\+0000|-00:00)$/;
const SIGNED_KEYS = new Set(['record', 'signed', 'signed_record', 'canonical', 'payload', 'message', 'body', 'receipt', 'envelope', 'statement']);
export function isoZ(v, depth = 0) {
  if (typeof v === 'string') { const m = UTC_OFFSET_RE.exec(v); return m ? `${m[1]}Z` : v; }
  if (!v || typeof v !== 'object' || depth > 40) return v;
  if (Array.isArray(v)) return v.map((x) => isoZ(x, depth + 1));
  if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = SIGNED_KEYS.has(k) ? x : isoZ(x, depth + 1);
  return out;
}
