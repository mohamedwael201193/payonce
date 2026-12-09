// Move 5: the claim path offered to a payee with no proven name binding.
/**
 * next_step: only on UNVERIFIED and Not bound (name matches, account not a bound payee yet) answers on testnet.
 * Never on No match / Close match / Mismatch, where the fix is to check the name on the invoice, not to claim.
 */
export function withNextStep(r, input) {
  if (!r || typeof r !== 'object' || String(input?.network ?? '').toLowerCase() === 'mainnet') return r;
  const notBound = r.verdict === 'MATCH' && r.payable === false;
  if (r.verdict !== 'UNVERIFIED' && !notBound) return r;
  const payee = r.subject?.payee ?? input?.payee ?? '';
  const app = process.env.PAYONCE_APP_URL ?? 'https://payonce-tau.vercel.app';
  return { ...r, next_step: {
    for: 'the payee',
    action: 'claim',
    url: `${app}/claim${payee ? `?payee=${encodeURIComponent(payee)}` : ''}`,
    cost: '0 CCD for the payee (sponsored)',
    text: `${notBound ? 'The name matches but this account is not a bound payee yet.' : 'No proven name binding for this account yet.'} The payee can bind its name at /claim: 0 CCD for the payee (sponsored). Testnet; a business identity there is a Test IDP (Business) credential.`,
  } };
}
