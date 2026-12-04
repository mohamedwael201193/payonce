// The key of a payable is (seller, id). Seller 2's payables share ids with
// seller 1's (the registry keys by seller + id), so an id alone names two
// different invoices. Every route, query key and API call in the app goes
// through this file; nothing builds a payable URL from an id by itself.

export interface PayableKey {
  /** Seller account address (full), as the API reports it. */
  seller: string
  id: number
}

export const keyStr = (k: PayableKey): string => `${k.seller}:${k.id}`

/** Paying happens in the one guided flow at /app. */
export const payPath = (_k?: PayableKey | null): string => '/app'
export const receiptPath = (k: PayableKey, q?: { tx?: string; book?: string }): string => {
  const base = `/app/receipt/${k.seller}/${k.id}`
  const sp = new URLSearchParams()
  if (q?.tx) sp.set('tx', q.tx)
  if (q?.book) sp.set('book', q.book)
  const s = sp.toString()
  return s ? `${base}?${s}` : base
}

/** Split "<seller>/<id>" (the splat of /app/pay/* and /app/receipt/*). */
export function parseKeyPath(splat: string | undefined): { sellerParam: string; id: number } | null {
  if (!splat) return null
  const parts = splat.split('/').filter(Boolean)
  // A bare number (/app/receipt/11) is resolved across sellers and books.
  if (parts.length === 1 && /^[1-9]\d*$/.test(parts[0])) return { sellerParam: 'any', id: Number(parts[0]) }
  if (parts.length !== 2) return null
  const id = Number.parseInt(parts[1], 10)
  if (!Number.isFinite(id) || id <= 0 || String(id) !== parts[1]) return null
  return { sellerParam: decodeURIComponent(parts[0]), id }
}

export interface SellerInfo {
  seller: string
  label: string
}

/** A route may name the seller by address, or by "1" / "2" (the position in
    /api/config sellers). Legacy links with no seller resolve to "1", which
    is the API default. Returns the address, or null when it cannot be
    resolved (yet). */
export function resolveSeller(param: string, sellers: SellerInfo[]): string | null {
  if (sellers.some((s) => s.seller === param)) return param
  if (/^[1-9]$/.test(param)) return sellers[Number(param) - 1]?.seller ?? null
  // A full Concordium account address in the link is enough on its own: the payable and receipt are read
  // with ?seller=<address>, so the link never depends on the seller list loading (or listing it).
  if (isAccountAddress(param)) return param
  return null
}

/** A Concordium account address: base58, 50 characters. Shape only; the API checks it exists. */
export function isAccountAddress(s: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{50}$/.test(s)
}

/** A clear seller label: the name after an em dash, never a bare "Seller 1". */
export function sellerName(address: string, sellers: SellerInfo[]): string {
  const found = sellers.find((s) => s.seller === address)
  if (found) {
    const parts = found.label.split(/\s+[—–-]\s+/)
    if (parts.length > 1 && /^Seller\s+\d+$/i.test(parts[0].trim())) return parts.slice(1).join(' — ').trim()
    if (/^Seller\s+\d+$/i.test(found.label.trim())) return address.slice(0, 8) + '…'
    return found.label.split(' — ')[0].split(' - ')[0]
  }
  return address.slice(0, 8) + '…'
}

/** Parse a pasted receipt path, "seller/id", a bare payable id, or a 64-hex payment hash. */
export function parseReceiptInput(raw: string): { sellerParam?: string; id: number; tx?: string; book?: string } | null {
  const s = raw.trim()
  if (/^[0-9a-f]{64}$/i.test(s)) return { id: 0, tx: s.toLowerCase() }
  let path = s.replace(/^https?:\/\/[^/]+/i, '')
  let tx: string | undefined
  let book: string | undefined
  try {
    const u = new URL(path.startsWith('/') || path.includes('?') || path.includes('receipt') ? path : '/' + path, 'https://payonce.local')
    tx = u.searchParams.get('tx') || undefined
    book = u.searchParams.get('book') || undefined
    path = u.pathname
  } catch { /* keep path */ }
  const fromPath = path.replace(/^\/+/, '')
  const m = fromPath.match(/(?:app\/)?receipt\/([^/]+)\/(\d+)\s*$/i) || fromPath.match(/^([^/\s]+)\/(\d+)\s*$/)
  if (m) return { sellerParam: decodeURIComponent(m[1]), id: Number(m[2]), ...(tx ? { tx } : {}), ...(book ? { book } : {}) }
  if (/^\d+$/.test(s) && Number(s) > 0) return { id: Number(s), ...(tx ? { tx } : {}), ...(book ? { book } : {}) }
  return null
}

export interface KeyedItem {
  payable_id: number
  seller: string
}

export const sameKey = (a: PayableKey, b: PayableKey): boolean => a.seller === b.seller && a.id === b.id
export const itemKey = (i: KeyedItem): PayableKey => ({ seller: i.seller, id: i.payable_id })
