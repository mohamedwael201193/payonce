import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { LogoMark } from '../components/Logo'
import { REPO } from './data'
import { GROUPS, PAGES } from './pages'
import { search, type Hit } from './search'
import './docs.css'

function SearchBox() {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [i, setI] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  const nav = useNavigate()
  const hits: Hit[] = search(q)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA')) { e.preventDefault(); ref.current?.focus() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  const go = (h: Hit) => { setOpen(false); setQ(''); ref.current?.blur(); nav(h.to) }
  return (
    <div className="pd-search" role="search">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <label className="sr-only" htmlFor="pd-q">Search the docs</label>
      <input id="pd-q" ref={ref} value={q} placeholder="Search docs" autoComplete="off" role="combobox" aria-expanded={open && !!q} aria-controls="pd-results"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setI(0) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)) }
          if (e.key === 'Enter' && hits[i]) go(hits[i])
          if (e.key === 'Escape') { setOpen(false); ref.current?.blur() }
        }} />
      <kbd>Ctrl K</kbd>
      {open && q && (
        <ul id="pd-results" className="pd-results" role="listbox">
          {hits.length ? hits.map((h, k) => (
            <li key={h.to}><a href={h.to} role="option" aria-selected={k === i} onMouseDown={(e) => { e.preventDefault(); go(h) }}>{h.title}<small>{h.where}</small></a></li>
          )) : <li className="none">No match for “{q}”</li>}
        </ul>
      )}
    </div>
  )
}

export function TopBar({ onMenu }: { onMenu?: () => void }) {
  return (
    <header className="pd-top">
      {onMenu && <button type="button" className="pd-menu" onClick={onMenu} aria-label="Open the docs menu">Menu</button>}
      <Link to="/docs" className="pd-brand"><LogoMark size={28} /> PayOnce <small>Docs</small></Link>
      <SearchBox />
      <nav className="pd-toplinks" aria-label="Site">
        <Link to="/protocol">Protocol</Link>
        <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
        <Link to="/">Back to site</Link>
        <Link to="/app" className="cta">Open the app</Link>
      </nav>
    </header>
  )
}

export function DocsShell({ children, toc }: { children: ReactNode; toc: Array<{ id: string; title: string }> }) {
  const { pathname, hash } = useLocation()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<string>('')
  useEffect(() => { setOpen(false) }, [pathname, hash])
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const els = toc.map((t) => document.getElementById(t.id)).filter(Boolean) as HTMLElement[]
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (vis[0]) setActive(vis[0].target.id)
    }, { rootMargin: '-70px 0px -45% 0px' })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [toc, pathname])
  const cur = pathname.replace(/\/$/, '')
  return (
    <div className="pd">
      <TopBar onMenu={() => setOpen(true)} />
      <div className={`pd-scrim ${open ? 'open' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <div className="pd-grid">
        <nav className={`pd-nav ${open ? 'open' : ''}`} aria-label="Docs">
          {GROUPS.map((g) => (
            <div key={g}>
              <h3><i className={g === 'Protocol (CPQR-1)' ? '' : 'ink'} />{g}</h3>
              <ul>
                {PAGES.filter((p) => p.group === g).map((p) => {
                  const to = `/docs${p.slug ? `/${p.slug}` : ''}`
                  return <li key={p.slug}><Link to={to} aria-current={cur === to ? 'page' : undefined}>{p.nav ?? p.title}</Link></li>
                })}
                {g === 'Protocol (CPQR-1)' && <li><Link to="/protocol">Protocol page ↗</Link></li>}
              </ul>
            </div>
          ))}
        </nav>
        <main className="pd-main" id="main">{children}</main>
        <aside className="pd-toc" aria-label="On this page">
          {toc.length > 0 && <><b>On this page</b><ul>{toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className={active === t.id ? 'on' : ''}>{t.title}</a></li>)}</ul></>}
        </aside>
      </div>
    </div>
  )
}
