// The backend's "preview before you pay" (GET /api/vop/preview): the check_payee verdict plus node dry runs of the
// v3 book (would the contract accept the invoice / acknowledgment / payment). Nothing is signed or sent.
import { useQuery } from '@tanstack/react-query'
import { API_BASE } from '../lib/api'

export interface DryRun { step: string; entrypoint: string; outcome: 'would_succeed' | 'would_refuse' | 'no_answer' | string; reject?: string | null }
export interface ContractPreview {
  verdict: 'MATCH' | 'CLOSE_MATCH' | 'NO_MATCH' | 'UNVERIFIED'
  payable: boolean
  decision?: string
  why?: string
  contract?: { book?: string; dry_runs?: DryRun[]; payer_acknowledgment?: 'none' | 'no_answer' | 'no payer given' | { version: number; current: boolean } }
}

export type PreviewOpts = { payer?: string | null; payable?: number | null }
export function useContractPreview(seller: string | null, payee: string | null, name: string | null, opts: PreviewOpts = {}) {
  return useQuery({
    queryKey: ['vop-preview', seller, payee, name, opts.payer ?? null, opts.payable ?? null],
    enabled: !!payee && !!name,
    queryFn: async () => {
      const q = new URLSearchParams({ payee: payee!, name: name! })
      if (seller) q.set('seller', seller)
      if (opts.payer) q.set('payer', opts.payer)
      if (opts.payable != null) q.set('payable_id', String(opts.payable))
      const r = await fetch(`${API_BASE}/api/vop/preview?${q}`, { headers: { accept: 'application/json' } })
      if (!r.ok) throw new Error(String(r.status))
      return (await r.json()) as ContractPreview
    },
    staleTime: 60_000,
    retry: 1,
  })
}

export const STEP_LABEL: Record<string, string> = {
  invoice: 'Registering the invoice in the book',
  ack: 'Recording the payer’s acknowledgment',
  pay: 'Paying the invoice',
}
export function outcomeText(d: DryRun): { text: string; tone: 'ok' | 'bad' | 'neutral' } {
  if (d.outcome === 'would_succeed') return { text: 'would succeed', tone: 'ok' }
  if (d.outcome === 'would_refuse') return { text: `would be refused${d.reject ? ` (${d.reject})` : ''}`, tone: 'bad' }
  return { text: 'no answer from the node right now', tone: 'neutral' }
}

export const DECISION: Record<string, { label: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' }> = {
  pay: { label: 'Pay', tone: 'ok' },
  pay_after_acknowledgment: { label: 'Pay, after the payer’s acknowledgment', tone: 'ok' },
  pay_acknowledged: { label: 'Pay', tone: 'ok' },
  person_decides: { label: 'A person decides', tone: 'warn' },
  do_not_pay: { label: 'Do not pay', tone: 'bad' },
  retry: { label: 'Retry: the node did not answer', tone: 'neutral' },
}

/** The buyer agent of the recorded 3 Dec agent run: a payer that is not the seller, so the payer's acknowledgment can be dry-run. */
export const PREVIEW_PAYER = '4MvdMEGCPL9pjbN5wMxR8geX181oXMA3adC7Z2CP6gH3NS1WDs'

/** The decision key to label: if the payer already acknowledged this payee version, "pay after acknowledgment" is simply "pay". */
export function decisionKey(d: ContractPreview): string | undefined {
  const ack = d.contract?.payer_acknowledgment
  if (d.decision === 'pay_after_acknowledgment' && ack && typeof ack === 'object' && ack.current) return 'pay_acknowledged'
  return d.decision
}
