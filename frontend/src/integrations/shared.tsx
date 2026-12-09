// Shared bits for the integration pages (/audit, /controls, /claim, /accountability). All data is read live from the API.
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import './integrations.css'

export const API = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''
export const short = (a: string | null | undefined, n = 6) => (a ? (a.length > n + 6 ? `${a.slice(0, n)}…${a.slice(-4)}` : a) : '–')
export const explorer = (net: string, tx: string) => `https://ccdexplorer.io/${net}/transaction/${tx}`
export const accountUrl = (net: string, a: string) => `https://ccdexplorer.io/${net}/account/${a}`

/* eslint-disable @typescript-eslint/no-explicit-any */
export type J = any

export async function getJson(path: string): Promise<J> {
  const r = await fetch(`${API}${path}`, { headers: { accept: 'application/json' } })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(j?.error?.message ?? `HTTP ${r.status}`)
  return j
}

export function useApi(path: string | null) {
  return useQuery({ queryKey: ['ig', path], queryFn: () => getJson(path as string), enabled: !!path, staleTime: 60_000, retry: 1 })
}

export function Pill({ ok, children }: { ok: boolean | null | undefined; children: ReactNode }) {
  return <span className={`ig-pill ${ok === true ? 'ig-ok' : ok === false ? 'ig-no' : ''}`}>{children}</span>
}

export function Src({ path }: { path: string }) {
  return <a href={`${API}${path}`} target="_blank" rel="noreferrer"><code>GET {path}</code></a>
}

const NAV = [
  ['/audit', 'Live audit'],
  ['/controls', 'Three controls'],
  ['/claim', 'Business claim'],
  ['/accountability', 'Accountability'],
]

export function Shell({ title, lead, children }: { title: string; lead: ReactNode; children: ReactNode }) {
  const loc = useLocation()
  return (
    <main className="ig">
      <div className="ig-wrap">
        <nav className="ig-nav" aria-label="Integration pages">
          <Link to="/">PayOnce</Link>
          {NAV.map(([to, label]) => <Link key={to} to={to} aria-current={loc.pathname.startsWith(to) ? 'page' : undefined}>{label}</Link>)}
        </nav>
        <h1>{title}</h1>
        <p className="ig-lead">{lead}</p>
        {children}
      </div>
    </main>
  )
}

export function Loading({ q, what }: { q: { isLoading: boolean; isError: boolean; error: unknown }; what: string }) {
  if (q.isLoading) return <p>Reading {what} live…</p>
  if (q.isError) return <p className="ig-err">{(q.error as Error)?.message ?? 'Read failed'}</p>
  return null
}

export function Controls({ controls }: { controls: J[] }) {
  return (
    <div className="ig-scroll">
      <table className="ig-table">
        <thead><tr><th>Control</th><th>Answer (read live)</th><th>Source</th></tr></thead>
        <tbody>
          {controls.map((c: J) => (
            <tr key={c.control}>
              <td><strong>{c.control}</strong></td>
              <td><code>{c.answer}</code>{c.separate_from_owner === true ? <> <Pill ok>separate from owner</Pill></> : null}</td>
              <td>{c.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function FiveChecks({ checks }: { checks: J[] }) {
  return (
    <ol className="ig-steps">
      {checks.map((c: J) => (
        <li key={c.n}><Pill ok={c.status === 'ok'}>{c.status === 'ok' ? 'pass' : c.status}</Pill> <strong>{c.check}</strong><br /><small>{c.detail}</small></li>
      ))}
    </ol>
  )
}
