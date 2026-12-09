#!/usr/bin/env node
// check-payee <account> "<name>"   (or --name "<name>") [--seller <acct>] [--network testnet|mainnet] [--api <url>] [--json]
// check-payee x402 <url> --name "Oracle Scout" [--method POST] [--body '{"a":1}'] [--json]
// check-payee card <account> [--json]
// Exit codes: 0 match | 2 close match (ask a person) | 3 no match (pay nothing) | 4 verification not possible (ask a person) | 64 usage | 70 error
import { checkPayee, probeX402, payeeCard, DEFAULT_API, CheckPayeeError } from '../src/index.mjs';

const HELP = `check-payee: Verification of Payee for AI agents (Concordium testnet). Never pays.

  check-payee <account> "<payee name>" [--seller <account>] [--json] [--no-color]
  check-payee <account> --name "<payee name>" [--json]
  check-payee x402 <https url> --name "<who you meant to pay>" [--method GET|POST] [--body <json>] [--json]
  check-payee card <account> [--json]

  --network     testnet (default, full check) or mainnet (read-only identity check: never a match, nothing payable)
  --api <url>   default ${DEFAULT_API}  (or env CHECK_PAYEE_API)

Exit: 0 match (pay once) | 2 close match (ask a person) | 3 no match (pay nothing) | 4 verification not possible (ask a person) | 64 usage | 70 error
Colours: on when the output is a terminal; NO_COLOR turns them off, FORCE_COLOR turns them on.`;


// One clear coloured verdict line, then who was checked and why.
const STYLE = {
  match: { color: '1;32', mark: '\u2714', label: 'MATCH' },
  close_match: { color: '1;33', mark: '\u2248', label: 'CLOSE MATCH' },
  no_match: { color: '1;31', mark: '\u2716', label: 'NO MATCH' },
  not_possible: { color: '1;35', mark: '?', label: 'VERIFICATION NOT POSSIBLE' },
};
export function colorEnabled(env = process.env, stream = process.stdout) {
  if (env.NO_COLOR) return false;
  if (env.FORCE_COLOR && env.FORCE_COLOR !== '0') return true;
  return Boolean(stream.isTTY) && env.TERM !== 'dumb';
}
const paint = (on, code, s) => (on ? `\x1b[${code}m${s}\x1b[0m` : s);

/** Reasons: the API's reasons plus every check that did not pass, without duplicates. */
export function collectReasons(r) {
  const list = [...(r.reasons ?? []), ...(r.check?.reasons ?? [])];
  for (const c of r.checks ?? r.check?.checks ?? []) if (c && c.ok === false && c.detail) list.push(`check ${c.id}: ${c.detail}`);
  return [...new Set(list.map((x) => String(x).trim()).filter(Boolean))];
}

export function formatVerdict(r, { account, name, color = false } = {}) {
  const st = STYLE[r.outcome] ?? STYLE.not_possible;
  const lines = [paint(color, st.color, `${st.mark} ${st.label}`) + `  (exit ${r.exit})  ${r.text}`];
  if (name != null) lines.push(`  Name on invoice  ${name}`);
  if (account) lines.push(`  Account          ${account}`);
  if (r.declared_name && r.declared_name !== name) lines.push(`  Name on record   ${r.declared_name}`);
  if (r.verified_name && r.verified_name !== name) lines.push(`  Verified name    ${r.verified_name}`);
  const reasons = collectReasons(r);
  if (reasons.length) { lines.push('  Reasons:'); for (const x of reasons) lines.push(`    - ${x}`); }
  return lines.join('\n');
}

function parse(argv) {
  const pos = []; const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json' || a === '--help' || a === '-h' || a === '--no-color' || a === '--color') flags[a.replace(/^-+/, '')] = true;
    else if (a.startsWith('--')) { const [k, v] = a.slice(2).split(/=(.*)/s); flags[k] = v ?? argv[++i]; }
    else pos.push(a);
  }
  return { pos, flags };
}

export async function main(argv, { out = (s) => process.stdout.write(`${s}\n`), err = (s) => process.stderr.write(`${s}\n`), env = process.env, fetchImpl } = {}) {
  const { pos, flags } = parse(argv);
  if (flags.help || flags.h || pos.length === 0) { out(HELP); return pos.length ? 0 : 64; }
  const api = (flags.api ?? env.CHECK_PAYEE_API ?? DEFAULT_API).replace(/\/$/, '');
  const common = { api, ...(fetchImpl ? { fetchImpl } : {}) };
  try {
    if (pos[0] === 'card') {
      const c = await payeeCard(pos[1], common);
      out(flags.json ? JSON.stringify(c, null, 2) : `${c.label}\n${c.account}\n${c.testnet_note ?? ''}`);
      return 0;
    }
    if (pos[0] === 'x402') {
      let body; if (flags.body) { try { body = JSON.parse(flags.body); } catch { err('--body must be JSON'); return 64; } }
      const r = await probeX402({ url: pos[1], name: flags.name, method: flags.method ?? (body ? 'POST' : 'GET'), body, ...common });
      if (flags.json) out(JSON.stringify(r, null, 2));
      else if (r.requires_payment === false) out(`${r.url} did not ask for payment (HTTP ${r.status}).`);
      else out([`Seller   ${r.url}`, `Price    ${r.selected?.amount_ccd ?? '?'} CCD`, formatVerdict(r, { account: r.selected?.pay_to, name: flags.name, color: !flags['no-color'] && (flags.color || colorEnabled(env)) })].join('\n'));
      return r.requires_payment === false ? 0 : r.exit;
    }
    const name = flags.name ?? pos[1];
    const r = await checkPayee({ payee: pos[0], name, seller: flags.seller, country: flags.country, network: flags.network ?? env.CHECK_PAYEE_NETWORK, ...common });
    if (flags.json) out(JSON.stringify(r, null, 2));
    else out(formatVerdict(r, { account: pos[0], name, color: !flags['no-color'] && (flags.color || colorEnabled(env)) }));
    return r.exit;
  } catch (e) {
    if (e instanceof CheckPayeeError) { err(`check-payee: ${e.message}`); return /required/.test(e.message) ? 64 : 70; }
    throw e;
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('check-payee')) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { process.stderr.write(`check-payee: ${e?.message ?? e}\n`); process.exit(70); });
}
