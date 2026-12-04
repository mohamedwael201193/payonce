import type { ReactNode } from 'react'
import { EXPLORER_INSTANCE, EXPLORER_TX } from './data'

export const H2 = ({ id, children }: { id: string; children: ReactNode }) => <h2 id={id}>{children}</h2>
export const C = ({ children }: { children: ReactNode }) => <code>{children}</code>
export const Tx = ({ h, label }: { h: string; label?: string }) => <a href={`${EXPLORER_TX}${h}`} target="_blank" rel="noreferrer"><code>{label ?? `${h.slice(0, 8)}…`}</code></a>
export const Inst = ({ i }: { i: number }) => <a href={`${EXPLORER_INSTANCE}${i}/0`} target="_blank" rel="noreferrer"><code>{`<${i},0>`}</code></a>
export const Ext = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>
export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="pd-tablewrap">
      <table className="pd-table">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
export const Callout = ({ children, tone }: { children: ReactNode; tone?: 'ok' }) => <div className={`pd-callout ${tone ?? ''}`}>{children}</div>
