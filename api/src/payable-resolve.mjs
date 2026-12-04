// Resolve a payable across every known book: the v2 registry <13150,0> and the
// v3 books <13172,0> / <13173,0> (plus any PAYONCE_EXTRA_BOOKS). A wallet
// payment lives on the book it was paid on; a lookup that only reads v2
// misses it. Optional ?book= or ?tx= prefers that book first.
import { REGISTRY } from './config.mjs';
import { getPayableOrNull, getTx } from './chain-v2.mjs';
import { V3, DEMO_V3, bookAt, v3Label, getPayableV3 } from './vop-chain.mjs';

export function knownBooks() {
  const books = [
    { kind: 'v2', index: BigInt(REGISTRY.index), subindex: BigInt(REGISTRY.subindex), name: REGISTRY.name, label: `<${REGISTRY.index},${REGISTRY.subindex}>` },
    { kind: 'v3', index: V3.index, subindex: V3.subindex, name: V3.name, moduleRef: V3.moduleRef, label: v3Label(V3) },
    { kind: 'v3', index: DEMO_V3.index, subindex: DEMO_V3.subindex, name: DEMO_V3.name, moduleRef: DEMO_V3.moduleRef, label: v3Label(DEMO_V3) },
  ];
  const extra = String(process.env.PAYONCE_EXTRA_BOOKS ?? '').trim();
  for (const part of extra.split(/[;\s]+/).filter(Boolean)) {
    const [i, s] = part.split(',').map((x) => x.trim());
    const index = BigInt(i);
    const subindex = BigInt(s || 0);
    const label = `<${index},${subindex}>`;
    if (books.some((b) => b.label === label)) continue;
    books.push({ kind: 'v3', ...bookAt(index, subindex), label });
  }
  return books;
}

export function bookLabels(books = knownBooks()) {
  return books.map((b) => b.label);
}

export function parseBookParam(raw) {
  if (raw == null || raw === '') return null;
  const s = String(raw).trim();
  const m = s.match(/^<?\s*(\d+)\s*,\s*(\d+)\s*>?$/);
  if (m) return { index: BigInt(m[1]), subindex: BigInt(m[2]) };
  if (/^\d+$/.test(s)) return { index: BigInt(s), subindex: 0n };
  return null;
}

export function bookFromTxSummary(summary) {
  const events = summary?.summary?.events ?? summary?.events ?? [];
  for (const e of events) {
    if (e?.tag !== 'Updated' || e.address?.index == null) continue;
    const receive = String(e.receiveName ?? '');
    if (!/pay_ccd|register_payable|confirm_plt|reserve_plt|pay_plt/.test(receive)) continue;
    return {
      index: BigInt(e.address.index),
      subindex: BigInt(e.address.subindex ?? 0),
      name: receive.includes('.') ? receive.split('.')[0] : undefined,
    };
  }
  return null;
}

function isoMs(ms) {
  const n = Number(ms);
  return Number.isFinite(n) ? new Date(n).toISOString() : null;
}

/** Map a v3 get_payable row onto the v2 view shape used by payableFacts / receipts. */
export function v3ToView(p, book) {
  if (!p) return null;
  const st = p.status ?? {};
  const status = st.tag;
  let record = null;
  if (status === 'Reserved') {
    record = {
      payer: st.payer,
      reservedAtMs: String(st.reserved_at_ms),
      reservedAt: isoMs(st.reserved_at_ms),
      expiresMs: String(st.expires_ms),
      expires: isoMs(st.expires_ms),
    };
  } else if (status === 'Paid') {
    record = {
      payer: st.payer,
      reservationExpiresMs: st.reservation_expires_ms == null ? null : String(st.reservation_expires_ms),
      reservationExpires: st.reservation_expires_ms == null ? null : isoMs(st.reservation_expires_ms),
      paidAtMs: String(st.paid_at_ms),
      paidAt: isoMs(st.paid_at_ms),
      txHash: st.tx_hash ?? null,
    };
  } else if (status === 'Voided') {
    record = { voidedAtMs: String(st.at_ms), voidedAt: isoMs(st.at_ms) };
  }
  const dueMs = String(p.due_ms);
  return {
    seller: p.seller,
    id: Number(p.payable_id),
    payee: p.payee,
    amount: String(p.amount),
    asset: p.asset,
    dueMs,
    due: isoMs(p.due_ms),
    docHash: p.doc_hash,
    agentToken: String(p.agent_token),
    expectedPayer: p.expected_payer ?? null,
    legalRef: p.legal_ref ?? null,
    payeeVersion: p.payee_version,
    status,
    record,
    book: v3Label(book),
    book_index: String(book.index),
    book_subindex: String(book.subindex),
    registry_name: book.name,
  };
}

function tagV2(view, book) {
  if (!view) return null;
  if (view.book) return view;
  return {
    ...view,
    book: book.label,
    book_index: String(book.index),
    book_subindex: String(book.subindex),
    registry_name: book.name,
  };
}

function sameBook(a, b) {
  return a && b && BigInt(a.index) === BigInt(b.index) && BigInt(a.subindex) === BigInt(b.subindex ?? 0);
}

function orderBooks(prefer) {
  const all = knownBooks();
  if (!prefer) return all;
  const hit = all.find((b) => sameBook(b, prefer));
  const first = hit ?? { kind: 'v3', ...bookAt(prefer.index, prefer.subindex ?? 0), label: `<${prefer.index},${prefer.subindex ?? 0}>` };
  return [first, ...all.filter((b) => b.label !== first.label)];
}

export async function getPayableV3OrNull(c, seller, id, book) {
  try {
    const p = await getPayableV3(c, seller, id, book);
    return v3ToView(p, book);
  } catch (e) {
    const msg = String(e?.message ?? e);
    if (/None|too short|invoke failed|not found|no return/i.test(msg)) return null;
    throw e;
  }
}

async function readOnBook(c, seller, id, book, deps) {
  if (book.kind === 'v2') {
    const view = await deps.getV2(c, seller, id);
    return tagV2(view, book);
  }
  return deps.getV3(c, seller, id, book);
}

/**
 * Look up (seller, id) on every known book. Prefer a book from ?book= or from
 * a payment tx when given. Returns the view (with book / registry_name) or null.
 */
export async function resolvePayableOrNull(c, seller, id, opts = {}, deps = {}) {
  const io = {
    getV2: deps.getV2 ?? ((client, s, n) => getPayableOrNull(client, s, n)),
    getV3: deps.getV3 ?? ((client, s, n, book) => getPayableV3OrNull(client, s, n, book)),
    readTx: deps.readTx ?? (async (client, hash) => getTx(client, hash)),
  };
  let prefer = opts.book ? parseBookParam(opts.book) : null;
  if (!prefer && opts.tx && /^[0-9a-f]{64}$/i.test(String(opts.tx))) {
    try {
      const summary = await io.readTx(c, String(opts.tx).toLowerCase());
      prefer = bookFromTxSummary(summary);
    } catch { /* try every book */ }
  }
  let lastErr = null;
  for (const book of orderBooks(prefer)) {
    try {
      const view = await readOnBook(c, seller, id, book, io);
      if (view) return view;
    } catch (e) {
      lastErr = e;
      const msg = String(e?.message ?? e);
      if (/429|Too Many Requests|RESOURCE_EXHAUSTED|unavailable|ECONN|timeout|busy|rate.?limit/i.test(msg)) throw e;
    }
  }
  // A failed read on one book is not "payable missing". Surface the error so
  // the handler can retry or return 503, never a false 404.
  if (lastErr) throw lastErr;
  return null;
}


/** True when a transaction is the CCD payment of this payable on its book. */
export function paymentTxMatches(summary, view) {
  if (!view) return false;
  const events = summary?.summary?.events ?? summary?.events ?? [];
  const bookIndex = BigInt(view.book_index ?? 0);
  const bookSub = BigInt(view.book_subindex ?? 0);
  const idLe = Buffer.alloc(8);
  try { idLe.writeBigUInt64LE(BigInt(view.id)); } catch { return false; }
  let payCcd = false;
  let idInLog = false;
  let transferred = false;
  for (const e of events) {
    const idx = e?.address?.index != null ? BigInt(e.address.index) : null;
    const sub = e?.address?.subindex != null ? BigInt(e.address.subindex ?? 0) : 0n;
    const recv = String(e?.receiveName ?? '');
    if (e?.tag === 'Updated' && idx != null && idx === bookIndex && sub === bookSub && /pay_ccd/.test(recv)) {
      payCcd = true;
      for (const ev of e.events ?? []) {
        const hex = typeof ev === 'string' ? ev : ev?.data ?? ev?.raw ?? '';
        if (!hex) continue;
        try {
          const buf = Buffer.from(String(hex).replace(/^0x/i, ''), 'hex');
          if (buf.includes(idLe)) idInLog = true;
        } catch { /* ignore */ }
      }
    }
    if (e?.tag === 'Transferred' && String(e.amount) === String(view.amount) && e.to === view.payee) transferred = true;
  }
  return payCcd && transferred && idInLog;
}

export function missingPayableMessage(id, books = knownBooks(), seller = null) {
  const where = seller ? ` for seller ${seller}` : '';
  return `No payable ${id}${where} is on the known books (${bookLabels(books).join(', ')}). `
    + `Payable ids are per seller: add ?seller=<seller account> to read another seller's payable ${id}.`;
}
