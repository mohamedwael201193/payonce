// Exact invoice preimages the PayOnce seller flow registers as doc_hash.
// These strings must stay byte-for-byte stable: changing one changes the on-chain hash.
export function getPaidInvoiceText({ job_id, name, reference }) {
  return `payonce dashboard invoice ${job_id} ${name} ${reference ?? ''}`;
}

export function redirectInvoiceText({ job_id, to }) {
  return `payonce dashboard redirect ${job_id} ${to}`;
}

export function payLinkInvoiceText({ payee, payer, amount, asset, payableId }) {
  return `payonce dashboard pay link ${payee} ${payer} ${amount} ${asset} ${payableId}`;
}

/** Rebuild the pay-link invoice from on-chain fields, or null when the hash does not match. */
export function payLinkInvoiceIfMatches(view) {
  if (!view?.payee || !view?.expectedPayer || view.amount == null || !view.asset || view.id == null || !view.docHash) return null;
  const text = payLinkInvoiceText({
    payee: view.payee,
    payer: view.expectedPayer,
    amount: view.amount,
    asset: view.asset,
    payableId: view.id,
  });
  return text;
}
