// In-page segmented sub-tabs for the current section. Each tab is a real link (URL-addressable).
import { Link, useLocation } from 'react-router-dom'
import { sectionFor, tabIsCurrent } from './sections'
import './nav.css'

export function SubTabs() {
  const { pathname } = useLocation()
  const s = sectionFor(pathname)
  if (!s || s.tabs.length === 0) return null
  return (
    <nav className="sx-seg" aria-label={`${s.label} sections`} data-testid="subtabs">
      {s.tabs.map((t) => {
        const on = tabIsCurrent(t, pathname)
        return (
          <Link key={t.to} to={t.to} className={`sx-seg__tab${on ? ' is-on' : ''}`} aria-current={on ? 'page' : undefined}>
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}
