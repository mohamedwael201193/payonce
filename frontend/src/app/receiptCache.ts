// Last-good receipts. A receipt link must never fail during the demo: when the live
// read of the payable or receipt fails (node busy, cold start, network), the page shows
// the copy it saved last time, or the bundled copy for the receipts the landing links to,
// clearly labelled as a saved copy with a Retry next to it.
import type { PayableFacts, Receipt } from '../lib/types'
import bundled from './data/demoReceipts.json'

export interface SavedReceipt {
  payable: PayableFacts
  receipt: Receipt
  saved_at: string
  source: 'this browser' | 'bundled'
}

const PREFIX = 'po.receipt:'

export function savedReceipt(seller: string, id: number): SavedReceipt | null {
  const k = `${seller}:${id}`
  try {
    const raw = globalThis.localStorage?.getItem(PREFIX + k)
    if (raw) {
      const v = JSON.parse(raw) as SavedReceipt
      if (v?.payable && v?.receipt) return { ...v, source: 'this browser' }
    }
  } catch {
    /* storage unavailable or corrupt: fall through to the bundled copy */
  }
  const b = (bundled.items as Record<string, { payable: unknown; receipt: unknown }>)[k]
  if (b) return { payable: b.payable as PayableFacts, receipt: b.receipt as Receipt, saved_at: bundled.captured_at, source: 'bundled' }
  return null
}

export function saveReceipt(seller: string, id: number, payable: PayableFacts, receipt: Receipt): void {
  try {
    globalThis.localStorage?.setItem(PREFIX + `${seller}:${id}`, JSON.stringify({ payable, receipt, saved_at: new Date().toISOString() }))
  } catch {
    /* quota or private mode: the bundled copy still covers the demo receipts */
  }
}
