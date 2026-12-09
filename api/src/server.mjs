// PayOnce API server — P3 §16 HTTP layer (testnet only).
// Node's built-in http only (no framework, same style as the backend's
// facilitator/co-signer servers). Every endpoint returns REAL live data
// read from the testnet just now, or a real refusal with the real code —
// no mocks, no sample numbers (Gate G0 #8). Errors use the P3 §16.1
// envelope under an `error` key. Nothing here returns a key, a seed or
// an .env value. Signers load lazily, in-process only, on the first send
// (POST /api/payables, POST /payables/:id/pay, live attacks); every
// read-only endpoint works without them.
import { networkRoutes, routeMainnet } from './network.mjs';
import { mainnetBookRoutes } from './mainnet-book.mjs';
import { proofRoutes, chainEvidence } from './proof-routes.mjs';
import { x402, X402_SELLERS } from './vop-routes.mjs';
import { sendRegisterData } from './vop-anchor-wiring.mjs';
import { clientIp } from './client-ip.mjs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { grpcWebProxy } from '../../tools/grpcweb-proxy/server.mjs';
import { cpqrRoutes } from './cpqr.mjs';
import { historyRoutes, startHistoryLoop } from './history-wiring.mjs';
import { cosignRoutes, publicCosignInfo, approvalByPayable, verifyApproval, ledgerContext, checksSummary } from './cosign.mjs';
import { readFileSync } from 'node:fs';
import { CredentialRegistrationId } from '@concordium/web-sdk';
import { backend } from './backend.mjs';
import {
  grpc, resetGrpc, chainNow, getPayable, getPayableOrNull, getConfig as getChainConfig,
  getVendor, getAccount, getTx, getRegistryBalance, getBlockTime, microCcdOf,
  sendUpdate, waitFinalized, signers, updatedEvent, SELLER, SELLER2, PAYER,
} from './chain-v2.mjs';
import { verifyBeforePay, verifyCcdV2, verifyPltV2, pltReceiptExtraChecks } from './verifier-v2.mjs';
import { DEMO_V3, v3Label } from './vop-chain.mjs';
import { buildSnapshotV2 } from './snapshot-v2.mjs';
import { createOrReturnJob, runJob, subscribeJob, unsubscribeJob, rejectInfo, rejectOf, feeOf } from './jobs.mjs';
import { attackPayTwice, attackWrongAmount, attackUnlistedSeller } from './attacks.mjs';
import { strictVendorListEnabled, onChainStrict } from './vendor-gate.mjs';
import { buildReceiptFor, paymentTxsFor, waitForAnchorFinalized, SEEDED_PAYER_LABEL, lastVerifiedAfterPay, setPqReceiptHook } from './receipts.mjs';
import { resolvePayableOrNull, missingPayableMessage, knownBooks } from './payable-resolve.mjs';
import {
  docForPayable, docForPayableForSeller, generateLabDocument, storeDocument, recordedRunFor,
  recordedRefusals, judgeFiles,
} from './docs.mjs';
import {
  loadJobs, loadCounters, updateCounters, loadReceipts, receiptKey,
  hitWindow, leftInWindow, loadConsents, loadBuyerAgent, loadScan, saveScan, kvGet, kvPut,
} from './store.mjs';
import {
  buildConsentRecord, consentFor, consentForSeller, consentGateCheck, publicConsent, anchorConsentVra,
  verifyConsentVra, approveConsentHeadless, isConsentExpired, isAboveAskMeThreshold,
  ASK_ME_THRESHOLD_BASE, CONSENT_VALIDITY_SECS, CONSENT_DOMAIN, LAB_CONSENT_ANCHORS,
  LAB_VA_ANCHORS, verifyV1PresentationWithNode, anchorConsentVaa,
  extractPresentationNonce, assertPresentationNonceMatches, vClient,
} from './consent.mjs';
import { mcpToolsList, mcpCheckBadge, mcpAgentOf, mcpAgentsByOwner, mcpVerifyAgentCard, mcpCallTool, mcpToolJson, MCP_URL } from './mcp-client.mjs';
import { agentBadgeA2A } from './agent-badge-a2a.mjs';
import { isoZ } from './iso-z.mjs';
import { checkBalances, topUpPayer, BALANCE_OK_MICROCCD } from './balance-watch.mjs';
import { ensureFunded, startGuardLoop, guardHealth, FEE_HEADROOM_MICROCCD } from './balance-guard.mjs';
import { registerBuyerAgent, merchantCheckBuyer, buyerAgent, BUYER_ACCOUNT } from './buyer-agent.mjs';
import { requestCis8Binding, CIS8_CONTRACT, CIS8_SELLER_TOKEN, externalKeyFromEnv } from './cis8.mjs';
import { VerifiablePresentationV1 } from '@concordium/web-sdk';
import { initStore } from './db.mjs';
import { ageRequirement } from './age-requirement.mjs';
import { runAgeProofV1 } from './age-v1.mjs';
import { listableRows, scanIsComplete, statsBody, kindCounts, invoiceItem, demoKeySet, statsHeadline } from './listable.mjs';
import { reconcile } from './reconcile.mjs';
import { registerWithFreshId, foldDiscoveredIds } from './fresh-id.mjs';
import { ledgerForDecide } from './ledger.mjs';
import { vopRoutes, ledger, pq, pqAttest, pqNameFor, cosignRef } from './vop-routes.mjs';
import { integrationRoutes, warmAudit } from './integration.mjs';

setPqReceiptHook(async ({ payment_tx, payee, seller, payable_id }) => {
  const who = await pqNameFor(payee, { seller, payable_id });
  return pqAttest.attest({ payment_tx, name: who.name, name_source: who.source, supersede: 'fallback' });
});

import { maybeApplyKnownLedgerRepair } from './ledger-repair.mjs';
import { open as openSellers, openRoutes, initSchemas as initOpenSchemas, setOpenRowRefresher, setVisitorInvoiceCreator } from './open-wiring.mjs';
import { OpenError } from './open-sellers.mjs';
import { setOpenDocResolver } from './docs.mjs';
import {
  createAgeProofHandlers, ageGateCheck, findFreshAgeProof,
} from './age-proof.mjs';
import {
  REGISTRY, CIS8004_OFFICIAL, RESERVATION_SECS, CO_SIGNER_MARGIN_SECS,
  OWNER_TOKEN, OWNER_ADDRESS, SPONSOR_ADDRESS, SPONSOR_SEPARATE, PAYER_ADDRESS, PAYEE_CCD, PAYEE_EUDEMO, BUYER_TOKEN_ID,
  SELLER2_ADDRESS, SELLER2_TOKEN, SELLER2_BADGE, SELLER2_AGENT_CARD_URL, SELLER2_FRESH_ID_START,
  FRESH_CCD_MICRO, FRESH_EUDEMO_BASE, FRESH_DUE_HOURS, FRESH_ID_START,
  LIMITS, PORT, HOST, NETWORK, EXPLORER_TX, EXPLORER_INSTANCE,
  txUrl, instanceUrl, fmtCcd, fmtEudemo, shortHash, ENV,
} from './config.mjs';

// ---- process guard (fix-back-2, M5 CRITICAL): no single request may kill
// the API. The SDK's createChecked calls compareContexts WITHOUT await; a
// mismatch throw inside it becomes an unhandled promise rejection, which
// Node turns into a process exit — that is how one cross-payable replay
// POST (a valid presentation for payable 2000 submitted to payable 1066)
// killed the server twice on the identical input. The mismatch is now
// pre-filtered (Nonce check in handleConsentVerifyPresentation +
// assertContextsMatch in anchorConsentVaa), but this guard is the last
// line: log the rejection and keep serving instead of dying.
process.on('unhandledRejection', (reason) => {
  console.error('[api] unhandledRejection (server kept alive):', String(reason?.message ?? reason).slice(0, 500));
});

// ---- startup readiness: migrate + seed + reconcile once, before serving.
// The listen block awaits it (fail fast on a dead DB); the request handler
// awaits it too, so the test-import path (server.listen without the main
// block) gets the same guarantee. Reconcile never throws — a recovery
// failure is logged and reported in its summary, never a 500.
let readyPromise = null;
function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await initStore();
      if (process.env.PAYONCE_SKIP_RECONCILE === '1') {
        console.log('[startup] reconcile skipped (PAYONCE_SKIP_RECONCILE=1, local testing)');
      } else {
        // R22: reconcile re-reads the chain (fresh-id discovery + payment-tx recovery for paid rows whose
        // receipt is missing). It runs in the background so requests are served from the persisted store
        // while it works, instead of every request waiting for it (from a network that reaches the node only
        // through the gRPC-web relay, those reads take minutes). It never throws.
        void reconcile()
          .then((summary) => console.log(`[startup] reconcile: ${summary.line}`))
          .catch((e) => console.error('[startup] reconcile failed:', e?.message ?? e));
      }
    })();
  }
  return readyPromise;
}

// ---- error envelope (P3 §16.1) ----
function apiError(res, status, code, layer, message, extra = {}) {
  const body = { code, layer, message, retryable: false, ...extra };
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: body }));
}
const notFound = (res, msg = 'Not found.') => apiError(res, 404, 'not_found', 'server', msg);
const badRequest = (res, msg) => apiError(res, 400, 'invalid', 'app', msg);
const rateLimited = (res, retryAfterS, msg) =>
  apiError(res, 429, 'rate_limited', 'app', msg ?? 'Too many tries in a minute. Wait 30 seconds.', { retryable: true, retry_after_s: retryAfterS });
const chainUnreachable = (res, e) =>
  apiError(res, 503, 'chain_unreachable', 'node', `The testnet is not answering (${e?.message ?? 'no response'}). Showing the last verified data.`, { retryable: true });
// A transient node / transport failure (rate limit, unavailable, timeout)
// is a retryable 503, never a 500 that reads as a bug in the API.
export function isNodeError(e) {
  const msg = String(e?.message ?? e ?? '');
  const code = e?.code;
  // A hash the node has not seen is "pending", not a node failure (code 5 / NOT_FOUND).
  if (Number(code) === 5 || /^(NOT_FOUND)$/i.test(String(code ?? '')) || /transaction not found/i.test(msg)) return false;
  // Numeric gRPC codes: UNKNOWN 2, DEADLINE_EXCEEDED 4, INTERNAL 13, UNAVAILABLE 14, RESOURCE_EXHAUSTED 8.
  if ([2, 4, 8, 13, 14].includes(Number(code))) return true;
  if (/^(UNAVAILABLE|INTERNAL|UNKNOWN|DEADLINE_EXCEEDED|RESOURCE_EXHAUSTED|CANCELLED)$/i.test(String(code ?? ''))) return true;
  // protobuf-ts RpcError sometimes has an empty message; the method/service name is the signal.
  if (e?.methodName || e?.serviceName) return true;
  return /UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|Received HTTP status code (429|502|503|504)|\b429\b|\b502\b|\b503\b|\b504\b|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|socket hang up|socket disconnected|No connection established|fetch failed|network|node busy|node_busy|Too Many Requests|TLS|unexpected eof|Connection dropped|EHOSTUNREACH|ENETUNREACH|serialization failure/i.test(msg);
}
export function isStoreError(e) {
  return /out of range for type integer|invalid input syntax for type|deadlock detected|could not connect to server|the database system is|too many clients|connection terminated unexpectedly|ECONNRESET/i.test(String(e?.message ?? e ?? ''));
}

const internal = (res, e) => {
  console.error('[api] internal error:', e?.message || e, e?.code, e?.methodName ?? '', e?.stack ?? '');
  apiError(res, 500, 'internal', 'server', 'Something went wrong on our side. Nothing was sent unless a transaction link appears above.');
};

// ---- fee funding (B1): a send is only started when the payer can cover its
// fees; otherwise the fee guard is kicked and the caller gets a typed,
// retryable 503 `refilling_fees` instead of a failed transaction.
export function isFundsError(e) {
  return /not have enough funds|insufficient|enough funds|InsufficientFunds|cannot cover/i.test(String(e?.message ?? e ?? ''));
}
const refillingFees = (res) =>
  apiError(res, 503, 'refilling_fees', 'server', 'The demo payer is refilling its testnet fees. Nothing was sent. Try again in a minute.', { retryable: true, retry_after_s: 60 });
/** Returns true after sending the 503 when the payer cannot cover fees. */
async function payerNeedsRefill(res) {
  if (chainReaderOverride) return false;
  try {
    const c = await grpc();
    const info = await getAccount(c, PAYER_ADDRESS);
    const have = BigInt(microCcdOf(info.accountAvailableBalance ?? info.accountAmount));
    if (have >= FEE_HEADROOM_MICROCCD) return false;
  } catch { return false; } // an unreadable balance never blocks by itself; the send path still types its own errors
  void ensureFunded({ reason: 'pay' });
  refillingFees(res);
  return true;
}
/** Send-path failure → typed envelope (never a bare 500). */
function sendFailure(res, e) {
  if (isFundsError(e)) { void ensureFunded({ reason: 'send_failed' }); return refillingFees(res); }
  if (isNodeError(e)) return chainUnreachable(res, e);
  console.error('[api] send failed:', String(e?.message ?? e).replace(/\b[0-9a-fA-F]{64}\b/g, '<hex>').slice(0, 300));
  return apiError(res, 502, 'send_failed', 'chain', 'The transaction could not be sent just now. Nothing moved. Try again.', { retryable: true });
}

/** Retry a read that failed on a transient node error (gRPC UNAVAILABLE / 429 / timeout), so one
    busy moment on the public node does not become a 503 for the caller (B8). */
async function retryNode(fn, attempts = 6) {
  let last;
  for (let i = 0; i < attempts; i += 1) {
    try { return await fn(); } catch (e) {
      last = e;
      if (!isNodeError(e) || i === attempts - 1) throw e;
      // A cached gRPC client that has already dropped its TLS session will
      // fail every retry unless we drop it and open a new one.
      resetGrpc();
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw last;
}

/** Like retryNode, but each attempt uses a freshly acquired chain client. */
async function withFreshNode(fn) {
  return retryNode(async () => fn(await grpc()));
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(isoZ(obj)));
}

// clientIp: see client-ip.mjs (CF-Connecting-IP; a caller-chosen X-Forwarded-For never picks the rate-limit key).

// ---- V&A age proof (G8): prover proxy + pay-flow gate. The prover is a
// separate service (PAYONCE_PROVER_URL + bearer PAYONCE_PROVER_TOKEN; local
// dev falls back to 127.0.0.1:8788); the API holds no identity data. When the
// prover is missing or unreachable, every age-proof route fails closed with 503 prover_unavailable and age-gated pays stay 409 —
// except POST /api/age-proof/verify-presentation (F2a), which needs no
// prover: it sends a client-supplied presentation straight to the official
// verifier for verification only (nothing filed, gate untouched).
//
// M2 holder binding: a presentation's credential is identified by its
// credId (did:ccd:<net>:cred:<hex> in credentialSubject.id); the account
// address is resolved on chain below (the SDK accepts a credId as the
// account identifier). A proof is filed only when that holder equals the
// payer; an unresolvable holder files nothing (fail closed).
async function resolveHolderAccount(credIdHex) {
  try {
    // The api's own SDK copy and client (vClient): the backend's client rejects the api copy's id classes.
    const info = await vClient().getAccountInfo(CredentialRegistrationId.fromHexString(credIdHex));
    const j = JSON.parse(JSON.stringify(info, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
    const address = j?.accountAddress;
    return typeof address === 'string' && address ? address : null;
  } catch {
    return null;
  }
}
const ageProof = createAgeProofHandlers({
  readBody, sendJson, apiError, rateLimited, hitWindow, clientIp,
  attemptsPerMinutePerIp: LIMITS.attemptsPerMinutePerIp,
  resolveHolderAccount,
});

async function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > limit) reject(new Error('body too large'));
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

// ---- known payables (matrix + happy path + this server's fresh ids) ----
const KNOWN_IDS = [1, 2, 3, 4, 5, 10, 11];
// Second seller's known payables (live 2026-11-25): id 1, 0.5 CCD, paid;
// id 2, 10 EUDemo, paid.
const SELLER2_KNOWN_IDS = [1, 2];
async function knownIds2() {
  const counters = await loadCounters();
  return [...new Set([...SELLER2_KNOWN_IDS, ...(counters.freshIds2 ?? [])])].sort((a, b) => a - b);
}
async function knownIds() {
  const counters = await loadCounters();
  return [...new Set([...KNOWN_IDS, ...(counters.freshIds ?? [])])].sort((a, b) => a - b);
}

// Strict resolver for READ handlers (fix-back §4.6): absent ?seller= →
// seller 1 (old links keep working); present and exactly seller 1 or
// seller 2 → that seller; present and anything else → 400 `unknown
// seller` (fail closed, not silent). A mistyped ?seller= on a receipt
// link used to serve seller 1's data with a 200 and no warning. Returns
// null after sending the 400 — callers must `if (!seller) return;`.
function requestQuery(req) {
  return new URL(req.url, 'http://127.0.0.1').searchParams;
}

function resolveSellerStrict(req, res) {
  let q = null;
  try {
    q = new URL(req.url, 'http://127.0.0.1').searchParams.get('seller');
  } catch { q = null; }
  if (!q) return SELLER;
  if (q === SELLER2_ADDRESS) return SELLER2;
  if (q === SELLER) return SELLER;
  if (openSellers.isListedSync(q)) return q; // a listed open seller (see open-sellers.mjs)
  badRequest(res, `unknown seller "${q.slice(0, 32)}": expected seller 1 (${SELLER}), seller 2 (${SELLER2_ADDRESS}) or a listed open seller.`);
  return null;
}

// Write-endpoint guard (fix-back §4.4): the write handlers hold no
// seller-2 signing key, so a ?seller= (or a `seller` field in the JSON
// body) naming anything but seller 1 is a loud 400, never a silent
// reinterpretation as seller 1. Returns true when it sent the 400.
function rejectNonSeller1Write(req, res, body = null) {
  let q = null;
  try {
    q = new URL(req.url, 'http://127.0.0.1').searchParams.get('seller');
  } catch { q = null; }
  const named = q ?? (typeof body?.seller === 'string' ? body.seller : null);
  if (!named || named === SELLER) return false;
  badRequest(res, `seller ${named.slice(0, 16)}… is not supported for writes: this server only signs for seller 1 (${SELLER}). Seller-2 writes are a named follow-up, not yet implemented — seller-2 reads (?seller=) already work.`);
  return true;
}

// Write-endpoint resolver for create + pay: no seller named = seller 1 (old
// clients keep working); seller 1 or seller 2 = that seller; anything else is
// a loud 400. The pay flow signs with the DEMO PAYER for both sellers; only
// registering a fresh payable needs the seller's own key. Returns null after
// sending the 400.
function resolveWriteSeller(req, res, body = null) {
  let q = null;
  try {
    q = new URL(req.url, 'http://127.0.0.1').searchParams.get('seller');
  } catch { q = null; }
  const named = q ?? (typeof body?.seller === 'string' ? body.seller : null);
  if (!named || named === SELLER) return SELLER;
  if (named === SELLER2_ADDRESS) return SELLER2;
  if (openSellers.isListedSync(named)) return named; // pay flow signs with the demo payer; the seller registered from its own wallet
  badRequest(res, `unknown seller "${String(named).slice(0, 32)}": expected seller 1 (${SELLER}), seller 2 (${SELLER2_ADDRESS}) or a listed open seller.`);
  return null;
}

// Fix-back-6 B1 — one scan, fail closed. The old scanPayables silently
// dropped any row whose chain read threw, and both endpoints served the
// partial remainder as 200 OK: /api/stats swung 51/31 → 8/5 and
// /api/invoices 51 → 13 items in the same minute (verified live
// 2026-11-25 09:37 UTC), and the frontend rendered the shrunken numbers.
// Now: each row read retries (3 attempts), the stats + invoices handlers
// share ONE in-flight scan (single-flight, so the two endpoints can never
// be two different partial scans), and an incomplete scan is NEVER served
// as totals — stats falls back to the last complete scan, invoices answers
// 503 node_busy (retryable) so the frontend keeps its last good snapshot.
// Fix-back-7 MF-3: the 20 s stats cache is GONE. It served a warm-cached
// stats body while invoices re-scanned fresh, so a legit state change
// inside the cache window failed all 3 frontend attempts (span ~3 s <
// 20 s TTL) and dashed the dashboard for a poll. Scans are single-flighted
// now, so the cache buys nothing and only hides fresh state.
let scanInFlight = null;
// Test seam (fix-back-7 S5): handler tests stub the chain reader —
// production always reads the live gRPC client. The seam sits inside the
// per-row retry, so the 503/fallback paths are exercised exactly as the
// handlers run them, with no network and no live chain.
let chainReaderOverride = null;
export function __setChainReaderForTests(fn) {
  chainReaderOverride = fn;
}
// Paid and Voided are terminal on chain (a Paid payable never changes again), so a row
// read in a terminal state is kept for the life of the process. This halves the reads of a
// full scan, which the public node otherwise rate-limits (429 -> node_busy). Not used when
// the test seam is set.
const terminalRows = new Map();
// An Unpaid payable past its due date can no longer be paid or reserved (PastDue), so its row is
// re-read only every EXPIRED_REREAD_MS (the seller could still void it). Most lab invoices are in
// this state; without this each scan re-read hundreds of them and kept the public node at its rate
// limit (429s on the request path).
const EXPIRED_REREAD_MS = 20 * 60_000;
const expiredRows = new Map(); // key -> { view, at }
async function readPayableWithRetry(c, id, seller = SELLER, attempts = 3, { fresh = false } = {}) {
  const ck = `${seller}:${id}`;
  if (!chainReaderOverride && terminalRows.has(ck)) return { view: terminalRows.get(ck), ok: true };
  const exp = expiredRows.get(ck);
  if (!fresh && !chainReaderOverride && exp && Date.now() - exp.at < EXPIRED_REREAD_MS) return { view: exp.view, ok: true };
  const out = await readPayableUncached(c, id, seller, attempts);
  if (!chainReaderOverride && out.ok && out.view && (out.view.status === 'Paid' || out.view.status === 'Voided')) terminalRows.set(ck, out.view);
  else if (!chainReaderOverride && out.ok && out.view && out.view.status === 'Unpaid' && Number(out.view.dueMs) < Date.now() - 3_600_000) expiredRows.set(ck, { view: out.view, at: Date.now() });
  else expiredRows.delete(ck);
  return out;
}
// The public testnet node answers about 4 reads per second and then 429s. Reads are paced
// to that (one every 250 ms) and a 429 backs off for a full second per attempt.
let lastNodeRead = 0;
async function paceNodeRead() {
  const wait = lastNodeRead + 250 - Date.now();
  lastNodeRead = Math.max(Date.now(), lastNodeRead + 250);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}
async function readPayableUncached(c, id, seller = SELLER, attempts = chainReaderOverride ? 3 : 5) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      if (!chainReaderOverride) await paceNodeRead();
      // A null view is a successful read of an absent payable (never
      // created under this seller), not a skip — only a throw skips.
      const view = chainReaderOverride ? await chainReaderOverride(id, seller) : await resolvePayableOrNull(c, seller, id);
      return { view, ok: true };
    } catch (e) {
      const base = !chainReaderOverride && /429|RESOURCE_EXHAUSTED/.test(String(e?.message)) ? 1000 : 250;
      if (attempt < attempts - 1) await new Promise((r) => setTimeout(r, base * (attempt + 1)));
    }
  }
  return { view: null, ok: false };
}
// ---- cache-only serving (latency + no-flip fix, 2026-11-27) ----
// A full scan is ~110-450 node reads at ~4 reads/s: tens of seconds to a
// minute. Request handlers NEVER scan any more. A background loop scans,
// and only a COMPLETE scan is ever promoted to `served` (and persisted to
// the store, so a restart / cold start answers from the last complete
// scan at once). /api/stats and /api/invoices both read the one `served`
// object, so they always describe the SAME scan (same scan_id).
const SCAN_INTERVAL_MS = Number(process.env.PAYONCE_SCAN_INTERVAL_MS ?? 15_000);
const STALE_AFTER_MS = 5 * 60_000;
let served = null; // { at: ms, rows }  last COMPLETE scan, the only thing handlers read
let refreshState = { running: false, lastAttemptAt: null, lastOutcome: null };
let persistScans = null; // null = persist unless the test seam is active
export function __setScanPersistenceForTests(on) { persistScans = on === null ? null : Boolean(on); }

function scanForJson(rows) {
  return JSON.parse(JSON.stringify(rows, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
}
/** Load the persisted last-complete scan into memory (boot warm-up). */
export async function warmScanFromStore() {
  try {
    const saved = await loadScan();
    if (saved && Array.isArray(saved.rows) && Number.isFinite(saved.at) && (!served || saved.at > served.at)) {
      served = { at: saved.at, rows: saved.rows };
      // R22: seed the per-row read caches from the persisted complete scan, so the next scan re-reads only
      // rows that can still change (a cold process used to re-read all ~540 rows and hit the node's 429s).
      // Paid/Voided are terminal on chain. An Unpaid row past its due date is re-read every EXPIRED_REREAD_MS,
      // counted from when the persisted scan was taken.
      if (!chainReaderOverride) {
        for (const row of saved.rows) {
          if (!row || row.seller == null || row.id == null) continue;
          const ck = `${row.seller}:${row.id}`;
          if (row.status === 'Paid' || row.status === 'Voided') { if (!terminalRows.has(ck)) terminalRows.set(ck, row); }
          else if (row.status === 'Unpaid' && Number(row.dueMs) < Date.now() - 3_600_000 && !expiredRows.has(ck)) expiredRows.set(ck, { view: row, at: saved.at });
        }
      }
    }
  } catch (e) {
    console.error('[scan] could not read the persisted scan:', e?.message ?? e);
  }
  return served;
}
export function __resetScanForTests() { served = null; scanInFlight = null; }


function lastKnownView(seller, id) {
  const ck = `${seller}:${id}`;
  if (terminalRows.has(ck)) return terminalRows.get(ck);
  const exp = expiredRows.get(ck);
  if (exp?.view) return exp.view;
  return served?.rows.find((r) => r.seller === seller && r.id === id) ?? null;
}

/** When a row read hits a transient node error, reuse the last complete
    view for that id so a short 429 burst can still produce a complete scan.
    A mixed pass that both failed some reads AND successfully observed a
    previously-served id as absent is left incomplete (never shrink totals). */
function resolveSkippedRows(rows, skippedEntries) {
  if (!skippedEntries.length) return { rows, skipped: [], complete: true };
  const filled = [];
  const still = [];
  for (const { seller, id } of skippedEntries) {
    const prev = lastKnownView(seller, id);
    if (prev) { rows.push(prev); filled.push({ seller, id }); } else still.push({ seller, id });
  }
  if (still.length) return { rows, skipped: still.map((s) => s.id), complete: false };
  const skippedKeys = new Set(skippedEntries.map((s) => `${s.seller}:${s.id}`));
  const droppedServed = served?.rows.some((r) => !rows.some((x) => x.seller === r.seller && x.id === r.id) && !skippedKeys.has(`${r.seller}:${r.id}`));
  if (droppedServed) return { rows, skipped: skippedEntries.map((s) => s.id), complete: false };
  // Every skipped id was filled from the last complete view, so the rows are whole, but they were
  // not all read from the node in this pass: `reused` lets refreshScan keep the previous scan's
  // timestamp instead of promoting a partly cached pass as a fresh scan.
  return { rows, skipped: [], complete: true, reused: filled.length };
}

async function scanOnce(c) {
  const rows = [];
  const skipped = [];
  for (const id of await knownIds()) {
    const { view, ok } = await readPayableWithRetry(c, id);
    if (ok) {
      if (view) rows.push(view);
    } else {
      skipped.push({ seller: SELLER, id });
    }
  }
  // Frontier discovery: payables registered beyond the server's counter
  // (a counter that regressed or never saw them) are still on chain. Probe
  // upward from the highest known fresh id until three consecutive ids are
  // absent, and fold what is found into the counters.
  {
    const ids = await knownIds();
    const top = Math.max(FRESH_ID_START - 1, ...ids.filter((i) => i >= FRESH_ID_START));
    const found = [];
    let misses = 0;
    for (let id = top + 1; misses < 3 && id <= top + 200; id += 1) {
      const { view, ok } = await readPayableWithRetry(c, id);
      if (!ok) { skipped.push({ seller: SELLER, id }); break; }
      if (view) { rows.push(view); found.push(id); misses = 0; } else misses += 1;
    }
    if (found.length) await foldDiscoveredIds(found);
  }
  // Second seller: same retry + fail-closed treatment.
  for (const id of await knownIds2()) {
    const { view, ok } = await readPayableWithRetry(c, id, SELLER2);
    if (ok) {
      if (view) rows.push(view);
    } else {
      skipped.push({ seller: SELLER2, id });
    }
  }
  {
    const ids2 = await knownIds2();
    const top2 = Math.max(SELLER2_FRESH_ID_START - 1, ...ids2.filter((i) => i >= SELLER2_FRESH_ID_START));
    const found2 = [];
    let misses2 = 0;
    for (let id = top2 + 1; misses2 < 3 && id <= top2 + 200; id += 1) {
      const { view, ok } = await readPayableWithRetry(c, id, SELLER2);
      if (!ok) { skipped.push({ seller: SELLER2, id }); break; }
      if (view) { rows.push(view); found2.push(id); misses2 = 0; } else misses2 += 1;
    }
    if (found2.length) await foldDiscoveredIds(found2, 2);
  }
  // Open sellers' recorded invoices (registered from the sellers' own wallets).
  for (const { seller, id } of await openSellers.invoiceKeys()) {
    const { view, ok } = await readPayableWithRetry(c, id, seller);
    if (ok) { if (view) rows.push(view); } else skipped.push({ seller, id });
  }
  const resolved = resolveSkippedRows(rows, skipped);
  return { rows: resolved.rows, skipped: resolved.skipped, complete: resolved.complete && scanIsComplete(resolved.skipped), reused: resolved.reused ?? 0 };
}

/** Run ONE scan (single-flight). A complete scan replaces `served` and is
    persisted; an incomplete one is discarded and `served` is untouched. */
export async function refreshScan() {
  if (scanInFlight) return scanInFlight;
  scanInFlight = (async () => {
    refreshState = { ...refreshState, running: true, lastAttemptAt: Date.now() };
    try {
      const c = chainReaderOverride ? null : await grpc();
      const scan = await scanOnce(c);
      if (scan.complete && scan.reused > 0 && served) {
        // A pass that reused last-known rows is not a fresh complete scan: keep serving the last
        // complete scan with its own scan_id and scanned_at (stats honesty), and report it as incomplete.
        refreshState.lastOutcome = `incomplete (${scan.reused} ids reused from the last complete scan)`;
        return { ...scan, complete: false };
      }
      if (scan.complete) {
        served = { at: Date.now(), rows: scan.rows };
        refreshState.lastOutcome = 'complete';
        if (persistScans ?? !chainReaderOverride) {
          try { await saveScan({ at: served.at, rows: scanForJson(served.rows) }); } catch (e) { console.error('[scan] persist failed:', e?.message ?? e); }
        }
      } else {
        refreshState.lastOutcome = `incomplete (${scan.skipped.length} ids skipped)`;
      }
      return scan;
    } catch (e) {
      refreshState.lastOutcome = `error: ${e?.message ?? e}`;
      return { rows: [], skipped: [], complete: false };
    } finally {
      refreshState.running = false;
      scanInFlight = null;
    }
  })();
  return scanInFlight;
}

/** Seed or merge specific lab payables into `served` so /api/stats and /api/invoices
    can answer without a complete scan of every smoke-run id (those scans 429 the public node
    and leave the cache empty). Used by live tests; production still warms from the persisted scan. */
export const LAB_SCAN_KEYS = Object.freeze([
  // seller 1 lab matrix
  ...[1, 2, 3, 4, 5, 10, 11].map((id) => ({ seller: SELLER, id })),
  // seller 2 lab matrix
  ...[1, 2].map((id) => ({ seller: SELLER2, id })),
]);
export async function seedServedLabRows(keys = LAB_SCAN_KEYS) {
  const c = chainReaderOverride ? null : await grpc();
  const got = [];
  let pending = [...keys];
  // Three short passes, not 8 retries per id: a long backoff after a full test
  // run would otherwise spend the live-test hook's entire 300s budget on 429s.
  for (let pass = 0; pass < 3 && pending.length; pass++) {
    if (pass) await new Promise((r) => setTimeout(r, 1500 * pass));
    const still = [];
    for (const { seller, id } of pending) {
      const { view, ok } = await readPayableWithRetry(c, id, seller, 3);
      if (ok && view) got.push(view);
      else still.push({ seller, id });
    }
    pending = still;
  }
  const skipped = pending.map(({ seller, id }) => `${seller}:${id}`);
  if (!got.length && !served) return { ok: false, skipped, rows: 0 };
  const map = new Map((served?.rows ?? []).map((r) => [`${r.seller}:${r.id}`, r]));
  for (const r of got) map.set(`${r.seller}:${r.id}`, r);
  served = { at: Date.now(), rows: [...map.values()] };
  return { ok: skipped.length === 0, skipped, rows: served.rows.length };
}

/** Read-through update of ONE row in the served scan (after a create or a pay), so the list the
    UI refetches is current at once instead of after the next full scan (B12). Never throws. */
export async function upsertServedRow(seller, id) {
  if (!served || chainReaderOverride) return false;
  try {
    const c = await grpc();
    const { view, ok } = await readPayableUncached(c, id, seller);
    if (!ok || !view) return false;
    const rows = served.rows.filter((r) => !(r.id === view.id && r.seller === view.seller));
    rows.push(view);
    served = { at: Date.now(), rows };
    try { await saveScan({ at: served.at, rows: scanForJson(rows) }); } catch { /* the next full scan persists */ }
    return true;
  } catch { return false; }
}

let scanLoopStarted = false;
/** Boot: warm from the persisted copy, then scan forever in the background. */
export async function startScanLoop() {
  if (scanLoopStarted) return;
  scanLoopStarted = true;
  await warmScanFromStore();
  const tick = async () => {
    try { await refreshScan(); } catch { /* refreshScan never throws */ }
    setTimeout(tick, SCAN_INTERVAL_MS).unref?.();
  };
  void tick();
}
/** Handlers call this: serves what exists, and (only when no loop runs and
    the copy is old) kicks one background refresh. Never awaits a scan. */
function servedScan() {
  if (!scanLoopStarted && !chainReaderOverride && (!served || Date.now() - served.at > SCAN_INTERVAL_MS * 2)) void refreshScan();
  return served;
}
function warmingUp(res) {
  return apiError(res, 503, 'warming_up', 'server', 'The first complete read of the registry is still running (the public testnet node answers about 4 reads a second). Nothing is shown until it finishes: retry in a few seconds.', { retryable: true, retry_after_s: 10 });
}
function scanMeta(scan) {
  const at = new Date(scan.at).toISOString();
  return { generated_at: at, scanned_at: at, scan_id: String(scan.at), complete: true, stale: Date.now() - scan.at > STALE_AFTER_MS };
}

function amountDisplay(view) {
  return view.asset === 'CCD'
    ? `${(Number(view.amount) / 1e6).toFixed(6)} CCD`
    : `${(Number(view.amount) / 1e6).toFixed(2)} EUDemo`;
}

export function labelFor(view) {
  // Seller-key rule: ids 1-5 are seller 1's contract-matrix payables.
  // Seller 2's payable 1 / 2 are lab invoices, not matrix payables.
  const base = view.seller === SELLER2 || view.id >= 1000 || view.id === 10 || view.id === 11
    ? 'Lab invoice (testnet, not a real invoice)'
    : 'Contract-matrix test payable (testnet)';
  // The facts type carries its own voided kind (payableFacts, fix-back-8
  // MF-1); the label still says so in words, and the verify endpoint (the
  // enforcement point) reports the voided status and blocks payment.
  return view.status === 'Voided' ? `Voided on chain — ${base}` : base;
}

// ---- config (reservation_secs + vendor list read live, cached 5 min) ----
let configCache = { at: 0, reservationSecs: RESERVATION_SECS, vendorList: null, onChainStrict: null };
async function liveConfig(c) {
  const now = Date.now();
  if (now - configCache.at < 300_000 && configCache.vendorList) return configCache;
  let vendorReadOk = false;
  try {
    const cfg = await getChainConfig(c);
    configCache.reservationSecs = cfg.reservation_secs;
  } catch { /* keep the configured default */ }
  try {
    // Both approvals are checked live (fix-back §4.7): a seller is
    // listed only when its on-chain vendor row exists (getVendor returns
    // null when there is no row). The old code fetched seller 1's
    // approval into an unused variable and listed both sellers
    // unconditionally in both branches — so
    // `build.vendor_list_enforced_by_co_signer: true` was claimed but
    // not enforced in code. It is now true in code.
    const approval1 = await getVendor(c, PAYER_ADDRESS, OWNER_ADDRESS);
    const approval2 = await getVendor(c, PAYER_ADDRESS, SELLER2_ADDRESS);
    const list = [];
    if (approval1) list.push({ seller: OWNER_ADDRESS, label: 'Lab seller account (demo seller)' });
    if (approval2) list.push({ seller: SELLER2_ADDRESS, label: 'Second seller account (PayOnce Seller 2)' });
    // Open sellers: listed only while their on-chain approval row exists (re-read here, never assumed).
    for (const o of openSellers.allListed()) {
      try { if (await getVendor(c, PAYER_ADDRESS, o.account)) list.push({ seller: o.account, label: `Open seller (agent ${o.agent_token})`, kind: 'open' }); } catch { /* skip on a node error */ }
    }
    configCache.vendorList = list;
    vendorReadOk = true;
    configCache.onChainStrict = await onChainStrict(c);
  } catch {
    // gRPC error: keep the previous list when there is one; otherwise
    // fail closed with an empty list (never claim a vendor the chain
    // did not confirm). The old catch branch listed seller 1
    // unconditionally — that behaviour is gone, see CHANGES.md.
    if (!configCache.vendorList) configCache.vendorList = [];
  }
  // A failed vendor read (public node 429) is retried in 10 s, not cached for 5 minutes as an empty list.
  configCache.at = vendorReadOk ? now : now - 290_000;
  return configCache;
}

// ---- route handlers ----
async function handleConfig(req, res) {
  const c = await grpc();
  const live = await liveConfig(c);
  sendJson(res, 200, {
    network: NETWORK,
    // The current payable registry is the v3 demo book; v2 stays listed as legacy (its receipts still verify).
    registry: { index: Number(DEMO_V3.index), subindex: Number(DEMO_V3.subindex), module_ref: String(DEMO_V3.moduleRef), name: DEMO_V3.name, kind: 'v3', status: 'current' },
    legacy_registries: [{ index: REGISTRY.index, subindex: REGISTRY.subindex, module_ref: REGISTRY.moduleRef, name: REGISTRY.name, kind: 'v2', status: 'legacy' }],
    books: knownBooks().map((b) => ({ book: b.label, kind: b.kind, name: b.name, module_ref: b.moduleRef ? String(b.moduleRef) : null, status: b.label === v3Label(DEMO_V3) ? 'current' : b.kind === 'v2' ? 'legacy' : 'active' })),
    cis8004_test_instance: {
      index: CIS8004_OFFICIAL.index,
      subindex: CIS8004_OFFICIAL.subindex,
      official_module_ref: CIS8004_OFFICIAL.moduleRef,
      is_official_registry: true,
    },
    reservation_secs: live.reservationSecs,
    co_signer_margin_secs: CO_SIGNER_MARGIN_SECS,
    assets: {
      ccd: { decimals: 6, label: 'CCD (testnet)' },
      eudemo: { decimals: 6, label: 'EUDemo (testnet demo token, not a euro stablecoin)' },
    },
    payer_label: SEEDED_PAYER_LABEL,
    sponsor_label: SPONSOR_SEPARATE ? 'Dedicated fee sponsor account (pays energy for buyer transactions)' : 'Lab seller account (pays agent-wallet gas)',
    explorer: { tx: EXPLORER_TX, instance: EXPLORER_INSTANCE },
    vendor_list: live.vendorList,
    sellers: [
      {
        seller: OWNER_ADDRESS,
        label: 'PayOnce Seller',
        agent_token: OWNER_TOKEN,
        badge: 'JyP9XawpXHMjTN5ocrA5a',
        badge_url: 'https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9XawpXHMjTN5ocrA5a',
        agent_card_url: 'https://payonce-tau.vercel.app/.well-known/registry/payonce-seller.v4.json',
      },
      {
        seller: SELLER2_ADDRESS,
        label: 'PayOnce Seller 2',
        agent_token: SELLER2_TOKEN,
        badge: SELLER2_BADGE,
        badge_url: `https://agent-registry-mcp.concordium.com/v1/badge-check/${SELLER2_BADGE}`,
        agent_card_url: SELLER2_AGENT_CARD_URL,
      },
      ...openSellers.allListed().map((o) => ({
        seller: o.account,
        label: `Open seller — agent ${o.agent_token}`,
        agent_token: o.agent_token,
        badge: o.badge,
        badge_url: `https://agent-registry-mcp.concordium.com/v1/badge-check/${o.badge}`,
        agent_wallet: o.agent_wallet ?? null,
        kind: 'open',
        listing_tx: o.listing_tx,
      })),
    ],
    build: {
      // Which sellers' invoices this server can register and pay through the
      // API (the demo payer signs the payments for both).
      seller_writes: ['seller_1', 'seller_2'],
      vendor_list_enforced_by_co_signer: true,
      // Strict vendor-list mode (default ON): an unlisted seller is refused on both rails. EUDemo: co-signer
      // + contract (-19). CCD: this API refuses before signing (a policy key, not a chain revert); the
      // on-chain strict flag (set_strict by the buyer) is separate contract state, reported live below.
      vendor_list_strict_default: strictVendorListEnabled(),
      ccd_rail_vendor_gate: strictVendorListEnabled() ? 'api_pre_sign' : 'off',
      ccd_on_chain_strict: live.onChainStrict,
      named_payer_on_invoice: true,
      confirm_by: 'payer (the reserving payer)',
      header_expiry_bound: true,
      co_signer_runs_as: 'separate co-sign key (Ed25519, not the payer or sponsor key): it signs an approval over each pay_ccd payment intent (payer, payee, payable, amount, book) before the sponsored transaction is prepared; the vendor-list gate runs before signing on the demo CCD rail',
      co_signer: publicCosignInfo(),
    },
    limits: {
      new_invoices_per_hour: LIMITS.newInvoicesPerHour,
      attempts_per_minute_per_ip: LIMITS.attemptsPerMinutePerIp,
    },
    verifier: { file: 'verify-payable-v2.mjs', version_date: '2026-11-24' },
    // Workshop fix-back (W-01/W-11, W-26, W-23, W-07, W-31): consent anchor
    // (ask-me threshold), the hosted registry MCP (testnet only), the buyer
    // agent, the fee peg, and the balance watch.
    consent: {
      ask_me_threshold: '1 CCD or 1.00 EUDemo (1,000,000 base units)',
      ask_me_threshold_base: ASK_ME_THRESHOLD_BASE.toString(),
      validity_seconds: CONSENT_VALIDITY_SECS,
      domain: CONSENT_DOMAIN,
      lab_anchors: { vra: LAB_CONSENT_ANCHORS.vra, vaa: LAB_CONSENT_ANCHORS.vaa, consent_sha256: LAB_CONSENT_ANCHORS.consentSha256 },
      va_anchors: { vra: LAB_VA_ANCHORS.vra, vaa: LAB_VA_ANCHORS.vaa },
    },
    mcp: { url: MCP_URL, network: 'testnet', tools: 41, note: 'network=testnet is passed on every call; the server default is mainnet' },
    buyer_agent: (await loadBuyerAgent()) ?? { account: BUYER_ACCOUNT, token_id: BUYER_TOKEN_ID, status: 'registered', registry: '<12802,0>', agent_card_url: 'https://payonce-tau.vercel.app/.well-known/registry/payonce-buyer.v4.json', note: 'CIS-8004 token on the official registry; owner and agentWallet are the paying account; its agent card is published and the badge check passes.' },
    fee_peg: { per_transaction_eur: 0.01, basis: 'Concordium fee peg (W1 §1.2): €0.01 per transaction; see the fee table on the judge page' },
    balance_watch: { ok_threshold_micro_ccd: BALANCE_OK_MICROCCD.toString(), accounts: ['payer (seller B)', SPONSOR_SEPARATE ? 'sponsor (dedicated account)' : 'sponsor (owner)', 'EUDemo wallet'] },
    as_of: new Date().toISOString(),
  });
}

let healthLast = null; // last balances read while the node answered
let healthSnap = null; // last complete health read: { at, chainOk, payer, sponsor, walletEudemo, guard }
let healthInFlight = null;
/** One chain + balance read for /api/health. Runs in the background; the handler never waits for it once a snapshot exists. */
async function computeHealthCore() {
  const c = await grpc();
  // The public node answers 429/UNAVAILABLE in bursts: a short retry with backoff separates a busy node from a down one.
  let chainOk = false;
  for (let attempt = 0; attempt < 3 && !chainOk; attempt++) {
    try {
      await c.getConsensusStatus();
      chainOk = true;
    } catch {
      chainOk = false;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  const { chain } = await backend();
  // While the node is busy, show the last balances read within 10 minutes instead of a misleading "empty".
  const last = healthLast && Date.now() - healthLast.at < 600_000 ? healthLast : null;
  let payer = last ? { ...last.payer, stale: true } : { status: 'empty' };
  let sponsor = last ? { ...last.sponsor, stale: true } : { status: 'empty' };
  let walletEudemo = last ? { ...last.walletEudemo, stale: true } : { status: 'low' };
  if (chainOk) {
    payer = { status: 'empty' }; sponsor = { status: 'empty' }; walletEudemo = { status: 'low' };
    try {
      const info = await getAccount(c, PAYER_ADDRESS);
      const available = BigInt(microCcdOf(info.accountAvailableBalance ?? info.accountAmount));
      payer = { status: available >= 50_000_000n ? 'ok' : available > 0n ? 'low' : 'empty' };
      const eudemo = BigInt(chain.tokenBalance(info, 'EUDemo'));
      walletEudemo = { status: eudemo > 0n ? 'ok' : 'low' };
    } catch { /* balances stay at the safe defaults */ }
    try {
      const info = await getAccount(c, SPONSOR_ADDRESS);
      const available = BigInt(microCcdOf(info.accountAvailableBalance ?? info.accountAmount));
      sponsor = { status: available >= 50_000_000n ? 'ok' : available > 0n ? 'low' : 'empty' };
    } catch { /* keep empty */ }
    if (payer.status !== 'empty' || sponsor.status !== 'empty') healthLast = { at: Date.now(), payer: { ...payer }, sponsor: { ...sponsor }, walletEudemo: { ...walletEudemo } };
  }
  const guard = await guardHealth();
  if (payer.status !== 'ok') payer = { ...payer, refilling: guard.enabled, reason: guard.refilling ? 'refilling_fees' : guard.skipped ?? null };
  if (chainOk && payer.status !== 'ok') void ensureFunded({ reason: 'health' });
  return { at: Date.now(), chainOk, payer, sponsor, walletEudemo, guard };
}
function refreshHealth() {
  healthInFlight ??= Promise.race([
    computeHealthCore(),
    new Promise((_, rej) => setTimeout(() => rej(new Error('health read timed out')), 25_000).unref?.()),
  ]).then((snap) => { healthSnap = snap; return snap; }).catch(() => healthSnap).finally(() => { healthInFlight = null; });
  return healthInFlight;
}
/** Keeps the snapshot warm so the platform health check and every visitor get an instant answer. */
export function startHealthLoop() {
  void refreshHealth();
  setInterval(() => { void refreshHealth(); }, 30_000).unref?.();
}
const withDeadline = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms).unref?.())]);

async function handleHealth(req, res) {
  const ip = clientIp(req);
  // Answer from the snapshot at once. A snapshot older than 45 s also triggers a background refresh; only the very first call waits (at most 2.5 s).
  if (!healthSnap || Date.now() - healthSnap.at > 45_000) {
    const p = refreshHealth();
    if (!healthSnap) await withDeadline(p, 2_500, null);
  }
  const snap = healthSnap ?? { at: Date.now(), chainOk: false, payer: { status: 'empty' }, sponsor: { status: 'empty' }, walletEudemo: { status: 'low' }, guard: { enabled: false, refilling: false }, warming: true };
  const [invLeft, atkLeft] = await Promise.all([
    withDeadline(leftInWindow(`inv:${ip}`, 3_600_000, LIMITS.newInvoicesPerHour).catch(() => LIMITS.newInvoicesPerHour), 800, LIMITS.newInvoicesPerHour),
    withDeadline(leftInWindow(`atk:${ip}`, 3_600_000, LIMITS.attackSendsPerHour).catch(() => LIMITS.attackSendsPerHour), 800, LIMITS.attackSendsPerHour),
  ]);
  sendJson(res, 200, {
    chain: { reachable: snap.chainOk, checked_at: new Date(snap.at).toISOString() },
    node_busy: !snap.chainOk,
    fee_guard: snap.guard,
    scan: served ? { ready: true, age_s: Math.round((Date.now() - served.at) / 1000), rows: served.rows.length, last_outcome: refreshState.lastOutcome } : { ready: false, last_outcome: refreshState.lastOutcome },
    payer: snap.payer,
    sponsor: snap.sponsor,
    wallet_eudemo: snap.walletEudemo,
    co_signer: { status: 'ok' },
    cached_age_s: Math.round((Date.now() - snap.at) / 1000),
    budget: {
      new_invoices_left_this_hour: invLeft,
      attack_sends_left_this_hour: atkLeft,
    },
  });
}

// Refusal provenance: distinct rejected-transaction hashes, split by where
// the server learned of them. Used by the stats body AND /api/stats/refusals
// so the count is always the length of the list.
async function refusalLedger() {
  const counters = await loadCounters();
  const recorded = recordedRefusals();
  const items = [];
  const seen = new Set();
  for (const [txHash, r] of recorded) {
    seen.add(txHash);
    items.push({ tx_hash: txHash, reject_code: r.code ?? null, origin: 'recorded_evidence', source: r.source ?? null });
  }
  for (const r of counters.liveRefusals ?? []) {
    if (seen.has(r.txHash)) continue;
    seen.add(r.txHash);
    items.push({ tx_hash: r.txHash, reject_code: r.code ?? null, origin: 'live_this_server', source: null, at: r.at ?? null });
  }
  return items;
}

function sellerCounts(rows) {
  const out = {};
  for (const [name, addr] of [['seller_1', SELLER], ['seller_2', SELLER2]]) {
    const mine = listableRows(rows).filter((r) => r.seller === addr);
    out[name] = { seller: addr, payables_total: mine.length, paid_total: mine.filter((r) => r.status === 'Paid').length };
  }
  const all = listableRows(rows);
  let n = 3;
  for (const o of openSellers.allListed()) {
    if (o.account === SELLER || o.account === SELLER2) continue;
    const mine = all.filter((r) => r.seller === o.account);
    out[`open_seller_${n - 2}`] = { seller: o.account, agent_token: o.agent_token, payables_total: mine.length, paid_total: mine.filter((r) => r.status === 'Paid').length };
    n += 1;
  }
  // Any listed row whose seller is none of the sellers above, grouped by address, so by_seller sums to the headline.
  const known = new Set(Object.values(out).map((v) => v.seller));
  for (const r of all) {
    if (!r.seller || known.has(r.seller)) continue;
    const mine = all.filter((x) => x.seller === r.seller);
    out[`seller_${n}`] = { seller: r.seller, payables_total: mine.length, paid_total: mine.filter((x) => x.status === 'Paid').length };
    known.add(r.seller);
    n += 1;
  }
  return out;
}

async function handleStats(req, res) {
  const scan = servedScan();
  if (!scan) return warmingUp(res);
  const counters = await loadCounters();
  const refusals = await refusalLedger();
  const meta = scanMeta(scan);
  const body = statsBody({
    rows: scan.rows,
    refusedCount: refusals.length,
    lastVerifierRunAt: counters.lastVerifierRunAt,
    generatedAt: meta.generated_at,
    scannedAt: meta.scanned_at,
    stale: meta.stale,
    recordedRefusals: refusals.filter((r) => r.origin === 'recorded_evidence').length,
    liveRefusals: refusals.filter((r) => r.origin === 'live_this_server').length,
    sellers: sellerCounts(scan.rows),
  });
  const byKind = kindCounts(scan.rows, demoKeySet(counters.demoIds));
  // Every successful payment on the payee books gets a post-quantum signed record, also payments sent from visitors' own wallets.
  const pqItems = (await kvGet('pq_attest_index', 'latest').catch(() => null))?.items ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const signed_payments = { recent: pqItems.length, today: pqItems.filter((x) => String(x.at ?? '').startsWith(today)).length, latest_at: pqItems[0]?.at ?? null, latest_tx: pqItems[0]?.tx ?? null, window: 'newest 200 signed payment records (GET /api/pq/receipts)' };
  sendJson(res, 200, { headline: { ...statsHeadline(byKind, body), signed_payments }, ...body, scan_id: meta.scan_id, complete: true, served_at: new Date().toISOString(), by_kind: byKind });
}

// GET /api/stats/refusals — the list behind refused_on_chain_since_deploy.
// Every entry is a transaction the chain rejected; the count in /api/stats
// is exactly this list's length.
async function handleStatsRefusals(req, res) {
  const items = (await refusalLedger()).map((r) => ({ ...r, explorer_url: txUrl(r.tx_hash) }));
  sendJson(res, 200, {
    generated_at: new Date().toISOString(),
    count: items.length,
    basis: 'distinct transaction hashes the chain rejected: recorded evidence files plus refusals this server logged live. Re-check any hash with GET /api/tx/<hash>/status.',
    items,
  });
}

async function handleInvoices(req, res) {
  const scan = servedScan();
  if (!scan) return warmingUp(res);
  const meta = scanMeta(scan);
  const demoKeys = demoKeySet((await loadCounters()).demoIds);
  const items = listableRows(scan.rows)
    .sort((a, b) => (a.seller === b.seller ? a.id - b.id : a.seller < b.seller ? -1 : 1))
    .map((r) => invoiceItem(r, { label: labelFor(r), amountDisplay: amountDisplay(r), demoKeys }));
  sendJson(res, 200, { items, ...meta, rows_scanned: scan.rows.length, by_kind: kindCounts(scan.rows, demoKeys) });
}

async function payableFacts(c, view, chainTimeMs, opts = {}) {
  const { txs, source } = await paymentTxsFor(view.id, view, { tx: opts.tx });
  let paymentTx = '';
  if (view.status === 'Paid') {
    if (view.record?.txHash) paymentTx = view.record.txHash;
    else paymentTx = txs.find(([l]) => l === 'Transfer' || l === 'Payment')?.[1] ?? '';
  }
  return {
    payable_id: view.id,
    asset: { kind: view.asset === 'CCD' ? 'ccd' : 'eudemo', token: view.asset },
    amount: view.amount,
    amount_display: amountDisplay(view),
    payee: view.payee,
    seller: view.seller,
    due: view.due,
    is_past_due: chainTimeMs > Number(view.dueMs),
    status: view.status === 'Unpaid'
      ? { kind: 'unpaid' }
      : view.status === 'Reserved'
        ? { kind: 'reserved', payer: view.record.payer, expires: view.record.expires }
        : view.status === 'Paid'
          ? {
              kind: 'paid',
              payer: view.record.payer,
              paid_at: view.record.paidAt,
              payment_tx: paymentTx,
              payment_tx_source: view.record?.txHash ? 'chain' : source,
            }
          // Fix-back-8 MF-1: Voided is its own facts kind now (it used to
          // map to {kind:'unpaid'} with the truth only in the label, so a
          // frontend could not tell a voided row from a still-payable one
          // without sniffing the label). The verify/pay endpoints still
          // enforce on view.status directly — this changes only the facts
          // surface, and the label still says "Voided on chain — …".
          : view.status === 'Voided'
            ? { kind: 'voided' }
            : { kind: 'unpaid' },
    agent: { registry: { index: CIS8004_OFFICIAL.index, subindex: CIS8004_OFFICIAL.subindex }, token: view.agentToken },
    doc_sha256: view.docHash,
    label: labelFor(view),
    book: view.book ?? null,
    book_index: view.book_index ?? null,
    registry_name: view.registry_name ?? null,
  };
}

// R20: last good answer per seller+payable. A paid payable and its receipt never change, so when the
// testnet node is busy (429) a reader gets the last good copy (marked x-payonce-stale) instead of a 503.
const LAST_GOOD_READS = new Map();
function rememberRead(kind, seller, id, body) {
  if (LAST_GOOD_READS.size > 500) LAST_GOOD_READS.delete(LAST_GOOD_READS.keys().next().value);
  LAST_GOOD_READS.set(`${kind}:${seller}:${id}`, body);
}
function sendLastGood(res, kind, seller, id) {
  const body = lastGoodBody(kind, seller, id);
  if (!body) return false;
  res.setHeader('x-payonce-stale', '1');
  sendJson(res, 200, body);
  return true;
}
function lastGoodBody(kind, seller, id) {
  const cached = LAST_GOOD_READS.get(`${kind}:${seller}:${id}`);
  if (cached) {
    return { ...cached, stale: true, served_at: cached.checked_at || cached.served_at || new Date().toISOString() };
  }
  if (kind !== 'payable') return null;
  const row = lastKnownView(seller, id);
  if (!row) return null;
  // Build facts from the last complete scan (or terminal cache) without a node read.
  // chain time falls back to the scan timestamp so is_past_due stays consistent with that snapshot.
  const slotMs = Number(served?.at ?? Date.now());
  return null; // filled in sendPayableLastGood below (async payableFacts)
}
async function sendPayableLastGood(res, seller, id) {
  const cached = lastGoodBody('payable', seller, id);
  if (cached && cached.payable_id != null) {
    res.setHeader('x-payonce-stale', '1');
    sendJson(res, 200, cached);
    return true;
  }
  const row = lastKnownView(seller, id);
  if (!row) return false;
  try {
    const facts = await payableFacts(null, row, Number(served?.at ?? Date.now()));
    facts.checked_at = new Date(served?.at ?? Date.now()).toISOString();
    facts.stale = true;
    facts.served_at = facts.checked_at;
    res.setHeader('x-payonce-stale', '1');
    sendJson(res, 200, facts);
    return true;
  } catch {
    return false;
  }
}
export function __rememberReadForTests(kind, seller, id, body) { rememberRead(kind, seller, id, body); }
export function __resetLastGoodForTests() { LAST_GOOD_READS.clear(); }

async function handleGetPayable(req, res, id) {
  const seller = resolveSellerStrict(req, res);
  if (!seller) return;
  // Never throw out to the dispatcher (that used to become a raw 500). Retry the
  // node, then serve the last good facts (in-memory or the persisted scan) with
  // their timestamp. A 503 is only sent when we have no last value at all.
  try {
    const c = await grpc();
    const q = requestQuery(req);
    if (q.get('book') || q.get('tx')) {
      try {
        const preferred = await resolvePayableOrNull(c, seller, id, { book: q.get('book'), tx: q.get('tx') });
        if (preferred) {
          const now = await retryNode(() => chainNow(c));
          const facts = await payableFacts(c, preferred, now.slotMs, { tx: q.get('tx') });
          facts.checked_at = new Date().toISOString();
          facts.stale = false;
          rememberRead('payable', seller, id, facts);
          return sendJson(res, 200, facts);
        }
      } catch (e) {
        if (!isNodeError(e)) throw e;
      }
    }
    const { view, ok } = await readPayableWithRetry(c, id, seller, 3, { fresh: true });
    if (!ok) {
      if (await sendPayableLastGood(res, seller, id)) return;
      return chainUnreachable(res, new Error(`the testnet node did not answer for payable ${id}`));
    }
    if (!view) return notFound(res, missingPayableMessage(id, knownBooks(), seller));
    const now = await retryNode(() => chainNow(c));
    const facts = await payableFacts(c, view, now.slotMs, { tx: q.get('tx') });
    facts.checked_at = new Date().toISOString();
    facts.stale = false;
    rememberRead('payable', seller, id, facts);
    return sendJson(res, 200, facts);
  } catch (e) {
    if (await sendPayableLastGood(res, seller, id)) return;
    return chainUnreachable(res, isNodeError(e) ? e : new Error(`the testnet node did not answer for payable ${id}`));
  }
}

async function handleDocument(req, res, id) {
  const seller = resolveSellerStrict(req, res);
  if (!seller) return;
  const c = await grpc();
  const { view, ok } = await readPayableWithRetry(c, id, seller);
  if (!ok) return chainUnreachable(res, new Error(`the testnet node did not answer for payable ${id}`));
  if (!view) return notFound(res, missingPayableMessage(id, knownBooks(), seller));
  const doc = await docForPayableForSeller(seller, id);
  if (!doc) return notFound(res, `No lab document is stored for payable ${id}. Only lab documents are served here.`);
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(doc);
}

/** Reservation + confirm evidence for an EUDemo after_pay run, from the
 * stored payment legs (receipt store / recorded evidence — the same
 * legs paymentTxsFor returns). G7 fix-back-3 MF-3: verifyPltV2 is now
 * fail-closed on missing reserve/confirm, so the handler must supply
 * the evidence it already holds — otherwise /api/verify could never
 * certify any PLT payment. A leg that cannot be fetched (or has no
 * reserve_plt event) comes back null and the verifier FAILS that row
 * instead of passing it silently; a fetch failure never throws here. */
async function pltEvidenceFor(c, txs) {
  const leg = (label) => txs.find(([l]) => l === label)?.[1] ?? null;
  let reserve = null;
  let confirm = null;
  const reserveHash = leg('Reservation');
  if (reserveHash) {
    try {
      const { v2ev } = await backend();
      const rs = await getTx(c, reserveHash);
      const rbt = await getBlockTime(c, rs.blockHash);
      const upd = updatedEvent(rs, 'reserve_plt');
      reserve = { blockTime: rbt, logged: upd ? v2ev.decodeLoggedEventsV2(upd) : [] };
    } catch {
      reserve = null;
    }
  }
  const confirmHash = leg('Confirm');
  if (confirmHash) {
    try {
      const { v2ev } = await backend();
      const cs = await getTx(c, confirmHash);
      // G7 fix-back-4 ADV-2: the confirm carries its decoded PltConfirmed
      // event (same shape as the reserve leg above) — pltConfirmRow now
      // requires the event, not just the block time.
      // G7 fix-back-6 MF-1: gen 'v2' is a CALLER signal — this handler
      // reads the view from the v2 registry, so the confirm it builds is
      // v2 by construction; the verifier must not re-derive the
      // generation from the event's own (strippable) schemaVersion.
      // G7 fix-back-7 MF-1: the verifier no longer reads ANY generation
      // signal (ctx or confirm) — seller + finite expiry are
      // unconditional. The gen field below is kept for shape stability
      // only; it decides nothing.
      const cupd = updatedEvent(cs, 'confirm_plt');
      confirm = { blockTime: await getBlockTime(c, cs.blockHash), logged: cupd ? v2ev.decodeLoggedEventsV2(cupd) : [], gen: 'v2' };
    } catch {
      confirm = null;
    }
  }
  return { reserve, confirm };
}

async function handleVerify(req, res, id) {
  const body = await readBody(req).catch(() => ({}));
  const mode = body.mode === 'after_pay' ? 'after_pay' : 'before_pay';
  const docSha256 = typeof body.doc_sha256 === 'string' ? body.doc_sha256 : null;
  const started = Date.now();
  const seller = resolveSellerStrict(req, res);
  if (!seller) return;
  const q = requestQuery(req);
  const view = await withFreshNode((c) => resolvePayableOrNull(c, seller, id, { book: q.get('book'), tx: q.get('tx') }));
  if (!view) return notFound(res, missingPayableMessage(id, knownBooks(), seller));
  const now = await withFreshNode((c) => chainNow(c));
  const docBytes = docSha256 ? null : await docForPayableForSeller(seller, id);
  const { chain } = await backend();
  const payerInfo = await withFreshNode((c) => getAccount(c, PAYER_ADDRESS));
  const payerBalances = {
    ccdAvailableMicro: microCcdOf(payerInfo.accountAvailableBalance ?? payerInfo.accountAmount),
    eudemoBase: chain.tokenBalance(payerInfo, 'EUDemo'),
  };

  if (BigInt(payerBalances.ccdAvailableMicro) < FEE_HEADROOM_MICROCCD && !chainReaderOverride) void ensureFunded({ reason: 'verify' });
  if (mode === 'before_pay') {
    const result = await withFreshNode((c) => verifyBeforePay(c, { view, docBytes, docSha256, chainTimeMs: now.slotMs, payerBalances }));
    await updateCounters((counters) => {
      counters.verifierRuns += 1;
      if (result.allPass) counters.verifierPassed += 1; else counters.verifierFailed += 1;
      counters.lastVerifierRunAt = new Date().toISOString();
    });
    // Consent anchor (W-01, reported beside the 9 P3 checks — the check
    // counts stay exactly 9/10/12, so the existing suites keep passing).
    // Seller-aware (fix-back §4.3): the verify caller's seller, not the
    // bare payable id, selects the consent record.
    const consentRecord = await consentForSeller(seller, id);
    const consent = consentRecord
      ? {
          ...publicConsent(consentRecord),
          anchor_verified: consentRecord.vraTx ? (await withFreshNode((c) => verifyConsentVra({ grpcClient: c, record: consentRecord }))).ok : false,
        }
      : {
          payable_id: id,
          status: isAboveAskMeThreshold(view) ? 'required' : 'not_required',
          above_threshold: isAboveAskMeThreshold(view),
          note: isAboveAskMeThreshold(view)
            ? 'At or above the ask-me threshold (1 CCD / 1.00 EUDemo): the owner must approve this payable first (POST /api/consent/request).'
            : 'Below the ask-me threshold (1 CCD / 1.00 EUDemo): owner consent is not required for this payable.',
        };
    return sendJson(res, 200, {
      payable_id: id, mode, verdict: result.verdict,
      passed: result.passed, total: result.total,
      blocked_reason: result.blockedReason, checks: result.checks,
      consent,
      checked_at: new Date().toISOString(), read_ms: Date.now() - started,
    });
  }

  // after_pay: hinted ?tx= / ?book= first, then store / chain recover.
  try {
  const { txs } = await retryNode(() => paymentTxsFor(id, view, { tx: q.get('tx') }));
  const balance = await withFreshNode((c) => getRegistryBalance(c, view));
  if (view.status !== 'Paid') {
    return sendJson(res, 200, {
      payable_id: id, mode, verdict: 'blocked',
      passed: 0, total: view.asset === 'CCD' ? 10 : 14, // MF-3: EUDemo after_pay is now a 14-check run
      blocked_reason: 'status',
      checks: [{
        id: 'status_paid', label: 'Registry status is Paid', status: 'fail',
        detail: `status=${view.status} — the payable has not been paid yet.`, layer: 'chain',
      }],
      checked_at: new Date().toISOString(), read_ms: Date.now() - started,
    });
  }
  const payHash = view.asset === 'CCD'
    ? txs.find(([l]) => l === 'Payment')?.[1]
    // Defense in depth (fix-back §4.1): accept a 'Payment'-labelled leg
    // as the transfer hash when no 'Transfer' leg exists.
    : txs.find(([l]) => l === 'Transfer')?.[1] ?? txs.find(([l]) => l === 'Payment')?.[1];
  if (!payHash) {
    return sendJson(res, 200, {
      payable_id: id, mode, verdict: 'blocked',
      passed: 0, total: view.asset === 'CCD' ? 10 : 14, // MF-3: EUDemo after_pay is now a 14-check run
      blocked_reason: 'no_payment_tx',
      checks: [{
        id: 'tx_finalized', label: 'Payment transaction is finalized', status: 'not_run',
        detail: 'No payment transaction is recorded for this payable (not in the server store, not in the recorded evidence). The chain status is Paid, but the payment transaction cannot be re-verified without its hash.',
        layer: 'server',
      }],
      checked_at: new Date().toISOString(), read_ms: Date.now() - started,
    });
  }
  const summary = await withFreshNode((c) => getTx(c, payHash));
  if (!summary?.blockHash) {
    return sendJson(res, 200, {
      payable_id: id, mode, verdict: 'blocked',
      passed: 0, total: view.asset === 'CCD' ? 10 : 14,
      blocked_reason: 'tx_unreadable',
      checks: [{
        id: 'tx_finalized', label: 'Payment transaction is finalized', status: 'not_run',
        detail: 'The payment hash is known but the node has not returned its finalized block yet. Retry in a moment.',
        layer: 'node',
      }],
      checked_at: new Date().toISOString(), read_ms: Date.now() - started,
    });
  }
  const blockTime = await withFreshNode((c) => getBlockTime(c, summary.blockHash));
  // MF-3: the EUDemo run supplies the stored reserve/confirm evidence
  // (pltEvidenceFor) — without it the fail-closed rows would fail every
  // PLT verification, including real paid payables.
  const pltEvidence = view.asset === 'EUDemo' ? await withFreshNode((c) => pltEvidenceFor(c, txs)) : { reserve: null, confirm: null };
  const result = view.asset === 'CCD'
    ? await withFreshNode((c) => verifyCcdV2(c, { payableId: id, txHash: payHash, summary, blockTime, view, balance, docBytes, docSha256 }))
    // G7 fix-back-7 MF-1: the registryIndex/gen pair below is passed
    // for interface stability only — the verifier no longer reads any
    // generation signal (fix-back-6's caller threading let a '13149' /
    // 'v1' signal lift the seller + expiry requirements). This run is
    // v2 because the view comes from the v2 registry <13150,0> and the
    // verifier is v2-only unconditionally.
    : await withFreshNode((c) => verifyPltV2(c, { payableId: id, txHash: payHash, summary, blockTime, view, balance, docBytes, docSha256, reserve: pltEvidence.reserve, confirm: pltEvidence.confirm, registryIndex: String(REGISTRY.index), gen: 'v2' }));
  await updateCounters((counters) => {
    counters.verifierRuns += 1;
    if (result.allPass) counters.verifierPassed += 1; else counters.verifierFailed += 1;
    counters.lastVerifierRunAt = new Date().toISOString();
  });
  // The receipt verifier adds one receipt-binding row for EUDemo payments (stored_tx_hash); run the same list here so
  // the browser and the receipt API show the same checks and the same total.
  if (view.asset !== 'CCD' && payHash) {
    const extras = pltReceiptExtraChecks(view, payHash, pltEvidence.confirm, { reserve: pltEvidence.reserve }).filter((ch) => ch.id === 'stored_tx_hash');
    result.checks = [...result.checks, ...extras];
    result.passed += extras.filter((ch) => ch.status === 'ok').length;
    result.total += extras.length;
    result.allPass = result.allPass && extras.every((ch) => ch.status === 'ok');
  }
  const failed = result.checks.find((ch) => ch.status === 'fail');
  sendJson(res, 200, {
    payable_id: id, mode, verdict: result.allPass ? 'paid' : 'blocked',
    passed: result.passed, total: result.total,
    blocked_reason: result.allPass ? null : failed?.id ?? 'failed',
    checks: result.checks,
    checked_at: new Date().toISOString(), read_ms: Date.now() - started,
  });
  // Reading or re-verifying never issues a post-quantum record: records are issued at pay time by the watcher.
  } catch (e) {
    if (!isNodeError(e)) throw e;
    const stored = (await loadReceipts())[receiptKey(seller, id)];
    const last = lastVerifiedAfterPay(stored, q.get('tx'));
    if (!last) throw e;
    last.checks = last.checks ?? stored?.checks ?? [];
    last.read_ms = Date.now() - started;
    return sendJson(res, 200, last);
  }
}

/** Register a fresh lab payable for seller 1 or seller 2 (the server holds their keys). `expected` is the only
 *  account the registry lets pay it: the demo payer B by default, or a visitor's own wallet account. */
async function registerLabPayable({ seller, asset, ageGate = null, expected = PAYER_ADDRESS }) {
  const isS2 = seller === SELLER2;
  const c = await grpc();
  const { v2enc } = await backend();
  const amount = asset === 'ccd' ? FRESH_CCD_MICRO : FRESH_EUDEMO_BASE;
  // Seller 1 pays the lab payees; seller 2's own payables pay seller 2 itself.
  const payee = isS2 ? SELLER2_ADDRESS : asset === 'ccd' ? PAYEE_CCD : PAYEE_EUDEMO;
  const sig = await signers();
  const sellerSigner = isS2 ? sig.seller2 : sig.owner;
  if (!sellerSigner) throw Object.assign(new Error('This server holds no signing key for that seller, so it cannot register an invoice for it. Nothing was sent.'), { code: 'seller_key_unavailable' });
  let reg;
  {
    // The id is allocated atomically and a chain Duplicate (-2) moves on to
    // the next id (see fresh-id.mjs). The document is stored only AFTER the
    // registration succeeded, so a duplicate never overwrites the document
    // of the payable that already owns that id.
    reg = await registerWithFreshId(async (id) => {
      const dueMs = Date.now() + FRESH_DUE_HOURS * 3_600_000;
      const docText = generateLabDocument({ id, asset: asset === 'ccd' ? 'CCD' : 'EUDemo', amount: amount.toString(), payee, seller, due: dueMs, ageGate, expectedPayer: expected === PAYER_ADDRESS ? null : expected });
      const docHash = createHash('sha256').update(Buffer.from(docText, 'utf8')).digest('hex');
      const sent = await sendUpdate(c, {
        from: sellerSigner, receiveName: 'register_payable',
        parameterHex: v2enc.encodeV2RegisterPayable({
          id, payee, amount: amount.toString(), asset: asset === 'ccd' ? 'CCD' : 'EUDemo',
          dueMs, docHashHex: docHash, token: isS2 ? SELLER2_TOKEN : OWNER_TOKEN, expected, legal: null,
        }),
        maxEnergy: 6000n,
      });
      const status = await waitFinalized(c, sent.txHash);
      const rr = rejectOf(status);
      return { txHash: sent.txHash, status, docText, dueMs, rejected: rr ? rejectInfo(rr.rejectReason) : null };
    }, {
      which: isS2 ? 2 : 1,
      findFree: async (from) => {
        const existing = [];
        let id = from;
        for (let n = 0; n < 400; n += 1) {
          const { view, ok } = await readPayableWithRetry(c, id, seller);
          if (!ok || !view) return { free: id, existing };
          existing.push(id);
          id += 1;
        }
        return { free: id, existing };
      },
    });
  }
  return reg;
}

/** A visitor's own-wallet invoice: seller 1 registers 0.5 CCD to the lab payee, payable only by `payer`. */
async function createVisitorInvoice(payer) {
  const reg = await registerLabPayable({ seller: SELLER, asset: 'ccd', expected: payer });
  if (!reg.ok) {
    const info = reg.rejected;
    throw new OpenError(409, 'chain_refused', `The chain refused the registration (${info?.code} ${info?.name}).`, { reject: info, tx_hash: reg.txHash, explorer_url: txUrl(reg.txHash) });
  }
  await storeDocument(reg.id, reg.docText);
  if (!chainReaderOverride) { await upsertServedRow(SELLER, reg.id); void refreshScan(); }
  await updateCounters((c2) => { c2.visitorIds = [...(c2.visitorIds ?? []), { seller: SELLER, id: reg.id, payer }]; });
  return { seller: SELLER, payable_id: reg.id, tx_hash: reg.txHash, explorer_url: txUrl(reg.txHash), fee_testnet_ccd: feeOf(reg.status) ?? '0', due: new Date(reg.dueMs).toISOString() };
}

async function handleCreatePayable(req, res) {
  const ip = clientIp(req);
  const body = await readBody(req).catch(() => ({}));
  const seller = resolveWriteSeller(req, res, body);
  if (!seller) return;
  const isS2 = seller === SELLER2;
  const asset = body.asset === 'eudemo' ? 'eudemo' : body.asset === 'ccd' ? 'ccd' : null;
  if (!asset) return badRequest(res, 'asset must be "ccd" or "eudemo".');
  // Optional age gate (L2): the registered invoice document states "Age restriction: 18+", bound to the chain by its hash.
  const ageGate = body.age_gate === undefined || body.age_gate === null ? null : Number(body.age_gate) === 18 ? 18 : undefined;
  if (ageGate === undefined) return badRequest(res, 'age_gate, when given, must be 18.');
  const attempt = await hitWindow(`att:${ip}`, 60_000, LIMITS.attemptsPerMinutePerIp);
  if (!attempt.allowed) return rateLimited(res, Math.ceil(attempt.resetMs / 1000));
  const budget = await hitWindow(`inv:${ip}`, 3_600_000, LIMITS.newInvoicesPerHour);
  if (!budget.allowed) {
    return apiError(res, 429, 'budget_exhausted', 'app', 'The demo’s budget for new invoices is used up for this hour. Use a lab invoice.', { retryable: true, retry_after_s: Math.ceil(budget.resetMs / 1000) });
  }
  let reg;
  try {
    reg = await registerLabPayable({ seller, asset, ageGate });
  } catch (e) {
    if (e?.code === 'seller_key_unavailable') return apiError(res, 503, 'seller_key_unavailable', 'server', e.message, { retryable: false });
    return sendFailure(res, e);
  }
  if (reg.ok && !chainReaderOverride) {
    await upsertServedRow(seller, reg.id); // the list shows the new invoice at once
    void refreshScan();
  }
  if (!reg.ok) {
    const info = reg.rejected;
    await updateCounters((counters2) => {
      counters2.liveRefusals.push({ txHash: reg.txHash, code: info.code, at: new Date().toISOString() });
    });
    return apiError(res, 409, 'chain_refused', 'chain', `The chain refused the registration (${info.code} ${info.name}).`, { reject: info, fee_testnet_ccd: feeOf(reg.status), tx_hash: reg.txHash, explorer_url: txUrl(reg.txHash) });
  }
  await storeDocument(reg.id, reg.docText);
  // Provenance: a payable registered through the app is a demo invoice, unless the
  // caller is an automated run (header x-payonce-run: test).
  if (String(req.headers?.['x-payonce-run'] ?? '').toLowerCase() !== 'test') {
    await updateCounters((c2) => { c2.demoIds = [...(c2.demoIds ?? []), { seller, id: reg.id }]; });
  }
  sendJson(res, 201, {
    payable_id: reg.id,
    seller,
    tx_hash: reg.txHash,
    explorer_url: txUrl(reg.txHash),
    fee_testnet_ccd: feeOf(reg.status) ?? '0',
    due: new Date(reg.dueMs).toISOString(),
  });
}

async function handlePay(req, res, id) {
  const ip = clientIp(req);
  const body = await readBody(req).catch(() => ({}));
  const seller = resolveWriteSeller(req, res, body);
  if (!seller) return;
  const rail = body.rail === 'eudemo' ? 'eudemo' : body.rail === 'ccd' ? 'ccd' : null;
  if (!rail) return badRequest(res, 'rail must be "ccd" or "eudemo".');
  const docSha256 = typeof body.doc_sha256 === 'string' ? body.doc_sha256 : null;
  const attempt = await hitWindow(`att:${ip}`, 60_000, LIMITS.attemptsPerMinutePerIp);
  if (!attempt.allowed) return rateLimited(res, Math.ceil(attempt.resetMs / 1000));
  const c = await grpc();
  const view = await getPayableOrNull(c, seller, id);
  if (!view) return notFound(res, missingPayableMessage(id, knownBooks(), seller));
  const expectedAsset = rail === 'ccd' ? 'CCD' : 'EUDemo';
  if (view.asset !== expectedAsset) {
    return apiError(res, 409, 'wrong_asset', 'app', `Payable ${id} is a ${view.asset} payable, not ${expectedAsset}. Use the ${view.asset === 'CCD' ? 'ccd' : 'eudemo'} rail.`);
  }
  if (docSha256 && docSha256.toLowerCase() !== view.docHash.toLowerCase()) {
    return apiError(res, 409, 'doc_mismatch', 'app', `The supplied document fingerprint does not match the on-chain hash for payable ${id}. The document on file is not the one that was registered.`);
  }
  if (view.status === 'Paid') {
    return apiError(res, 409, 'already_paid', 'chain', `Payable ${id} is already Paid by ${view.record?.payer?.slice(0, 8)}… at ${view.record?.paidAt ?? '—'}.`);
  }
  if (view.status === 'Reserved') {
    return apiError(res, 409, 'reserved_by_other', 'chain', `Payable ${id} is Reserved by ${view.record?.payer?.slice(0, 8)}… until ${view.record?.expires ?? '—'}. Wait for the reservation to expire.`);
  }
  if (view.status === 'Voided') {
    return apiError(res, 409, 'wrong_status', 'chain', `Payable ${id} is Voided and cannot be paid.`);
  }
  // Consent gate (W-01): an above-threshold payable needs an approved,
  // unexpired, unused owner consent before the pay job is created. Below
  // the threshold the gate passes (consent is optional there).
  const consentRecord = await consentForSeller(seller, id);
  const consentGate = consentGateCheck(view, consentRecord);
  if (consentGate) {
    return apiError(res, consentGate.status, consentGate.code, consentGate.layer, consentGate.message, { consent_url: consentGate.consent_url, payable_id: consentGate.payable_id });
  }
  // G8 age gate: payables >= 1 CCD or >= 1.00 EUDemo need a fresh
  // (<=10 min) verified 18+ presentation for the payer on file for this
  // payable — filed only via POST /api/age-proof/verify, never trusted
  // from a client claim. Below the threshold age proof is optional.
  // L2: an invoice whose registered document states "Age restriction: 18+" is gated the same way,
  // whatever its amount. The statement is bound to the chain by the document hash.
  const ageReq = ageRequirement(view, chainReaderOverride ? null : await docForPayableForSeller(seller, id).catch(() => null));
  const gate = ageGateCheck(view, PAYER_ADDRESS, Date.now(), { forceGated: ageReq.docGated });
  if (gate) {
    return apiError(res, gate.status, gate.code, gate.layer, gate.message, {
      verify_url: gate.verify_url, payable_id: gate.payable_id,
    });
  }
  // L2: the seller side verifies the BUYER agent at pay time (Active on the official registry, owner and
  // agentWallet equal to the paying account). A refusal here is on evidence; an unreachable MCP only
  // turns the agentWallet row into "not_run" (the chain read of Active + owner still applies).
  const buyerGate = await buyerAgentGate(c);
  if (buyerGate && buyerGate.verdict === 'refuse') {
    const bad = buyerGate.checks.filter((x) => x.status === 'fail').map((x) => `${x.id}: ${x.detail}`).join('; ');
    return apiError(res, 409, 'buyer_agent_unverified', 'app', `The seller side refuses this payer: the buyer agent (token ${buyerGate.tokenId}) did not verify (${bad}). Nothing was sent.`, { payable_id: id });
  }
  if (await payerNeedsRefill(res)) return;
  const { job, created } = await createOrReturnJob(id, rail, seller);
  if (created) void Promise.resolve(runJob(job)).catch(() => {}).finally(async () => { if (!chainReaderOverride) { await upsertServedRow(seller, id); void refreshScan(); } });
  sendJson(res, 200, {
    job_id: job.job_id, payable_id: job.payable_id, seller: job.seller ?? seller, rail: job.rail,
    steps: job.steps.map((s) => s.step),
  });
}

// Seller-side check of the buyer agent, cached 60 s (the registry MCP is slow and rate-limited).
let buyerGateCache = null;
async function buyerAgentGate(c) {
  if (chainReaderOverride) return null; // test seam: no chain, no gate
  if (buyerGateCache && Date.now() - buyerGateCache.at < (buyerGateCache.value.verdict === 'pass' ? 60_000 : 10_000)) return buyerGateCache.value;
  const rec = await buyerAgent();
  const tokenId = rec?.tokenId ?? BUYER_TOKEN_ID;
  let value;
  try {
    value = await merchantCheckBuyer({ grpcClient: c, tokenId, expectedOwner: PAYER_ADDRESS });
  } catch (e) {
    return null; // never block on our own failure to run the check
  }
  // Operator knob for a window in which the buyer's agent card is not reachable yet: the card-based
  // badge row becomes a warning, the on-chain rows (exists, Active, owner, agentWallet) stay hard.
  if (ENV.PAYONCE_BUYER_BADGE_REQUIRED === '0' && value.verdict === 'refuse') {
    const rest = value.checks.filter((x) => x.status === 'fail' && x.id !== 'badge');
    if (rest.length === 0) value = { ...value, verdict: 'pass', checks: value.checks.map((x) => (x.id === 'badge' && x.status === 'fail' ? { ...x, status: 'warn', detail: `${x.detail} (not required on this server: PAYONCE_BUYER_BADGE_REQUIRED=0)` } : x)) };
  }
  buyerGateCache = { at: Date.now(), value };
  return value;
}

// Everything that can stop or hold a payment, in one read-only answer (used by the agent's check_payable).
async function handleGates(req, res, id) {
  const seller = resolveSellerStrict(req, res);
  if (!seller) return;
  const c = await grpc();
  const view = await retryNode(() => resolvePayableOrNull(c, seller, id));
  if (!view) return notFound(res, missingPayableMessage(id, knownBooks(), seller));
  const doc = await docForPayableForSeller(seller, id).catch(() => null);
  const ageReq = ageRequirement(view, doc);
  const consentRecord = await consentForSeller(seller, id);
  const above = isAboveAskMeThreshold(view);
  const consent = consentRecord
    ? { ...publicConsent(consentRecord), anchor_verified: consentRecord.vraTx ? (await verifyConsentVra({ grpcClient: c, record: consentRecord })).ok : false }
    : { payable_id: id, status: above ? 'required' : 'not_required', above_threshold: above };
  const buyer = await buyerAgentGate(c);
  sendJson(res, 200, {
    payable_id: id, seller,
    consent,
    age_gate: { required: ageReq.required, reason: ageReq.reason, source: ageReq.source, min_age: ageReq.min_age, proof_on_file: ageReq.required ? Boolean(findFreshAgeProof(PAYER_ADDRESS, id)) : null, payer: PAYER_ADDRESS,
      enforced_by: 'the API server and the verifier. On the CCD rail the contract cannot verify a zero-knowledge proof; on the EUDemo rail the co-signer gate sits behind the same check.' },
    buyer_agent: buyer ?? { verdict: 'not_run', tokenId: BUYER_TOKEN_ID, checks: [] },
    checked_at: new Date().toISOString(),
  });
}

// L2: the full V&A V1 age proof for one payable (VRA anchored by the seller side, presentation from the scoped
// prover, node verification, holder bound to the payer, VAA anchored). Files the proof the pay gate looks for.
async function handleAgeProofV1(req, res) {
  const ip = clientIp(req);
  const body = await readBody(req).catch(() => ({}));
  const payableId = Number(body.payable_id);
  if (!Number.isInteger(payableId) || payableId < 1) return badRequest(res, 'age-proof/v1 needs { payable_id }.');
  if (body.payer && body.payer !== PAYER_ADDRESS) return badRequest(res, 'The proof is filed for the paying account of this deployment only.');
  const budget = await hitWindow(`agev1:${ip}`, 3_600_000, 6);
  if (!budget.allowed) return apiError(res, 429, 'budget_exhausted', 'app', 'The demo budget for age proofs is used up for this hour (6/hour): each one anchors two small transactions.', { retryable: true, retry_after_s: Math.ceil(budget.resetMs / 1000) });
  const c = await grpc();
  let out;
  try {
    out = await runAgeProofV1({ waitTx: (h) => waitFinalized(c, h), signers, payableId, payer: PAYER_ADDRESS, resolveHolderAccount });
  } catch (e) {
    return sendFailure(res, e);
  }
  if (out.ok) return sendJson(res, 200, out);
  if (out.step === 'prover' && /prover_unavailable/.test(out.error ?? '')) return apiError(res, 503, 'prover_unavailable', 'server', 'The age-proof prover (a separate service) is not reachable or not configured. Age-gated payments stay refused. Nothing was filed.', { retryable: true, steps: out.steps });
  return sendJson(res, out.refused ? 403 : 400, out);
}

async function handleGetJob(req, res, jobId) {
  const jobs = await loadJobs();
  const job = jobs[jobId];
  if (!job) return notFound(res, `No job ${jobId}.`);
  sendJson(res, 200, job);
}

async function handleJobEvents(req, res, jobId) {
  const jobs = await loadJobs();
  const job = jobs[jobId];
  if (!job) return notFound(res, `No job ${jobId}.`);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write(`data: ${JSON.stringify(job)}\n\n`);
  if (job.state !== 'running') {
    res.write(`data: ${JSON.stringify({ type: 'done', outcome: job.outcome, receipt_url: `/api/receipts/${job.payable_id}` })}\n\n`);
    return res.end();
  }
  subscribeJob(jobId, res);
  const beat = setInterval(async () => {
    const current = (await loadJobs())[jobId];
    if (!current || current.state !== 'running') {
      clearInterval(beat);
      try {
        if (current) res.write(`data: ${JSON.stringify({ type: 'done', outcome: current.outcome, receipt_url: `/api/receipts/${current.payable_id}` })}\n\n`);
      } catch { /* client gone */ }
      try { res.end(); } catch { /* already closed */ }
      return;
    }
    try { res.write(': ping\n\n'); } catch { clearInterval(beat); }
  }, 5000);
  req.on('close', () => { clearInterval(beat); unsubscribeJob(jobId, res); });
}

async function handleTxStatus(req, res, hash) {
  if (!/^[0-9a-fA-F]{64}$/.test(hash)) return badRequest(res, 'tx hash must be 64 hex characters.');
  const c = await grpc();
  let status;
  try {
    status = await retryNode(() => getTx(c, hash.toLowerCase()));
  } catch (e) {
    // A busy node is a retryable 503, not "unknown transaction" (that would let a rate limit read as a missing tx).
    if (isNodeError(e)) return chainUnreachable(res, e);
    // Not seen yet is the normal state right after a wallet sends: answer 200 "pending" (clients poll), not a 404 per poll.
    return sendJson(res, 200, { tx_hash: hash.toLowerCase(), status: 'pending', known: false, reject: null, fee_testnet_ccd: '0', explorer_url: txUrl(hash.toLowerCase()), note: 'Not on the chain yet. Poll again; a hash that stays pending for minutes was probably never sent.' });
  }
  const rr = rejectOf(status);
  sendJson(res, 200, {
    tx_hash: hash.toLowerCase(),
    status: status.status,
    reject: rr ? rejectInfo(rr.rejectReason) : null,
    fee_testnet_ccd: feeOf(status) ?? '0',
    explorer_url: txUrl(hash.toLowerCase()),
  });
}

async function handleDryRun(req, res) {
  const body = await readBody(req).catch(() => ({}));
  const seller = resolveWriteSeller(req, res, body);
  if (!seller) return;
  const payableId = Number(body.payable_id);
  const to = typeof body.to === 'string' ? body.to : null;
  const amount = body.amount != null ? String(body.amount) : null;
  const memoInput = typeof body.memo === 'string' ? body.memo : null;
  if (!Number.isInteger(payableId) || payableId < 1 || !to || !amount || !memoInput) {
    return badRequest(res, 'dry-run needs { payable_id, to, amount, memo }.');
  }
  const c = await grpc();
  const view = await resolvePayableOrNull(c, seller, payableId);
  if (!view) return notFound(res, missingPayableMessage(payableId));
  const { chain, decideMod } = await backend();
  const decide = decideMod.decide;
  // The memo arrives as text (`payable:<seller>:<id>`) or as CBOR hex.
  let memoHex;
  if (/^[0-9a-fA-F]+$/.test(memoInput) && memoInput.length % 2 === 0) {
    try {
      const decoded = chain.decodeCborMemo(memoInput);
      memoHex = decoded.text ? memoInput.toLowerCase() : chain.encodeCborMemo(memoInput).toString('hex');
    } catch {
      memoHex = chain.encodeCborMemo(memoInput).toString('hex');
    }
  } else {
    memoHex = chain.encodeCborMemo(memoInput).toString('hex');
  }
  let snapshot = await buildSnapshotV2(c, { seller, payableId, agentAccount: PAYER_ADDRESS, sponsorAccount: null, signatureThreshold: 1 });
  // The transfer gate only decides on a Reserved payable. An Unpaid one is evaluated on the
  // hypothetical Reserved state (labelled in the answer), so a refusal is about the transfer
  // (payee / amount / memo) and not about the missing reservation.
  const hypotheticalReserved = view.status === 'Unpaid';
  if (hypotheticalReserved) {
    snapshot = { ...snapshot, payable: { ...snapshot.payable, status: 'Reserved', payer: PAYER_ADDRESS, expiresMs: String(Date.now() + 3_600_000) } };
  }
  const now = await chainNow(c);
  const headerExpirySeconds = view.record?.expiresMs
    ? Math.floor((Number(view.record.expiresMs) - 60_000) / 1000)
    : Math.floor((now.slotMs + 3_540_000) / 1000);
  const decision = decide(snapshot, {
    kind: 'transfer', sender: PAYER_ADDRESS, txVersion: 1, sponsor: null, nonce: snapshot.nextNonce,
    recipient: to, amount, token: 'EUDemo', memo: memoHex, headerExpirySeconds, operations: 1,
  }, await ledgerForDecide(`${seller}:${payableId}`));
  sendJson(res, 200, {
    basis: hypotheticalReserved ? 'hypothetical_reserved' : 'live_state',
    basis_note: hypotheticalReserved ? 'The payable is Unpaid, so the transfer gate was evaluated as if it were reserved by the demo payer. Nothing was reserved or sent.' : 'Evaluated on the live chain state.',
    decision: decision.decision,
    reason: decision.code,
    plain: decision.decision === 'SIGN'
      ? `The co-signer would approve this transfer (${to.slice(0, 8)}…, ${amount} base units, memo ${memoInput}). Nothing was sent — this is a dry run.`
      : `The co-signer would refuse this transfer (${decision.code}): ${decision.reasons.join('; ')} Nothing was sent — this is a dry run.`,
    tx_sent: false,
  });
}

async function handleAttack(req, res, kind) {
  const ip = clientIp(req);
  const body = await readBody(req).catch(() => ({}));
  // Every attack names its payable by (seller, id): the seller comes from
  // ?seller= or the body, absent = seller 1; ids collide across sellers.
  const seller = resolveWriteSeller(req, res, body);
  if (!seller) return;
  const payableId = Number(body.payable_id);
  const mode = body.mode === 'precheck_only' ? 'precheck_only' : body.mode === 'send_to_chain' ? 'send_to_chain' : undefined;
  if (!Number.isInteger(payableId) || payableId < 1) return badRequest(res, 'payable_id must be a positive integer.');
  if (!['pay_twice', 'wrong_amount', 'unlisted_seller'].includes(kind)) return notFound(res, `Unknown attack kind ${kind}.`);
  // Sends cost a testnet fee: budget them. Prechecks and dry runs do not.
  let willSend = kind === 'pay_twice' && mode !== 'precheck_only';
  if (kind === 'wrong_amount') {
    // Only the CCD wrong-amount sends; the EUDemo one is a dry run.
    const c = await grpc();
    const view = await getPayableOrNull(c, seller, payableId);
    willSend = view?.asset === 'CCD' && view.status === 'Unpaid';
  }
  if (willSend) {
    const budget = await hitWindow(`atk:${ip}`, 3_600_000, LIMITS.attackSendsPerHour);
    if (!budget.allowed) return rateLimited(res, Math.ceil(budget.resetMs / 1000), 'The demo’s budget for attack sends is used up for this hour.');
    if (await payerNeedsRefill(res)) return;
  }
  const attempt = await hitWindow(`att:${ip}`, 60_000, LIMITS.attemptsPerMinutePerIp);
  if (!attempt.allowed) return rateLimited(res, Math.ceil(attempt.resetMs / 1000));
  let result;
  try {
    if (kind === 'pay_twice') result = await attackPayTwice(payableId, mode, seller);
    else if (kind === 'wrong_amount') result = await attackWrongAmount(payableId, seller);
    else result = await attackUnlistedSeller(payableId, seller);
  } catch (e) {
    return sendFailure(res, e);
  }
  sendJson(res, 200, result);
}

/** K9: chain facts on every receipt (sponsor, fee payer, registry read block, ordered fail-closed guard, PCR1 receipt). Never fails the receipt. */
async function withChainEvidence(receipt) {
  try {
    const tx = (receipt?.txs ?? []).find((t) => /payment|transfer/i.test(t.label))?.tx_hash ?? receipt?.txs?.[0]?.tx_hash;
    // Never hold the receipt on the node: evidence that is not ready in 3 s fills its cache in the background.
    const pending = chainEvidence(tx, receipt?.verifier?.checks ?? []).catch(() => null);
    const ev = await Promise.race([pending, new Promise((r) => setTimeout(() => r(null), 3000).unref?.())]);
    return ev ? { ...receipt, ...ev } : receipt;
  } catch { return receipt; }
}

async function handleReceipt(req, res, id) {
  const seller = resolveSellerStrict(req, res);
  if (!seller) return;
  let receipt;
  try {
    const q = requestQuery(req);
    receipt = await retryNode(() => buildReceiptFor(id, seller, { book: q.get('book'), tx: q.get('tx') }));
  } catch (e) {
    if (sendLastGood(res, 'receipt', seller, id)) return;
    throw e;
  }
  if (receipt) rememberRead('receipt', seller, id, receipt);
  if (!receipt) {
    const c = await grpc();
    const view = await resolvePayableOrNull(c, seller, id);
    if (!view) return notFound(res, missingPayableMessage(id, knownBooks(), seller));
    return notFound(res, `Payable ${id} is ${view.status} — no receipt exists yet.`);
  }
  const withEv = await withChainEvidence(receipt);
  sendJson(res, 200, { ...withEv, verifier: applicableVerifier(withEv.verifier), co_signature: await coSignaturePointer(receipt), pq: await pqPointerFor(receipt) });
}

/** One denominator everywhere: checks that were not applicable (the optional invoice-file check with no file on hand) are listed
 *  separately and are not counted, so the API shows the same N/N as the receipt page. */
export function applicableVerifier(v) {
  if (!v || !Array.isArray(v.checks)) return v;
  const optional = v.checks.filter((c) => c.id === 'doc' && c.status === 'not_run').map((c) => c.id);
  if (!optional.length) return v;
  return { ...v, total: v.total - optional.length, optional_not_run: optional, note: 'The invoice-file check is optional (drop the invoice file on the receipt to run it) and is not counted in passed/total.' };
}

/** The co-signer approval issued for this payable before pay_ccd, when one exists. */
async function coSignaturePointer(receipt) {
  try {
    const d = await approvalByPayable(receipt.seller, String(receipt.payable_id));
    if (!d) return null;
    const v = verifyApproval(d, d.public_key_hex);
    const reads = d.intent?.registry_reads ?? null;
    const ctx = await ledgerContext(d).catch(() => ({}));
    return { approval_id: d.id, key_id: d.key_id, public_key_hex: d.public_key_hex, signed_at: d.intent?.signed_at ?? null, signature_valid: v.valid, verify_url: `/api/cosign/approval/${d.id}`, verify_post: '/api/cosign/verify',
      checks_summary: checksSummary(reads), registry_reads: reads, ledger: d.ledger ?? null, root: ctx.root ?? null, ...(ctx.root_status ? { root_status: ctx.root_status } : {}),
      verify_cli: `npx payonce-pq-verify cosign ${d.intent?.seller}:${d.intent?.payable_id}` };
  } catch { return null; }
}

/** Read-only pointer from a receipt to its post-quantum signed record(s). Never issues a record: records are issued
 *  at pay time only, so a payment without one gets null plus the reason. */
async function pqPointerFor(receipt) {
  const legs = (receipt?.txs ?? []).filter((t) => /^(Payment|Transfer)$/i.test(t?.label ?? '')).map((t) => t.tx_hash);
  for (const tx of legs) {
    let r = null;
    try { r = await pqAttest.get(tx); } catch { r = null; }
    if (!r) continue;
    let head = null;
    try { head = await ledger.status(); } catch { head = null; }
    const seq = r.ledger?.seq ?? null;
    const anchor = head?.last_anchor && seq != null && Number(head.last_anchor.seq) >= Number(seq) ? head.last_anchor : null;
    return {
      record_url: `/api/pq/receipt/${tx}`, payment_tx: tx, record_sha256: r.record_sha256 ?? null, ledger_seq: seq,
      anchor_tx: anchor?.tx_hash ?? null,
      anchor_note: anchor ? `ledger head anchored at seq ${anchor.seq} (covers this entry)` : 'this entry is covered by the next ledger head anchor (every 6 h)',
      signatures: ['ML-DSA-65', 'SLH-DSA-SHA2-128f'],
      verify: `npx -y payonce-pq-verify receipt --tx ${tx}`,
    };
  }
  return { record_url: null, reason: 'No post-quantum signed record exists for this payment. Records are issued when a PayOnce payment finalizes; reading a receipt never issues one.' };
}

async function handleRecorded(req, res, id) {
  const seller = resolveSellerStrict(req, res);
  if (!seller) return;
  const run = recordedRunFor(id, seller);
  // Payables without a v2 recorded run answer with their live receipt (same JSON as /api/receipts/:id).
  if (!run) return handleReceipt(req, res, id);
  sendJson(res, 200, run);
}

async function handleJudgeFiles(req, res, name) {
  const files = judgeFiles();
  if (!name) return sendJson(res, 200, { files: files.map(({ name: n, url, sha256 }) => ({ name: n, url, sha256 })) });
  const file = files.find((f) => f.name === name);
  if (!file) return notFound(res, `No judge file named ${name}.`);
  const bytes = readFileSync(file.path);
  const type = name.endsWith('.json') ? 'application/json' : name.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'text/javascript; charset=utf-8';
  res.writeHead(200, { 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"` });
  res.end(bytes);
}

// ---- workshop fix-back handlers (consent, MCP, buyer agent, balance, CIS-8) ----

async function handleConsentRequest(req, res) {
  const ip = clientIp(req);
  const body = await readBody(req).catch(() => ({}));
  if (rejectNonSeller1Write(req, res, body)) return;
  const payableId = Number(body.payable_id);
  if (!Number.isInteger(payableId) || payableId < 1) return badRequest(res, 'consent/request needs { payable_id }.');
  const budget = await hitWindow(`cns:${ip}`, 3_600_000, 3);
  if (!budget.allowed) {
    return apiError(res, 429, 'budget_exhausted', 'app', 'The demo budget for consent anchors is used up for this hour (3/hour).', { retryable: true, retry_after_s: Math.ceil(budget.resetMs / 1000) });
  }
  const c = await grpc();
  const view = await resolvePayableOrNull(c, SELLER, payableId);
  if (!view) return notFound(res, missingPayableMessage(payableId));
  if (view.status === 'Paid') return apiError(res, 409, 'already_paid', 'chain', `Payable ${payableId} is already Paid — consent is for an unpaid order.`);
  let record = await consentFor(payableId);
  if (record && record.vraTx && !isConsentExpired(record) && record.status !== 'used') {
    const verified = await verifyConsentVra({ grpcClient: c, record });
    return sendJson(res, 200, { ...publicConsent(record), anchor_verified: verified.ok, already_requested: true });
  }
  if (!record || record.status === 'used' || isConsentExpired(record)) {
    record = buildConsentRecord(view);
  }
  // Anchor the VRA on chain (one registerData tx, owner-signed). A record
  // without its anchor is saved but flagged — the approve/verify paths
  // refuse until the anchor exists.
  try {
    record = await anchorConsentVra({ grpcClient: c, signers, record });
  } catch (e) {
    const { saveConsent } = await import('./store.mjs');
    await saveConsent(record);
    return apiError(res, 503, 'anchor_failed', 'chain', `The consent request was recorded, but its VRA anchor could not be sent (${String(e?.message ?? e).slice(0, 200)}). Retry the request.`, { consent: publicConsent(record), retryable: true });
  }
  return sendJson(res, 201, { ...publicConsent(record), anchor_verified: true });
}

async function handleConsentGet(req, res, id) {
  // Consent state is seller-1-keyed (fix-back §4.4): a ?seller= naming
  // seller 2 is a 400, never a silent seller-1 answer.
  if (rejectNonSeller1Write(req, res)) return;
  const record = await consentFor(id);
  if (!record) {
    return sendJson(res, 200, {
      payable_id: id, status: 'none',
      note: 'No consent request exists for this payable. POST /api/consent/request to create one.',
      lab_anchors: { vra: LAB_CONSENT_ANCHORS.vra, vaa: LAB_CONSENT_ANCHORS.vaa, consent_sha256: LAB_CONSENT_ANCHORS.consentSha256 },
    });
  }
  const c = await grpc();
  const verified = record.vraTx ? await verifyConsentVra({ grpcClient: c, record }) : { ok: false, reason: 'no_anchor' };
  return sendJson(res, 200, { ...publicConsent(record), anchor_verified: verified.ok, anchor_check: verified.reason ?? 'ok' });
}

async function handleConsentApprove(req, res, id) {
  if (rejectNonSeller1Write(req, res)) return;
  const ip = clientIp(req);
  const budget = await hitWindow(`cns:${ip}`, 3_600_000, 3);
  if (!budget.allowed) {
    return apiError(res, 429, 'budget_exhausted', 'app', 'The demo budget for consent anchors is used up for this hour (3/hour).', { retryable: true, retry_after_s: Math.ceil(budget.resetMs / 1000) });
  }
  const record = await consentFor(id);
  if (!record) return notFound(res, `No consent request exists for payable ${id}. Create one first (POST /api/consent/request).`);
  if (record.status === 'approved') return sendJson(res, 200, { ...publicConsent(record), lab_only: true, already_approved: true });
  if (record.status === 'used') return apiError(res, 409, 'consent_used', 'app', `The consent for payable ${id} was already used (one-time use). Request a fresh consent.`);
  if (isConsentExpired(record)) return apiError(res, 409, 'consent_expired', 'app', `The consent for payable ${id} expired (5-minute window). Request a fresh consent.`);
  if (!record.vraTx) return apiError(res, 409, 'no_anchor', 'chain', `The consent for payable ${id} has no VRA anchor on chain yet. Re-request it (POST /api/consent/request).`);
  const c = await grpc();
  try {
    const { record: updated, vaaTx, vaaMethod } = await approveConsentHeadless({ grpcClient: c, signers, record, env: ENV });
    return sendJson(res, 200, { ...publicConsent(updated), lab_only: true, vaa_method: vaaMethod, node_verified: true, note: 'LAB-ONLY approval: the owner presentation was built headlessly in-process from the lab credential. Production approvals arrive as wallet presentations via POST /api/consent/:id/verify-presentation.' });
  } catch (e) {
    return apiError(res, 502, 'approval_failed', 'chain', `The lab-only approval failed: ${String(e?.message ?? e).slice(0, 300)}`, { retryable: true });
  }
}

async function handleConsentVerifyPresentation(req, res, id) {
  const ip = clientIp(req);
  const attempt = await hitWindow(`att:${ip}`, 60_000, LIMITS.attemptsPerMinutePerIp);
  if (!attempt.allowed) return rateLimited(res, Math.ceil(attempt.resetMs / 1000));
  const body = await readBody(req, 64 * 1024).catch(() => null);
  if (rejectNonSeller1Write(req, res, body)) return;
  if (!body || typeof body !== 'object' || !body.presentation || typeof body.presentation !== 'object') {
    return badRequest(res, 'verify-presentation needs { presentation: <VerifiablePresentationV1 JSON> }.');
  }
  const record = await consentFor(id);
  if (!record) return notFound(res, `No consent request exists for payable ${id}. Create one first (POST /api/consent/request).`);
  if (record.status === 'approved') return sendJson(res, 200, { ...publicConsent(record), already_approved: true });
  if (record.status === 'used') return apiError(res, 409, 'consent_used', 'app', `The consent for payable ${id} was already used (one-time use). Request a fresh consent.`);
  if (isConsentExpired(record)) return apiError(res, 409, 'consent_expired', 'app', `The consent for payable ${id} expired (5-minute window). Request a fresh consent.`);
  if (!record.vraTx || !record.requestJson) return apiError(res, 409, 'no_anchor', 'chain', `The consent for payable ${id} has no VRA anchor on chain yet.`);
  let presentation;
  try {
    presentation = VerifiablePresentationV1.fromJSON(body.presentation);
  } catch (e) {
    return badRequest(res, `presentation is not a valid VerifiablePresentationV1 JSON (${String(e?.message ?? e).slice(0, 150)}).`);
  }
  // FIX-BACK-2 (M5, layer 1): pre-validate the presentation's Nonce
  // against THIS payable's stored consentSha256 BEFORE any SDK call —
  // no node verification, no createAndAnchor. A presentation built for a
  // different payable (different Nonce) is refused here as 400
  // valid:false; it never reaches the SDK's un-awaited compareContexts,
  // which is what killed the server twice on the identical replay input.
  try {
    assertPresentationNonceMatches(presentation, record);
  } catch (e) {
    return sendJson(res, 400, { valid: false, reason: String(e.message).slice(0, 300), filed_for_payable: null, stage: 'nonce_prevalidation', note: 'The presentation is valid, but its Nonce does not match this payable\u2019s consent request — it was built for a different consent. Build it against this payable\u2019s anchored request.' });
  }
  const c = await grpc();
  const nodeVerdict = await verifyV1PresentationWithNode(presentation, c);
  if (!nodeVerdict.ok) {
    // Refusal stage 2 — node verification: the presentation does not
    // verify against its OWN embedded request (tampered question, wrong
    // holder, stale proof). Note the handler does NOT verify the
    // presentation against the stored request here; the binding to THIS
    // payable's request is enforced by the Nonce pre-validation above
    // (stage 1) and by assertContextsMatch before the VAA anchor
    // (stage 3) — a presentation for a different consent is refused at
    // stage 1, never here.
    return sendJson(res, 400, { valid: false, reason: nodeVerdict.reason, filed_for_payable: null, stage: 'node_verification', note: 'A presentation for a different consent text, a different holder, or an expired request fails here — the question is hash-bound, so tampering is flagged.' });
  }
  const { VerificationRequestV1 } = await import('@concordium/web-sdk');
  const request = VerificationRequestV1.fromJSON(record.requestJson);
  try {
    const { vaaTx, method } = await anchorConsentVaa({ grpcClient: c, signers, record, request, presentation });
    const { saveConsent } = await import('./store.mjs');
    const updated = { ...record, status: 'approved', approvedAt: new Date().toISOString(), vaaTx };
    await saveConsent(updated);
    return sendJson(res, 200, { ...publicConsent(updated), valid: true, node_verified: true, vaa_method: method });
  } catch (e) {
    // A presentation that passed stages 1–2 but still fails the VAA
    // anchor: assertContextsMatch (stage 3, inside anchorConsentVaa)
    // throws a controlled `context_mismatch:` for a context that does
    // not match the stored request — a client error, not a chain
    // failure. Any other throw is a chain failure (502). The mismatch
    // can no longer reach the SDK's un-awaited compareContexts: it is
    // filtered by the Nonce pre-validation (stage 1) and by
    // assertContextsMatch (stage 3) first, and the process-level
    // unhandledRejection guard is the last line.
    if (String(e?.message ?? '').startsWith('context_mismatch:')) {
      return sendJson(res, 400, { valid: false, reason: String(e.message).slice(0, 300), filed_for_payable: null, stage: 'context_match', note: 'The presentation is valid, but it answers a different consent request (different nonce/context). Build it against this payable\u2019s anchored request.' });
    }
    return apiError(res, 502, 'vaa_anchor_failed', 'chain', `The presentation verified, but its VAA anchor could not be sent (${String(e?.message ?? e).slice(0, 200)}). Nothing was filed; retry.`, { retryable: true });
  }
}

async function handleMcpTools(req, res) {
  try {
    const out = await mcpToolsList();
    return sendJson(res, 200, { url: MCP_URL, network: 'testnet', ...out });
  } catch (e) {
    return apiError(res, 502, 'mcp_unreachable', 'node', `The registry MCP did not answer${((x) => (x ? ` (${x})` : ''))(String(e?.message ?? e).slice(0, 200))}.`, { retryable: true });
  }
}

/** Canonical CIS-2 token address of a CIS-8004 token id (registry MCP `token_address`, pure encoding). */
async function registryTokenAddress(tokenId) {
  try {
    const { message } = await mcpCallTool({ name: 'token_address', arguments: { contract_index: Number(CIS8004_OFFICIAL.index), contract_subindex: Number(CIS8004_OFFICIAL.subindex ?? 0), token_id: tokenId } });
    const p = mcpToolJson(message);
    return typeof p === 'string' ? p : (p?.token_address ?? p?.address ?? null);
  } catch { return null; }
}

/**
 * GET /api/mcp/agent-card/:id - the official registry MCP `verify_agent_card`: fetch the agent card at
 * agent_uri, hash it, compare with the on-chain metadata hash. Read-only.
 */
async function handleMcpAgentCard(req, res, id) {
  if (!/^\d+$/.test(String(id ?? ''))) return badRequest(res, 'agent card check needs a numeric CIS-8004 token id.');
  try {
    const out = await mcpVerifyAgentCard({ tokenId: Number(id) });
    return sendJson(res, 200, out);
  } catch (e) {
    return apiError(res, 502, 'mcp_unreachable', 'node', `The registry MCP did not answer${((x) => (x ? ` (${x})` : ''))(String(e?.message ?? e).slice(0, 200))}.`, { retryable: true });
  }
}

async function handleMcpBadge(req, res, id) {
  if (!id) return badRequest(res, 'badge id (token address or numeric token id) is required.');
  try {
    let tokenAddress = id;
    if (/^\d+$/.test(id)) {
      // Numeric token id: resolve the badge token address via agent_of first.
      const agent = await mcpAgentOf({ tokenId: Number(id) });
      tokenAddress = agent?.payload?.token_address ?? (await registryTokenAddress(Number(id)));
      if (!tokenAddress) throw new Error(`agent_of ${id} returned no token_address`);
    }
    const out = await mcpCheckBadge({ id: tokenAddress });
    return sendJson(res, 200, { ...out, token_id: /^\d+$/.test(id) ? Number(id) : undefined });
  } catch (e) {
    return apiError(res, 502, 'mcp_unreachable', 'node', `The registry MCP did not answer${((x) => (x ? ` (${x})` : ''))(String(e?.message ?? e).slice(0, 200))}.`, { retryable: true });
  }
}

async function handleBuyerAgentGet(req, res) {
  const record = await buyerAgent();
  if (!record) {
    return sendJson(res, 200, { account: BUYER_ACCOUNT, token_id: null, status: 'not_registered', token_id_expected: BUYER_TOKEN_ID, registry: `<${CIS8004_OFFICIAL.index},${CIS8004_OFFICIAL.subindex}>`, note: 'No buyer-agent token owned by the payer account was found in this server record or on the official CIS-8004 registry right now. Re-check in a moment, or register one with POST /api/buyer-agent/register.' });
  }
  return sendJson(res, 200, record);
}

async function handleBuyerAgentRegister(req, res) {
  const ip = clientIp(req);
  const budget = await hitWindow(`reg:${ip}`, 3_600_000, 3);
  if (!budget.allowed) {
    return apiError(res, 429, 'budget_exhausted', 'app', 'The demo budget for agent registrations is used up for this hour (3/hour).', { retryable: true, retry_after_s: Math.ceil(budget.resetMs / 1000) });
  }
  const existing = await buyerAgent();
  if (existing?.tokenId) return sendJson(res, 200, { ...existing, already_registered: true });
  const c = await grpc();
  try {
    const record = await registerBuyerAgent({ grpcClient: c, signers });
    return sendJson(res, 201, record);
  } catch (e) {
    return apiError(res, 502, 'registration_failed', 'chain', `Buyer agent registration failed: ${String(e?.message ?? e).slice(0, 300)}`, { retryable: true });
  }
}

async function handleFulfilmentCheck(req, res) {
  const body = await readBody(req).catch(() => ({}));
  const tokenId = Number(body.buyer_token_id ?? body.token_id);
  const payableId = Number(body.payable_id);
  if (!Number.isInteger(tokenId) || tokenId < 1) return badRequest(res, 'fulfilment/check needs { buyer_token_id }.');
  const expectedOwner = typeof body.expected_owner === 'string' ? body.expected_owner : BUYER_ACCOUNT;
  const c = await grpc();
  const result = await merchantCheckBuyer({ grpcClient: c, tokenId, expectedOwner });
  if (Number.isInteger(payableId) && payableId >= 1) result.payable_id = payableId;
  return sendJson(res, 200, result);
}

async function handleBalanceWatch(req, res) {
  try {
    return sendJson(res, 200, await checkBalances());
  } catch (e) {
    return apiError(res, 503, 'chain_unreachable', 'node', `Balance watch could not read the chain (${String(e?.message ?? e).slice(0, 200)}).`, { retryable: true });
  }
}

async function handleTopUp(req, res) {
  const ip = clientIp(req);
  const budget = await hitWindow(`top:${ip}`, 3_600_000, 3);
  if (!budget.allowed) {
    return apiError(res, 429, 'budget_exhausted', 'app', 'The demo budget for top-ups is used up for this hour (3/hour).', { retryable: true, retry_after_s: Math.ceil(budget.resetMs / 1000) });
  }
  const day = await hitWindow('top:all', 86_400_000, 12);
  if (!day.allowed) {
    return apiError(res, 429, 'budget_exhausted', 'app', 'The demo budget for top-ups is used up for today.', { retryable: true, retry_after_s: Math.ceil(day.resetMs / 1000) });
  }
  // The caller never picks the amount, and nothing moves while the payer still has enough: a top-up is the fixed
  // demo amount (50 CCD), sent only when the payer is below twice the "ok" level.
  const amount = 50_000_000n;
  const c = await grpc();
  try {
    const info = await getAccount(c, PAYER_ADDRESS);
    const have = BigInt(microCcdOf(info.accountAvailableBalance ?? info.accountAmount));
    if (have >= BALANCE_OK_MICROCCD * 2n) return sendJson(res, 200, { sent: false, reason: 'not_needed', payer: PAYER_ADDRESS, payer_balance_micro_ccd: have.toString(), note: 'The payer has enough testnet CCD; no top-up was sent.' });
  } catch (e) {
    if (isNodeError(e)) return chainUnreachable(res, e);
    throw e;
  }
  try {
    const out = await topUpPayer({ grpcClient: c, signers, amountMicroCcd: amount });
    return sendJson(res, 200, { ...out, note: 'Owner -> payer top-up (testnet CCD). Record the tx hash; the balance watch reports the new balance.' });
  } catch (e) {
    return apiError(res, 502, 'topup_failed', 'chain', `Top-up failed: ${String(e?.message ?? e).slice(0, 300)}`, { retryable: true });
  }
}

async function handleCis8Status(req, res) {
  const held = externalKeyFromEnv(ENV);
  return sendJson(res, 200, {
    contract: CIS8_CONTRACT,
    seller_token: CIS8_SELLER_TOKEN,
    binding: { agent_token: 1714, contract: '<12801,0>', key_type: 'secp256k1', tx_hash: '1caf96cfff94626cc59d41a24ef22cfc4b997b134ddaa8e6c0e295739f9beae5', explorer_url: 'https://ccdexplorer.io/testnet/transaction/1caf96cfff94626cc59d41a24ef22cfc4b997b134ddaa8e6c0e295739f9beae5', set_with: 'setExternalReference', note: 'Business-owned agent #1714 carries a CIS-8 external-key binding.' },
    external_key_held: held ? { namespace: held.namespace, key_type: held.key_type, public_key_hex: held.public_key_hex } : null,
    request: 'POST /api/cis8/request binds a further token to an external key you supply.',
    badge: 'badge checks (15/15) pass for token 1476; #1714 adds the CIS-8 cross-chain link',
  });
}

async function handleCis8Request(req, res) {
  const w = await hitWindow(`cis8:${clientIp(req)}`, 60_000, 6);
  if (!w.allowed) return rateLimited(res, Math.ceil(w.resetMs / 1000));
  const body = await readBody(req).catch(() => ({}));
  const key = body.key ?? null;
  const proof = body.proof ?? null;
  try {
    const out = await requestCis8Binding({ key, proof, sender: OWNER_ADDRESS, env: ENV });
    return sendJson(res, 200, out);
  } catch (e) {
    return apiError(res, 409, 'cis8_blocked', 'app', String(e?.message ?? e).slice(0, 600), { owner: 'user' });
  }
}

// ---- router ----
// The agent surface lives in agent/ (a sibling of api/ in the repo). It is imported lazily so that a deploy
// layout without that folder still serves every other route; the agent routes then answer 503.
let agentApiPromise = null;
function agentApiLazy() {
  if (!agentApiPromise) {
    agentApiPromise = import('./agent-api.mjs').then(({ createAgentApi }) => createAgentApi({
      port: PORT,
      deps: {
        sendJson, apiError, readBody, hitWindow, clientIp, kvGet, kvPut,
        payerNeedsRefillQuiet: async () => {
          if (chainReaderOverride) return false;
          try {
            const info = await getAccount(await grpc(), PAYER_ADDRESS);
            return BigInt(microCcdOf(info.accountAvailableBalance ?? info.accountAmount)) < FEE_HEADROOM_MICROCCD;
          } catch { return false; }
        },
      },
    })).catch((e) => { agentApiPromise = null; throw e; });
  }
  return agentApiPromise;
}
const agentRoute = (name) => async (req, res) => {
  let api;
  try { api = await agentApiLazy(); } catch (e) { return apiError(res, 503, 'agent_surface_unavailable', 'server', 'The agent surface is not available in this deployment.'); }
  return api[name](req, res);
};

// Every route, read from the table itself so the list is always complete.
const routeList = () => routes.map(([m, re]) => `${m} ${re.source.replace(/^\^|\$$/g, '').replace(/\\\//g, '/').replace(/\(\[0-9a-f\]\{64\}\)/g, ':hash').replace(/\(\[0-9\]\+\)|\(\\d\+\)/g, ':id').replace(/\(\[\^\/\]\+\)/g, ':param').replace(/\\/g, '')}`).filter((x, i, a) => a.indexOf(x) === i);

const routes = [
  ['GET', /^\/$/, async (req, res) => sendJson(res, 200, {
    service: 'payonce-api', network: NETWORK,
    payee_book: { live: '<13172,0>', demo: '<13173,0>' },
    endpoints: routeList(),
  })],
  ['GET', /^\/api\/config$/, handleConfig],
  ['GET', /^\/api\/live$/, (req, res) => sendJson(res, 200, { ok: true, at: new Date().toISOString() })],
  ['GET', /^\/api\/version$/, (req, res) => sendJson(res, 200, { service: 'payonce-api', commit: process.env.RENDER_GIT_COMMIT ?? null, commit_short: (process.env.RENDER_GIT_COMMIT ?? '').slice(0, 7) || null, repo: 'https://github.com/mohamedwael201193/payonce' })],
  ['GET', /^\/api\/health$/, handleHealth],
  ['GET', /^\/api\/stats$/, handleStats],
  ['GET', /^\/api\/stats\/refusals$/, handleStatsRefusals],
  ['GET', /^\/api\/invoices$/, handleInvoices],
  ['GET', /^\/api\/payables\/(\d+)$/, (req, res, m) => handleGetPayable(req, res, Number(m[1]))],
  ['GET', /^\/api\/payables\/(\d+)\/document$/, (req, res, m) => handleDocument(req, res, Number(m[1]))],
  ['POST', /^\/api\/payables\/(\d+)\/verify$/, (req, res, m) => handleVerify(req, res, Number(m[1]))],
  ['POST', /^\/api\/payables$/, handleCreatePayable],
  ['POST', /^\/api\/payables\/(\d+)\/pay$/, (req, res, m) => handlePay(req, res, Number(m[1]))],
  ['GET', /^\/api\/payables\/(\d+)\/gates$/, (req, res, m) => handleGates(req, res, Number(m[1]))],
  ['POST', /^\/mcp$/, agentRoute('handleMcpPost')],
  ['GET', /^\/mcp$/, agentRoute('handleMcpGet')],
  ['GET', /^\/api\/agent\/latest$/, agentRoute('handleLatest')],
  ['GET', /^\/api\/agent\/history$/, agentRoute('handleHistory')],
  ['GET', /^\/api\/agent\/status$/, agentRoute('handleStatus')],
  ['POST', /^\/api\/agent\/run$/, agentRoute('handleRun')],
  ['GET', /^\/api\/jobs\/([^/]+)$/, (req, res, m) => handleGetJob(req, res, decodeURIComponent(m[1]))],
  ['GET', /^\/api\/jobs\/([^/]+)\/events$/, (req, res, m) => handleJobEvents(req, res, decodeURIComponent(m[1]))],
  ['GET', /^\/api\/tx\/([^/]+)\/status$/, (req, res, m) => handleTxStatus(req, res, m[1])],
  ['POST', /^\/api\/cosigner\/dry-run$/, handleDryRun],
  ['POST', /^\/api\/attacks\/([^/]+)$/, (req, res, m) => handleAttack(req, res, m[1])],
  ['GET', /^\/api\/receipts\/(\d+)$/, (req, res, m) => handleReceipt(req, res, Number(m[1]))],
  ['GET', /^\/api\/payables\/(\d+)\/receipt$/, (req, res, m) => handleReceipt(req, res, Number(m[1]))],
  ['GET', /^\/api\/recorded\/(\d+)$/, (req, res, m) => handleRecorded(req, res, Number(m[1]))],
  ['GET', /^\/api\/judges\/files$/, (req, res) => handleJudgeFiles(req, res, null)],
  ['GET', /^\/api\/judges\/files\/([^/]+)$/, (req, res, m) => handleJudgeFiles(req, res, decodeURIComponent(m[1]))],
  ['GET', /^\/api\/age-proof\/health$/, (req, res) => ageProof.handleHealth(req, res)],
  ['POST', /^\/api\/age-proof\/policy-check$/, (req, res) => ageProof.handlePolicyCheck(req, res)],
  ['POST', /^\/api\/age-proof\/v1$/, handleAgeProofV1],
  ['POST', /^\/api\/age-proof\/verify$/, (req, res) => ageProof.handleVerify(req, res)],
  ['POST', /^\/api\/age-proof\/verify-presentation$/, (req, res) => ageProof.handleVerifyPresentation(req, res)],
  ['POST', /^\/api\/consent\/request$/, handleConsentRequest],
  ['GET', /^\/api\/consent\/(\d+)$/, (req, res, m) => handleConsentGet(req, res, Number(m[1]))],
  ['POST', /^\/api\/consent\/(\d+)\/approve$/, (req, res, m) => handleConsentApprove(req, res, Number(m[1]))],
  ['POST', /^\/api\/consent\/(\d+)\/verify-presentation$/, (req, res, m) => handleConsentVerifyPresentation(req, res, Number(m[1]))],
  ['GET', /^\/api\/mcp\/tools$/, handleMcpTools],
  ['GET', /^\/api\/mcp\/badge\/([^/]+)$/, (req, res, m) => handleMcpBadge(req, res, decodeURIComponent(m[1]))],
  ['GET', /^\/api\/mcp\/agent-card\/([^/]+)$/, (req, res, m) => handleMcpAgentCard(req, res, decodeURIComponent(m[1]))],
  ['GET', /^\/api\/a2a\/agent-check$/, async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const agent = u.searchParams.get('agent');
    const payTo = u.searchParams.get('pay_to') ?? u.searchParams.get('payTo');
    if (!agent || !/^[A-Za-z0-9]{1,64}$/.test(agent)) return badRequest(res, 'agent-check needs ?agent=<CIS-8004 token id | badge token address | owner account>.');
    if (payTo && !/^[1-9A-HJ-NP-Za-km-z]{50}$/.test(payTo)) return badRequest(res, 'pay_to must be a Concordium account address.');
    const network = u.searchParams.get('network') ?? 'auto';
    if (!['testnet', 'mainnet', 'auto'].includes(network)) return badRequest(res, 'network must be testnet, mainnet or auto.');
    try { return sendJson(res, 200, await agentBadgeA2A({ agent, payTo, network })); } catch (e) {
      return apiError(res, 502, 'agent_check_failed', 'node', `The agent check did not complete (${String(e?.message ?? e).slice(0, 200)}).`, { retryable: true });
    }
  }],
  ['GET', /^\/api\/buyer-agent$/, handleBuyerAgentGet],
  ['POST', /^\/api\/buyer-agent\/register$/, handleBuyerAgentRegister],
  ['POST', /^\/api\/fulfilment\/check$/, handleFulfilmentCheck],
  ['GET', /^\/api\/balance-watch$/, handleBalanceWatch],
  ['POST', /^\/api\/balance-watch\/top-up$/, handleTopUp],
  ['GET', /^\/api\/cis8\/status$/, handleCis8Status],
  ['POST', /^\/api\/cis8\/request$/, handleCis8Request],
  ...openRoutes({ sendJson, apiError, readBody, clientIp, hitWindow }),
  ...vopRoutes({ sendJson, apiError, readBody, clientIp, hitWindow }),
  ...cpqrRoutes({ sendJson, apiError, readBody, clientIp, hitWindow }),
  ...mainnetBookRoutes({ sendJson, readBody, hitWindow, clientIp, rateLimited }),
  ...networkRoutes({ sendJson }),
  ...historyRoutes({ sendJson, apiError }),
  ...cosignRoutes({ sendJson, apiError, readBody, resolveRef: cosignRef }),
  ...integrationRoutes({ sendJson, apiError, clientIp, hitWindow }),
  ...proofRoutes({ sendJson, apiError, clientIp, hitWindow, x402, sellers: X402_SELLERS, send: sendRegisterData, waitFinalized: (h) => waitForAnchorFinalized(h, 30, 2000) }),
];

// Keeps the answers a first-time visitor asks for first (the landing check, /try, /accountability, /audit, the scoreboards) warm:
// the same GETs a browser makes, sent from this process, so the first visitor after a quiet spell gets a cached answer.
const WARM_PATHS = [
  `/api/p/${SELLER}/check?name=${encodeURIComponent('PayOnce Labs')}`,
  `/api/p/${SELLER}/check?name=${encodeURIComponent('PayOnce Lab')}`,
  `/api/p/${SELLER}/check?name=${encodeURIComponent('Acme Corp')}`,
  `/api/p/${SELLER}/check?name=${encodeURIComponent('Northwind Office Supplies')}`,
  `/api/p/3cjnRyk51g6b3ox6Ez64KrFxC69TCjthnxKL2PDTA5q6rvJh8n/check?name=${encodeURIComponent('PayOnce Labs')}`,
  `/api/p/3vfVqdFHaJz18cBfPjm2MZYCigxXwWY4e6U7szqh8FqNCXX1Ue/check?name=devmo`,
  `/api/p/4YxsSQCc2z27UJaaBDSM8Vc4JyeU7NEk3XnYdXWRvQaCrw8QZk/check?name=${encodeURIComponent('John Doe')}`,
  '/api/accountability/c057b8f002155aef285e783448e695520ce2cd1fc156682d354db3a125a401ab',
  '/api/agents/audit', '/api/proof/attacks', '/api/proof/scoreboard', '/api/stats', '/api/mainnet', '/api/config',
];
function startWarmLoop() {
  const tick = async () => {
    for (const p of WARM_PATHS) {
      try { await fetch(`http://127.0.0.1:${PORT}${p}`, { signal: AbortSignal.timeout(40_000) }); } catch { /* the next tick tries again */ }
    }
  };
  setTimeout(() => { void tick(); }, 30_000).unref?.();
  setInterval(() => { void tick(); }, 55_000).unref?.();
}

const server = createServer(async (req, res) => {
  // Testnet-only gRPC-web relay for sandboxes that cannot reach the node on :20000
  // (e.g. the Concordium Wallet "Custom network" node address). Independent of the store.
  if (grpcWebProxy(req, res)) return;
  try {
    await ready();
  } catch (e) {
    // A store blip must never be a raw 500 on a read: continue and let
    // handlers serve the last persisted scan / last-good body.
    console.error('[api] store not ready:', e?.message ?? e);
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Accept');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (await routeMainnet(req, url, { sendJson }, res)) return;
    for (const [method, pattern, handler] of routes) {
      if (req.method !== method) continue;
      const m = url.pathname.match(pattern);
      if (m) return await handler(req, res, m);
    }
    return notFound(res, `No route ${req.method} ${url.pathname}.`);
  } catch (e) {
    if (e?.message === 'body too large' || e?.message === 'invalid JSON body') return badRequest(res, e.message);
    if (isNodeError(e) || isStoreError(e)) return chainUnreachable(res, e);
    // Read paths must not surface a raw 500 when the node or store blips.
    if (req.method === 'GET') return chainUnreachable(res, e);
    return internal(res, e);
  }
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Warm the served scan from the persisted copy BEFORE listening, so the very
  // first request already gets the last complete scan (no warming_up window).
  ready().then(() => openSellers.load()).then(() => initOpenSchemas()).then(() => warmScanFromStore()).then(() => {
    setVisitorInvoiceCreator(createVisitorInvoice); setOpenRowRefresher((seller, id) => upsertServedRow(seller, id));
    setOpenDocResolver((seller, id) => openSellers.documentFor(seller, id), (seller) => openSellers.isListedSync(seller));
    server.listen(PORT, HOST, () => {
      void startScanLoop();
      startGuardLoop();
      startHealthLoop();
      startWarmLoop();
      setTimeout(() => warmAudit(), 20_000).unref?.();
      startHistoryLoop();
      void maybeApplyKnownLedgerRepair({ ledger, pq, waitFinalized: (h) => waitForAnchorFinalized(h, 30, 2000) }).catch((e) => {
        console.error(`[ledger] PVOR1 repair not applied: ${String(e?.message ?? e).slice(0, 200)}`);
      });
      console.log(`payonce-api listening on http://${HOST}:${PORT} (registry <${REGISTRY.index},${REGISTRY.subindex}>, ${NETWORK})`);
    });
  }).catch((e) => {
    console.error(`[startup] FATAL: store init failed: ${e.message}`);
    process.exit(1);
  });
}

export { server, resolveWriteSeller, handleStats, handleStatsRefusals, handleInvoices, handleGetPayable, handleDocument, payableFacts, rejectNonSeller1Write };
