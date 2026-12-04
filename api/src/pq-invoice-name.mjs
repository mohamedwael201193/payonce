// Resolve the legal name that was on the invoice at payment time. Never invents a name
// (no "invoice payee" fallback). A lab invoice with no legal-name line is returned as unnamed.
import { docForPayableForSeller } from './docs.mjs';

const NAME_LINES = [
  /^Legal name:\s*(.+)$/i,
  /^Invoice name:\s*(.+)$/i,
  /^Payee legal name:\s*(.+)$/i,
  /^Payee name:\s*(.+)$/i,
];

/** Pull a payee legal name from invoice text when the document itself names one. */
export function legalNameFromDocument(text) {
  if (!text) return null;
  const raw = Buffer.isBuffer(text) ? text.toString('utf8') : String(text);
  for (const line of raw.split(/\r?\n/)) {
    for (const re of NAME_LINES) {
      const m = line.trim().match(re);
      if (m && m[1].trim()) return m[1].trim().slice(0, 140);
    }
  }
  const demo = raw.trim().match(/^payonce demo invoice \d+ (.+) \d+$/);
  if (demo && demo[1].trim()) return demo[1].trim().slice(0, 140);
  return null;
}

/**
 * name: an explicit invoice name (ignored when it is the old fallback).
 * cardName / cardSource: proven or stand-in name from the payee card.
 * documentText: already-loaded invoice bytes/text.
 * seller + payable_id: used to load the lab document when documentText is missing.
 */
export async function resolvePqInvoiceName({ payee, seller, payable_id, name, documentText, cardName, cardSource } = {}) {
  const explicit = String(name ?? '').trim();
  if (explicit && explicit.toLowerCase() !== 'invoice payee') {
    return { name: explicit.slice(0, 140), source: 'invoice_name' };
  }
  let text = documentText;
  if (text == null && seller && payable_id != null) {
    text = await docForPayableForSeller(seller, payable_id).catch(() => null);
  }
  const fromDoc = legalNameFromDocument(text);
  if (fromDoc) return { name: fromDoc, source: 'invoice_document' };
  if (cardName) return { name: cardName, source: cardSource || 'payee_proven_name' };
  return { name: null, source: 'invoice_has_no_legal_name', allow_unnamed: true };
}
