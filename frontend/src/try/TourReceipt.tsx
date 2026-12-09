// The tour's printed receipt: a thermal printer feeds out a real record (live API / chain data) and stamps it.
import { useEffect, useState, type ReactNode } from 'react'

export type ReceiptRow = { k: string; v: ReactNode; tone?: 'ok' | 'bad' | 'sig' }
export const TESTNET_TX = (h: string) => `https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=${h}`
export const MAINNET_TX = (h: string) => `https://ccdscan.io/?dcount=1&dnetwork=mainnet&dentity=transaction&dhash=${h}`
export const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-4)}`

export function TxLink({ hash, net = 'testnet' }: { hash: string; net?: 'testnet' | 'mainnet' }) {
  return <a href={net === 'mainnet' ? MAINNET_TX(hash) : TESTNET_TX(hash)} target="_blank" rel="noreferrer" title={`Open on CCDScan (${net})`}>{short(hash)}</a>
}

export function TourReceipt({ title, rows, stamp, tone = 'ok', ready = true, id }: { title: string; rows: ReceiptRow[]; stamp: string; tone?: 'ok' | 'bad' | 'pq'; ready?: boolean; id?: string }) {
  const [phase, setPhase] = useState(0)
  useEffect(() => {
    if (!ready) { setPhase(0); return }
    const still = typeof window.matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) { setPhase(3); return }
    setPhase(1)
    const t = [window.setTimeout(() => setPhase(2), 450), window.setTimeout(() => setPhase(3), 1900)]
    return () => t.forEach(clearTimeout)
  }, [ready, id])
  const status = ['Waiting for live data', 'Reading the chain', 'Printing receipt', tone === 'bad' ? 'Refused · nothing paid' : 'Printed · verifiable by anyone'][phase]
  return (
    <div className={`ttr is-p${phase} ttr--${tone}`} data-testid="try-receipt" data-phase={phase}>
      <div className="ttr-body">
        <div className="ttr-screen" aria-live="polite"><i /> {status}</div>
        <div className="ttr-slot" aria-hidden><span /></div>
      </div>
      <div className="ttr-clip">
        <div className="ttr-paper">
          <p className="ttr-title">{title}</p>
          <dl>
            {rows.map((r) => <div key={r.k} className={r.tone ? `is-${r.tone}` : undefined}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}
          </dl>
          <div className="ttr-stamp" aria-hidden>{stamp}</div>
          <div className="ttr-cut" aria-hidden />
        </div>
      </div>
    </div>
  )
}
