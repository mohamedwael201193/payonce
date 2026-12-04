import type { CheckPayee } from '../dash/contracts'
import type { Tone } from './parts'

/** What the contract will do, from the verdict. A preview only: nothing is signed or sent. */
export function contractOutcome(v: CheckPayee['verdict'], payable: boolean): { title: string; text: string; tone: Tone } {
  if (v === 'MATCH' && payable) return { title: 'The contract will pay, once', text: 'A Match: the payment can go through, and a second payment of the same invoice reverts.', tone: 'ok' }
  if (v === 'MATCH') return { title: 'The contract will not pay yet', text: 'The name matches, but the payee is not bound in the book (or is still in the new-payee hold). Nothing can be paid until that is done.', tone: 'warn' }
  if (v === 'CLOSE_MATCH') return { title: 'The agent stops here', text: 'Close, not exact. Only a person can approve it, with a wallet signature. Nothing is sent automatically.', tone: 'warn' }
  if (v === 'NO_MATCH') return { title: 'The contract will not pay', text: 'The account does not belong to the name on the invoice. Nothing is sent.', tone: 'bad' }
  return { title: 'The contract will not pay', text: 'Nothing proven stands behind this account. Nothing is sent.', tone: 'neutral' }
}

