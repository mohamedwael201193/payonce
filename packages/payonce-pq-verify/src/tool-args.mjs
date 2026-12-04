// Argument checks for the stdio MCP tools. A caller that names a payment with an alias (`tx`, `tx_hash`)
// gets that payment; a caller that passes an argument the tool does not know gets an error, so a typo
// never turns into a silent answer about a different (latest) receipt.
export const PQ_RECEIPT_TX_ARGS = ['payment_tx', 'tx', 'tx_hash'];

export function unknownArgs(args, allowed) {
  return Object.keys(args ?? {}).filter((k) => !allowed.includes(k));
}

/**
 * Resolve the payment tx for verify_pq_receipt.
 * Returns { tx } (lower-case 64 hex, or null when no argument was given at all: the documented "latest" case)
 * or { error } with a message for unknown arguments, conflicting aliases or a malformed hash.
 */
export function resolvePqReceiptTx(args = {}) {
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : null;
  if (!a) return { error: 'arguments must be an object' };
  const unknown = unknownArgs(a, PQ_RECEIPT_TX_ARGS);
  if (unknown.length) return { error: `unknown argument(s) for verify_pq_receipt: ${unknown.join(', ')}. Use payment_tx (aliases: tx, tx_hash).` };
  const given = PQ_RECEIPT_TX_ARGS.filter((k) => a[k] !== undefined && a[k] !== null);
  if (!given.length) return { tx: null };
  const values = given.map((k) => String(a[k]).trim().toLowerCase());
  if (new Set(values).size > 1) return { error: `conflicting values for ${given.join(', ')}; pass one payment tx` };
  const tx = values[0];
  if (!/^[0-9a-f]{64}$/.test(tx)) return { error: `${given[0]} must be a 64-hex Concordium payment tx hash` };
  return { tx };
}
