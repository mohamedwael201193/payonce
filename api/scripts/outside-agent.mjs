// outside-agent.mjs — an agent that PayOnce does not operate pays a PayOnce invoice (Concordium TESTNET).
//
// Clean environment: only the public npm packages @concordium/web-sdk and payonce-check-payee, plus public HTTP:
//   - Concordium's Agent Registry MCP (badge check)           https://agent-registry-mcp.concordium.com
//   - PayOnce's public read/prepare endpoints                 https://payonce-api-n98a.onrender.com
//   - PayOnce's public grpc-web relay to the testnet node     (reads + the one submit)
// It never imports PayOnce API code and never uses PayOnce's server keys. Its own wallet is an account of the
// owner's seed that no PayOnce service uses (HD 0/1/7); the key is derived in-process and never printed.
//
// Flow: 1 read the PayOnce invoice -> 2 check the seller's registry badge -> 3 check the payee (VoP)
//       -> 4 acknowledge the payee (sponsored) -> 5 pay_ccd (sponsored) -> 6 read the receipt back.
// Every send happens ONCE. The hash is written to the state file BEFORE waiting for finalization; an unknown
// outcome stops the run and is never resent.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  AccountAddress, ConcordiumGRPCWebClient, ConcordiumHdWallet, Transaction, TransactionHash, buildBasicAccountSigner,
} from '@concordium/web-sdk';

const API = 'https://payonce-api-n98a.onrender.com';
const REGISTRY_MCP = 'https://agent-registry-mcp.concordium.com/mcp';
const SELLER = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB';
const SELLER_BADGE = 'JyP9XawpXHMjTN5ocrA5a'; // PayOnce Seller, CIS-8004 #1476
const PAYEE = process.env.PAYEE ?? '3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue';
const PAYEE_NAME = process.env.PAYEE_NAME ?? 'devmo';
const AMOUNT_MICRO = process.env.AMOUNT_MICRO ?? '100000';
const EXISTING_PAYABLE = process.env.PAYABLE_ID ?? null;
const OUTSIDE_WALLETS = {
  // 0 CCD: can acknowledge (0 CCD attached) but cannot attach an invoice amount.
  zero: { address: '4MDjZpfasyxR8sJDnyXewHU13QzxpNmhn3xUmeBxcui8mUS7Ns', path: [0, 1, 7] },
  // funded testnet account of the same owner seed that no PayOnce service signs with.
  funded: { address: '4gedLUopV5kUSqNBhsdeBDz3ffztkayNFe4hUpHCngEQmGjtin', path: [0, 1, 4] },
};
const OUTSIDE = OUTSIDE_WALLETS[process.env.OUTSIDE ?? 'funded'];
const STATE = process.env.STATE ?? new URL('./state.json', import.meta.url).pathname;
const OUT = process.env.OUT ?? new URL('./outside-agent-proof.json', import.meta.url).pathname;
const J = (o) => JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? v.toString() : v));
const node = new ConcordiumGRPCWebClient(API, 443, { timeout: 30000 });

const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { sends: {} };
const saveState = () => fs.writeFileSync(STATE, J(state));

async function api(path, body) {
  const r = await fetch(API + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: J(body) } : undefined, );
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 300) }; }
  return { status: r.status, body: j };
}
async function apiRetryRead(path, tries = 5) {
  for (let i = 0; i < tries; i++) {
    const r = await api(path);
    if (r.status !== 503 && r.status !== 429) return r;
    await new Promise((res) => setTimeout(res, 3000 * (i + 1)));
  }
  return api(path);
}
async function registryBadge(badge) {
  const r = await fetch(`${REGISTRY_MCP.replace('/mcp', '')}/v1/check-badge/${badge}?network=testnet`, { signal: AbortSignal.timeout(60000) });
  return r.json();
}
function signer() {
  const seed = (process.env.OUTSIDE_AGENT_SEED ?? fs.readFileSync(process.env.OUTSIDE_AGENT_SEED_FILE ?? '/workspace/concordium/.secrets/devmo_seed.txt', 'utf8')).trim();
  const w = ConcordiumHdWallet.fromSeedPhrase(seed, 'Testnet');
  return buildBasicAccountSigner(w.getAccountSigningKey(...OUTSIDE.path).toString('hex'));
}
async function finalized(h) {
  // Read-only status: Concordium's public wallet-proxy first (not rate-limited), then the grpc-web relay.
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`https://wallet-proxy.testnet.concordium.com/v0/submissionStatus/${h}`, { signal: AbortSignal.timeout(20000) });
      if (r.ok) {
        const j = await r.json();
        if (j.status === 'finalized') {
          const tr = (j.trace ?? [])[0] ?? {};
          return { tx: h, explorer: `https://ccdexplorer.io/testnet/transaction/${h}`, block: (j.blockHashes ?? [])[0] ?? null, outcome: j.outcome, sender: j.sender ?? null, sponsor: j.sponsor?.sponsor ?? null, sender_cost_micro_ccd: j.cost ?? null, sponsor_cost_micro_ccd: j.sponsor?.cost ?? null, contract: tr.address ? `<${tr.address.index},${tr.address.subindex}>` : null, receive_name: tr.receiveName ?? null, amount_micro_ccd: tr.amount ?? null, source: 'wallet-proxy' };
        }
      }
    } catch {}
    try {
      const s = JSON.parse(J(await node.getBlockItemStatus(TransactionHash.fromHexString(h))));
      if (s?.status === 'finalized') {
        const sum = s.outcome?.summary ?? {};
        return { tx: h, explorer: `https://ccdexplorer.io/testnet/transaction/${h}`, block: s.outcome?.blockHash, outcome: sum.transactionType === 'failed' ? 'reject' : 'success', sender: sum.sender?.address ?? null, sponsor: sum.sponsor?.address ?? null, source: 'PayOnce public grpc-web relay (Concordium testnet node)' };
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 4000));
  }
  return { tx: h, explorer: `https://ccdexplorer.io/testnet/transaction/${h}`, outcome: 'unknown_not_finalized_in_time' };
}
/** Sponsored op: prepare -> sender signs -> submit ONCE. */
async function sponsoredOnce(label, entrypoint, parameter, amount) {
  if (state.sends[label]) {
    console.log(`[${label}] already sent once: ${state.sends[label].tx}; reading it back, not resending`);
    if (!state.sends[label].tx) throw new Error(`${label}: earlier send has unknown outcome (no hash); never resubmit. Resolve by reading the sender's transactions.`);
    return finalized(state.sends[label].tx);
  }
  const prep = await api('/api/relay/prepare', { sender: OUTSIDE.address, entrypoint, parameter, book: 'demo', ...(amount ? { amount_micro_ccd: amount } : {}) });
  if (prep.status !== 200) throw new Error(`${label}: prepare ${prep.status} ${J(prep.body).slice(0, 300)}`);
  const tx = Transaction.signableFromJSON(prep.body.transaction);
  const signed = Transaction.finalize(await Transaction.sign(tx, signer()));
  state.sends[label] = { tx: null, status: 'submitting', at: new Date().toISOString(), sponsor: prep.body.sponsor, sender: OUTSIDE.address, entrypoint };
  saveState(); // recorded before the send: a crash here leaves status "submitting" = unknown, never resent
  let h;
  try {
    h = (await node.sendTransaction(signed)).toString();
    state.sends[label].tx = h;
    saveState();
    state.sends[label].status = 'submitted';
  } catch (e) {
    state.sends[label].status = 'unknown';
    state.sends[label].error = String(e?.message ?? e).slice(0, 200);
  }
  saveState();
  if (!h) throw new Error(`${label}: send outcome unknown and no hash returned; not resent. Check the sender nonce on chain.`);
  const f = await finalized(h);
  state.sends[label].status = f.outcome;
  saveState();
  return f;
}

const proof = {
  title: 'Outside agent-to-agent payment: an agent PayOnce does not operate checks the PayOnce seller badge and payee, then pays a PayOnce invoice (Concordium testnet)',
  recorded_at: new Date().toISOString(),
  outside_agent: {
    account: OUTSIDE.address,
    runs_in: 'a separate clean directory with only @concordium/web-sdk and the public npm package payonce-check-payee; no PayOnce API code imported',
    wallet: `its own account (owner seed, HD ${OUTSIDE.path.join('/')}); no PayOnce service signs with this account`,
    network_fee: 'sponsored by PayOnce through POST /api/relay/prepare (sender-signed sponsored transaction)',
  },
  steps: {},
};

// 1. Invoice
let payableId = EXISTING_PAYABLE;
let plan = null;
if (process.env.PLAN_FILE) plan = JSON.parse(fs.readFileSync(process.env.PLAN_FILE, 'utf8'));
if (!payableId && plan?.invoice?.payable_id) payableId = String(plan.invoice.payable_id);
if (!payableId) {
  const p = await apiRetryRead(`/api/p/${PAYEE}/pay-tx?payer=${OUTSIDE.address}&amount_micro=${AMOUNT_MICRO}&name=${encodeURIComponent(PAYEE_NAME)}`);
  if (p.status !== 200) throw new Error(`pay-tx ${p.status} ${J(p.body).slice(0, 300)}`);
  plan = p.body;
  payableId = String(plan.invoice.payable_id);
}
const inv = await apiRetryRead(`/api/payables/${payableId}?seller=${SELLER}&book=demo`);
proof.steps['1_invoice'] = { payable_id: payableId, seller: SELLER, payee: inv.body.payee, amount_micro_ccd: inv.body.amount, book: inv.body.book, status_before: inv.body.status, register_tx: plan?.invoice?.register_tx ?? null };
if (!plan) throw new Error('no payment plan (PLAN_FILE)');
if (String(plan.invoice.payable_id) !== String(payableId)) throw new Error(`plan is for payable ${plan.invoice.payable_id}, not ${payableId}`);

// 2. Seller badge, from Concordium's own badge check
const badge = await registryBadge(SELLER_BADGE);
proof.steps['2_seller_badge'] = { badge: SELLER_BADGE, endpoint: `https://agent-registry-mcp.concordium.com/v1/check-badge/${SELLER_BADGE}?network=testnet`, token_id: badge.token_id, badge_valid: badge.badge_valid, issues: badge.issues ?? [] };

// 3. Payee check with the public npm package (CLI), and the public API
let cli = '';
try { cli = execFileSync('npx', ['--no-install', 'payonce-check-payee', inv.body.payee, '--name', PAYEE_NAME], { cwd: new URL('.', import.meta.url).pathname, encoding: 'utf8', timeout: 120000 }); } catch (e) { cli = String(e.stdout ?? '') + String(e.stderr ?? ''); }
const chk = await apiRetryRead(`/api/vop/check?book=demo&seller=${SELLER}&payee=${inv.body.payee}&name=${encodeURIComponent(PAYEE_NAME)}&buyer=${OUTSIDE.address}`);
proof.steps['3_payee_check'] = { cli: 'npx payonce-check-payee <payee> --name <invoice name>', cli_output: cli.trim().split('\n').map((l) => l.trim()), api_verdict: chk.body.verdict, api_payable: chk.body.payable, identity_kind: chk.body.identity_kind, evidence_hash: chk.body.evidence_hash };

const decision = badge.badge_valid === true && chk.body.verdict === 'MATCH' && chk.body.payable === true;
proof.steps['decision'] = { pay: decision, rule: 'pay only when the seller badge is valid AND the payee check is MATCH and payable' };
if (!decision) { fs.writeFileSync(OUT, J(proof)); console.log('STOP: decision is not pay'); process.exit(2); }

// 4. Acknowledge the payee (required before pay_ccd)
const ackParam = plan.acknowledge?.parameter ?? plan.check?.acknowledge?.parameter;
if (ackParam && !state.ack_not_needed) {
  proof.steps['4_acknowledge_payee'] = await sponsoredOnce('acknowledge', 'acknowledge_payee', ackParam, '0');
} else proof.steps['4_acknowledge_payee'] = { skipped: 'no acknowledge parameter (already acknowledged)' };

// 5. Pay once
const payParam = plan.sponsored?.parameter;
proof.steps['5_pay_ccd'] = await sponsoredOnce('pay', 'pay_ccd', payParam, String(inv.body.amount));

// 6. Read back
const after = await apiRetryRead(`/api/payables/${payableId}?seller=${SELLER}&book=demo`);
const rc = await apiRetryRead(`/api/receipts/${payableId}?seller=${SELLER}&book=demo&tx=${proof.steps['5_pay_ccd'].tx}`);
proof.steps['6_read_back'] = {
  payable_status: after.body.status,
  receipt_http: rc.status,
  receipt_url: `https://payonce-tau.vercel.app/app/receipt/${SELLER}/${payableId}?tx=${proof.steps['5_pay_ccd'].tx}&book=demo`,
  receipt_verifier: rc.body?.verifier ?? null,
  receipt_txs: rc.body?.txs ?? null,
};
try { const b = await (await fetch(`https://wallet-proxy.testnet.concordium.com/v0/accBalance/${OUTSIDE.address}`)).json(); proof.outside_agent.balance_micro_ccd_after = b.currentBalance?.accountAmount ?? null; } catch { proof.outside_agent.balance_micro_ccd_after = null; }
fs.writeFileSync(OUT, JSON.stringify(proof, null, 2));
console.log(JSON.stringify(proof, null, 2));
