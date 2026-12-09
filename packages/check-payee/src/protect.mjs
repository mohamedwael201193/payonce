// protect(x402Client): one line between an agent's x402 client and any payment.
//
//   import { protect } from 'payonce-check-payee';
//   const pay = protect(x402Fetch, { network: 'testnet', name: 'Acme ApS', maxAmount: '100000' });
//   const res = await pay('https://seller.example/paid');   // pays only if every check passes
//
// Before the wrapped client can pay, protect() reads the seller's 402 (nothing is paid), then checks:
//   network     the 402 asks for the Concordium network you named (testnet or mainnet, required)
//   pay_to      the payTo is a Concordium account
//   cap         the price is within your maxAmount (base units), when given
//   agent       the payTo is the payment wallet (agentWallet) of an Active agent on the official registry,
//               its card hash matches the chain (the five registry checks), when requireAgent is on (default)
//   payee       check_payee: the name you meant to pay is the proven name behind the payTo (MATCH only)
// Fail-closed: any failed check, timeout or error throws PaymentRefused with checks[]; the client is never called.
import { checkPayee, CheckPayeeError, DEFAULT_API } from './index.mjs';
import { protectFn } from './guard.mjs';

export const NETWORKS = Object.freeze({ testnet: 'ccd:4221332d34e1694168c2a0c0b3fd0f27', mainnet: 'ccd:9dd9ca4d19e9393877d2c44b70f89acb' });
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{50}$/;

export class PaymentRefused extends Error {
  constructor(message, checks) { super(message); this.name = 'PaymentRefused'; this.checks = checks; this.paid = false; }
}

function readRequirements(res, bodyText) {
  const h = res.headers?.get?.('payment-required') ?? res.headers?.get?.('PAYMENT-REQUIRED');
  if (h) { try { return JSON.parse(Buffer.from(h, 'base64').toString('utf8')); } catch { /* fall back to the body */ } }
  try { return JSON.parse(bodyText); } catch { return null; }
}

/**
 * @param {Function|{fetch:Function}} x402Client  the paying client: a fetch-like function (e.g. an x402 fetch wrapper)
 * @param {object} o
 * @param {'testnet'|'mainnet'} o.network         required
 * @param {string|((url:string)=>string)} o.name  who you meant to pay (the invoice name), or a function of the URL
 * @param {string|number|bigint} [o.maxAmount]    cap in base units (µCCD for CCD)
 * @param {boolean} [o.requireAgent=true]         the payTo must be a registered, Active agent's payment wallet
 * @param {Function} [o.fetch]                    plain fetch used to read the 402 and to call PayOnce (default global fetch)
 * @param {string} [o.api]                        PayOnce API base
 * @param {(v:object)=>void} [o.onVerdict]        called with { url, pay_to, amount, checks } before paying
 */
export function protect(x402Client, o = {}) {
  // protect(fn, { payee, name }): the generic payee gate around any payment function (see guard.mjs)
  if (o.payee && typeof x402Client === 'function') return protectFn(x402Client, o);
  const pay = typeof x402Client === 'function' ? x402Client : x402Client?.fetch?.bind(x402Client);
  if (typeof pay !== 'function') throw new TypeError('protect: pass a fetch-like x402 client (function or { fetch })');
  if (!NETWORKS[o.network]) throw new TypeError('protect: network is required: "testnet" or "mainnet"');
  if (!o.name) throw new TypeError('protect: name (who you meant to pay) is required');
  const plain = o.fetch ?? globalThis.fetch;
  const api = o.api ?? DEFAULT_API;
  const requireAgent = o.requireAgent !== false;

  return async function protectedFetch(input, init) {
    const url = typeof input === 'string' ? input : input?.url ?? String(input);
    const checks = [];
    const add = (id, ok, detail) => { checks.push({ id, status: ok ? 'ok' : 'fail', detail }); return ok; };
    const refuse = (why) => { throw new PaymentRefused(`PayOnce refused to pay ${url}: ${why}`, checks); };
    let first;
    try { first = await plain(input, init); } catch (e) { add('read_402', false, String(e?.message ?? e)); refuse('the seller could not be read'); }
    if (first.status !== 402) return first; // nothing to pay: hand back the response as is
    const reqs = readRequirements(first, await first.text().catch(() => ''));
    const accepts = Array.isArray(reqs?.accepts) ? reqs.accepts : [];
    const option = accepts.find((a) => a?.network === NETWORKS[o.network]);
    if (!add('network', Boolean(option), option ? `${o.network} (${option.network})` : `no ${o.network} option in the 402 (${accepts.map((a) => a?.network).join(', ') || 'none'})`)) refuse('the 402 does not ask for the network you named');
    const payTo = String(option.payTo ?? '');
    if (!add('pay_to', ADDR.test(payTo), payTo || 'missing')) refuse('payTo is not a Concordium account');
    const amount = String(option.amount ?? option.maxAmountRequired ?? '');
    if (o.maxAmount != null) {
      const okCap = /^\d+$/.test(amount) && BigInt(amount) <= BigInt(o.maxAmount);
      if (!add('cap', okCap, `price ${amount || '?'} vs cap ${o.maxAmount}`)) refuse('the price is over your cap');
    }
    if (requireAgent) {
      let a = null;
      try {
        const r = await plain(`${api}/api/a2a/agent-check?agent=${payTo}&pay_to=${payTo}&network=${o.network}`, { headers: { accept: 'application/json' } });
        a = r.ok ? await r.json() : null;
      } catch { a = null; }
      const failed = (a?.checks ?? []).filter((c) => c.status === 'fail');
      const okAgent = Boolean(a) && a.verdict === 'pass' && failed.length === 0;
      if (!add('agent', okAgent, a ? `registry ${a.registry ?? ''} token ${a.token_id ?? '?'}: ${a.verdict}${failed.length ? ` (${failed.map((c) => c.check).join('; ')})` : ''}` : 'registry check did not answer')) refuse('the payTo is not the payment wallet of an Active, unchanged registry agent');
    }
    const name = typeof o.name === 'function' ? o.name(url) : o.name;
    let v;
    try { v = await checkPayee({ payee: payTo, name, network: o.network, api, fetchImpl: plain }); } catch (e) {
      add('payee', false, e instanceof CheckPayeeError ? e.message : String(e?.message ?? e)); refuse('check_payee did not answer');
    }
    if (!add('payee', v.verdict === 'MATCH', `${v.verdict} for "${name}"${v.reasons?.[0] ? `: ${v.reasons[0]}` : ''}`)) refuse(`check_payee says ${v.verdict}`);
    o.onVerdict?.({ url, pay_to: payTo, amount, network: o.network, checks, evidence_hash: v.evidence_hash ?? null });
    const res = await pay(input, init);
    try { Object.defineProperty(res, 'payonce', { value: { checks, pay_to: payTo, amount, evidence_hash: v.evidence_hash ?? null }, enumerable: false }); } catch { /* frozen response */ }
    return res;
  };
}
