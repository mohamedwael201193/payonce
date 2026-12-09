// guard(account, expectedName, opts): one line before any payment code.
//
//   import { guard } from 'payonce-check-payee';
//   await guard(account, 'Acme ApS');            // returns only on Match; otherwise throws PayeeRefused
//   await pay(account, amount);                  // never reached on No match / Verification not possible
//
//   const safePay = protect(pay, { payee: account, name: 'Acme ApS' });   // the same gate around any function
//
// The live payee check answers Match, Close match, No match or Verification not possible.
//   Match                         the call goes ahead
//   Close match                   refused unless a person approved it: opts.approve === true, or opts.approve(result) resolves true
//   No match / not possible       refused, always
// Fail-closed: a timeout or any error is a refusal. The wrapped function is never called when guard refuses.
import { checkPayee, decide } from './index.mjs';

export class PayeeRefused extends Error {
  constructor(message, result = null) {
    super(message); this.name = 'PayeeRefused';
    this.result = result; this.outcome = result?.outcome ?? 'not_possible'; this.verdict = result?.verdict ?? 'UNVERIFIED'; this.paid = false;
  }
}

/**
 * @param {string} account       the Concordium account about to be paid
 * @param {string} expectedName  the name you meant to pay (from the invoice or instruction)
 * @param {object} [opts]
 * @param {'testnet'|'mainnet'} [opts.network]
 * @param {boolean|((r:object)=>boolean|Promise<boolean>)} [opts.approve]  explicit human approval for a Close match
 * @param {string} [opts.country]
 * @param {string} [opts.api]
 * @param {Function} [opts.fetchImpl]
 * @param {Function} [opts.check]   replaces the live check (tests)
 * @returns {Promise<object>} the check result (outcome 'match', or 'close_match' with approved: true)
 */
export async function guard(account, expectedName, opts = {}) {
  const { approve, check = checkPayee, ...rest } = opts;
  let r;
  try { r = await check({ payee: account, name: expectedName, ...rest }); }
  catch (e) { throw new PayeeRefused(`PayOnce refused to pay ${account}: verification not possible (${e?.message ?? e}). Nothing was paid.`); }
  const d = decide(r?.verdict);
  const result = { ...r, ...d, verdict: String(r?.verdict ?? 'UNVERIFIED').toUpperCase() };
  if (d.outcome === 'match') return { ...result, approved: false };
  if (d.outcome === 'close_match') {
    let ok = false;
    try { ok = (typeof approve === 'function' ? await approve(result) : approve) === true; } catch { ok = false; }
    if (ok) return { ...result, approved: true };
    throw new PayeeRefused(`PayOnce refused to pay ${account}: close match, a person has to approve it first. Nothing was paid.`, result);
  }
  throw new PayeeRefused(`PayOnce refused to pay ${account}: ${d.outcome === 'no_match' ? 'no match' : 'verification not possible'}. Nothing was paid.`, result);
}

/** Wrap any payment function: the payee check runs first, the function only when guard allows it. */
export function protectFn(fn, o = {}) {
  if (typeof fn !== 'function') throw new TypeError('protect: pass the payment function to guard');
  if (!o.payee) throw new TypeError('protect: payee (the account about to be paid) is required');
  if (!o.name) throw new TypeError('protect: name (who you meant to pay) is required');
  const { payee, name, ...opts } = o;
  return async function guarded(...args) {
    await guard(payee, name, opts);
    return fn.apply(this, args);
  };
}
