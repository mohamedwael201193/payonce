import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { DocsPage } from './DocsPage'
import { PAGES } from './pages'
import { search } from './search'

const at = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/docs" element={<DocsPage />} /><Route path="/docs/:slug" element={<DocsPage />} /></Routes>
  </MemoryRouter>,
)

describe('docs', () => {
  it('renders the overview and a page by slug', () => {
    at('/docs')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Accountable AI agents on Concordium')
  })
  it('renders a slug page with its TOC', () => {
    at('/docs/preview')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Preview before you pay')
    expect(screen.getAllByText('Decisions').length).toBeGreaterThan(0)
  })
  it('unknown slug shows the docs 404', () => {
    at('/docs/nope')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/No docs page/)
  })
  it('slugs are unique and every section id is unique per page', () => {
    expect(new Set(PAGES.map((p) => p.slug)).size).toBe(PAGES.length)
    for (const p of PAGES) expect(new Set(p.sections.map((s) => s.id)).size).toBe(p.sections.length)
  })
  it('search finds pages and sections', () => {
    expect(search('x402')[0].to).toBe('/docs/x402')
    expect(search('merkle').some((h) => h.to.startsWith('/docs/cpqr-signatures'))).toBe(true)
  })
})
