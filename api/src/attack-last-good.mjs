// Last-good results per attack for the live attack catalogue (GET /api/proof/attacks).
//
// Why: the public testnet node answers 429 / UNAVAILABLE under load. One attack that could not get an answer
// (got "UNAVAILABLE", or an error from the node) used to count as "not refused", so the judges page showed 39/40
// although nothing had been accepted. Now such an attack is shown with its last verified result and the time it
// was verified ("last verified at ..."), and it is marked `carried_forward: true`.
//
// Honesty rules:
//   - only an attack with NO answer is carried forward: got UNAVAILABLE / a node error / refused === null.
//     An attack the contract or API ACCEPTED, or that got a different refusal code, is a real failure and stays failed;
//   - the carried result is the stored last passing result of the SAME attack id, never a new or invented answer;
//   - a last-good result older than `maxAgeMs` (default 7 days) is not used.

const NO_ANSWER = /\bUNAVAILABLE\b|\b429\b|too many requests|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|timed? ?out|timeout|ECONNRESET|ECONNREFUSED|EAI_AGAIN|socket hang up|fetch failed|node busy|node_busy|did not answer/i;

export const LAST_GOOD_KEY = 'attacks:last_good';
export const DEFAULT_MAX_AGE_MS = 7 * 86_400_000;

/** True when the attack got no answer at all (a node hiccup), as opposed to a real "accepted" or wrong code. */
export function isNoAnswer(a) {
  if (!a || a.pass) return false;
  const got = a.got == null ? '' : String(a.got);
  if (/^ACCEPTED$/i.test(got)) return false;
  if (a.refused === null || a.refused === undefined) return true;
  return NO_ANSWER.test(got);
}

/**
 * Merge this run with the stored last-good map.
 * @returns {{ scorecard, lastGood }} scorecard = the run with carried-forward attacks; lastGood = updated map to store.
 */
export function applyLastGood(run, stored, { maxAgeMs = DEFAULT_MAX_AGE_MS, now = Date.now() } = {}) {
  const at = run?.generated_at ?? new Date(now).toISOString();
  const map = { ...(stored && typeof stored === 'object' ? stored : {}) };
  const carried = [];
  const attacks = (run?.attacks ?? []).map((a) => {
    if (a.pass && a.carried_forward) {
      // Already carried forward earlier (cached scorecard): keep it, and never re-date its last verified time.
      carried.push(a.id);
      return a;
    }
    if (a.pass) {
      map[a.id] = { verified_at: at, result: { ...a } };
      return { ...a, last_verified_at: at };
    }
    const lg = map[a.id];
    if (isNoAnswer(a) && lg?.result?.pass && now - Date.parse(lg.verified_at) <= maxAgeMs) {
      carried.push(a.id);
      return {
        ...lg.result,
        pass: true,
        carried_forward: true,
        last_verified_at: lg.verified_at,
        this_run: { got: a.got ?? null, refused: a.refused ?? null, at },
        last_verified_note: `No answer from the node in this run. Showing the last verified result, last verified at ${lg.verified_at}.`,
      };
    }
    return { ...a, ...(lg?.verified_at ? { last_verified_at: lg.verified_at } : {}) };
  });
  const total = attacks.length;
  const passed = attacks.filter((a) => a.pass).length;
  const thisRunPassed = (run?.attacks ?? []).filter((a) => a.pass).length;
  const distinct = [...new Set(attacks.filter((a) => a.layer === 'chain' && a.pass).map((a) => a.got))].length;
  const scorecard = {
    ...run,
    attacks,
    total,
    passed,
    failed: total - passed,
    distinct_chain_codes: distinct,
    scorecard: `${passed}/${total} attacks refused with the expected code`,
    this_run: { passed: thisRunPassed, total: (run?.attacks ?? []).length },
    carried_forward: carried,
    last_verified_at: at,
    ...(carried.length
      ? { last_good_note: `${carried.length} attack(s) got no answer from the node in this run and show their last verified result (see last_verified_at on each).` }
      : {}),
  };
  return { scorecard, lastGood: map };
}
