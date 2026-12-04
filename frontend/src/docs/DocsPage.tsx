// /docs and /docs/:slug: the standalone interactive docs.
import { useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { DocsShell } from './DocsShell'
import { REPO } from './data'
import { PAGES, pageBySlug } from './pages'

export function DocsPage() {
  const { slug = '' } = useParams()
  const { hash } = useLocation()
  const page = pageBySlug(slug)
  useEffect(() => {
    document.title = page ? `${page.title} · PayOnce Docs` : 'Not found · PayOnce Docs'
    if (!hash) window.scrollTo({ top: 0 })
    else requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }))
  }, [slug, hash, page])
  if (!page) {
    return (
      <DocsShell toc={[]}>
        <article className="pd-article">
          <p className="pd-kicker">404</p>
          <h1>No docs page here</h1>
          <p className="pd-lead">Try the search above, or start at the overview.</p>
          <Link className="pd-btn" to="/docs">Docs overview</Link>
        </article>
      </DocsShell>
    )
  }
  const i = PAGES.indexOf(page)
  const prev = PAGES[i - 1], next = PAGES[i + 1]
  const href = (p: typeof page) => `/docs${p.slug ? `/${p.slug}` : ''}`
  return (
    <DocsShell toc={page.sections}>
      <article className="pd-article pd-reveal" key={page.slug}>
        <p className="pd-kicker">{page.group}</p>
        <h1>{page.title}</h1>
        <p className="pd-lead">{page.lead}</p>
        {page.body()}
        <nav className="pd-pager" aria-label="Previous and next">
          {prev && <Link to={href(prev)}><small>Previous</small><b>{prev.nav ?? prev.title}</b></Link>}
          {next && <Link className="next" to={href(next)}><small>Next</small><b>{next.nav ?? next.title}</b></Link>}
        </nav>
        <footer className="pd-foot">
          <span>PayOnce · Concordium testnet</span>
          <a href={`${REPO}/tree/main/frontend/src/docs`} target="_blank" rel="noreferrer">Edit these docs</a>
          <span>CPQR-1 reference implementation by PayOnce, built by devmo</span>
        </footer>
      </article>
    </DocsShell>
  )
}
export default DocsPage
