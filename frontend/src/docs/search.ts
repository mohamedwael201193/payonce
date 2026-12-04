import { PAGES } from './pages'

export type Hit = { to: string; title: string; where: string; score: number }
type Entry = { to: string; title: string; where: string; hay: string; weight: number }
const INDEX: Entry[] = PAGES.flatMap((p) => {
  const base = `/docs${p.slug ? `/${p.slug}` : ''}`
  return [
    { to: base, title: p.title, where: p.group, hay: `${p.title} ${p.lead} ${p.keywords}`.toLowerCase(), weight: 3 },
    ...p.sections.map((s) => ({ to: `${base}#${s.id}`, title: s.title, where: p.title, hay: `${s.title} ${p.title} ${p.keywords}`.toLowerCase(), weight: 2 })),
  ]
}).concat([{ to: '/protocol', title: 'CPQR-1 protocol page', where: 'Protocol', hay: 'cpqr-1 concordium pq release protocol landing vault break', weight: 2 }])

export function search(q: string, limit = 9): Hit[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  const out: Hit[] = []
  for (const e of INDEX) {
    let score = 0
    for (const t of terms) {
      if (!e.hay.includes(t)) { score = 0; break }
      score += e.weight + (e.title.toLowerCase().includes(t) ? 4 : 0)
    }
    if (score > 0) out.push({ to: e.to, title: e.title, where: e.where, score })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}
