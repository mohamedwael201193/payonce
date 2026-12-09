// Resilient cache for the public payee checks (/api/check-payee, /api/vop/check, /api/p/:account/check).
//
// Why: a judge clicking example chips quickly sends several checks a second; each one reads the node, and the node
// answers HTTP 429 when it is busy. Before this, that surfaced as 502 vop_upstream and a red "the chain did not answer".
//
//   1. identical checks within `ttlMs` share one answer (and one in-flight read): `cache.hit: true`;
//   2. a transient node error (429, 503, UNAVAILABLE, RESOURCE_EXHAUSTED, timeouts, resets) is retried with
//      exponential backoff + jitter, `retries` times;
//   3. if the node still refuses, the last good answer for the same check (up to `staleMs` old) is served with
//      `cache.stale: true` and its original `checked_at` and evidence hash: never a new or invented verdict;
//   4. with nothing to fall back on, a BusyError (503, retryable, retry_after_s) instead of a 502.
// Bad input (VopError 4xx) is never retried or cached as a fallback. The chain still enforces every payment rule
// (payee bound, hold over, acknowledgment, pay once), so a cached verdict cannot move money on its own.
import { createHash } from 'node:crypto';

export class BusyError extends Error {
  constructor(message = 'Concordium testnet is slow to answer right now. Try again in a few seconds.', retryAfterS = 3) {
    super(message);
    this.name = 'BusyError';
    this.status = 503;
    this.code = 'node_busy';
    this.retry_after_s = retryAfterS;
  }
}

const TRANSIENT = /\b429\b|too many requests|rate.?limit|RESOURCE_EXHAUSTED|UNAVAILABLE|\b503\b|\b502\b|\b504\b|DEADLINE_EXCEEDED|timed? ?out|timeout|ECONNRESET|ECONNREFUSED|EAI_AGAIN|socket hang up|fetch failed|network/i;

export function isTransient(e) {
  if (!e) return false;
  if (e instanceof BusyError) return true;
  const status = Number(e.status ?? e.statusCode ?? 0);
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return false; // a real answer about the input
  if (status === 429 || status === 408 || status >= 500) return true;
  return TRANSIENT.test(`${e.code ?? ''} ${e.message ?? e}`);
}

/** Stable key for a check: route kind + the inputs that change the verdict (trimmed, case kept for the name). */
export function checkKey(kind, input = {}) {
  const parts = [kind, ...['network', 'book', 'seller', 'payee', 'legal_name', 'country', 'buyer', 'require_pq'].map((k) => String(input[k] ?? '').trim())];
  return createHash('sha256').update(parts.join('\u0000')).digest('hex');
}

export function createCheckCache({ ttlMs = 60_000, staleMs = 30 * 60_000, retries = 3, baseDelayMs = 350, maxEntries = 500, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), random = Math.random, kv = null, onEvent = () => {} } = {}) {
  const mem = new Map(); // key -> { v, at }
  const inflight = new Map();
  const stats = { hits: 0, misses: 0, retries: 0, stale: 0, busy: 0 };

  const remember = (key, v) => {
    mem.delete(key);
    mem.set(key, { v, at: now() });
    while (mem.size > maxEntries) mem.delete(mem.keys().next().value);
    if (kv) kv.put('check_cache', key, { v, at: now() }).catch?.(() => {});
  };
  const tag = (v, extra) => ({ ...v, cache: { ...extra } });

  async function attempt(fn) {
    for (let i = 0; ; i++) {
      try {
        return await fn();
      } catch (e) {
        if (!isTransient(e) || i >= retries) throw e;
        stats.retries++;
        const wait = Math.round(baseDelayMs * 3 ** i * (0.75 + random() * 0.5));
        onEvent({ type: 'retry', attempt: i + 1, wait, error: String(e?.message ?? e).slice(0, 120) });
        await sleep(wait);
      }
    }
  }

  async function run(key, fn) {
    const hit = mem.get(key);
    if (hit && now() - hit.at < ttlMs) {
      stats.hits++;
      return tag(hit.v, { hit: true, stale: false, age_s: Math.round((now() - hit.at) / 1000) });
    }
    if (inflight.has(key)) {
      stats.hits++;
      return inflight.get(key).then((v) => tag(v, { hit: true, stale: false, shared: true, age_s: 0 }));
    }
    stats.misses++;
    const p = attempt(fn);
    inflight.set(key, p);
    try {
      const v = await p;
      remember(key, v);
      return tag(v, { hit: false, stale: false, age_s: 0 });
    } catch (e) {
      if (!isTransient(e)) throw e;
      let old = mem.get(key) ?? null;
      if (!old && kv) old = await Promise.resolve(kv.get('check_cache', key)).catch(() => null);
      if (old && old.v && now() - old.at < staleMs) {
        stats.stale++;
        onEvent({ type: 'stale', age_s: Math.round((now() - old.at) / 1000) });
        return tag(old.v, { hit: true, stale: true, age_s: Math.round((now() - old.at) / 1000), note: 'The node was busy, so this is the last answer for the same check. The chain still enforces every payment rule.' });
      }
      stats.busy++;
      throw new BusyError();
    } finally {
      inflight.delete(key);
    }
  }

  return { run, stats: () => ({ ...stats, entries: mem.size }), _mem: mem };
}
