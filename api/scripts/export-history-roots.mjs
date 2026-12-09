#!/usr/bin/env node
// Copy every signed History Witness root (PVOHR1, with both signatures) and the agent-keys document into the repo,
// so the evidence survives a testnet reset. Usage: node api/scripts/export-history-roots.mjs [--api URL]
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
const i = process.argv.indexOf('--api'); const api = i > 0 ? process.argv[i + 1] : 'https://payonce-api-n98a.onrender.com';
const dir = new URL('../../status/history/', import.meta.url).pathname;
mkdirSync(`${dir}roots`, { recursive: true });
const get = async (p) => { const r = await fetch(api + p); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); };
const list = await get('/api/history/roots?limit=500');
let n = 0;
for (const s of list.roots) {
  const f = `${dir}roots/${String(s.n).padStart(6, '0')}.json`;
  if (existsSync(f) && s.anchor?.state !== 'finalized') continue;
  const full = await get(`/api/history/root/${s.n}`);
  writeFileSync(f, `${JSON.stringify(full, null, 1)}\n`); n++;
}
writeFileSync(`${dir}agent-keys.json`, `${JSON.stringify(await get('/api/pq/agent-keys'), null, 1)}\n`);
writeFileSync(`${dir}index.json`, `${JSON.stringify({ exported_at: new Date().toISOString(), api, roots: list.roots.map((r) => ({ n: r.n, issued_at: r.issued_at, tree_size: r.tree_size, merkle_root: r.merkle_root, statement_sha256: r.statement_sha256, anchor_tx: r.anchor?.tx_hash ?? null, anchor_state: r.anchor?.state ?? null })) }, null, 1)}\n`);
console.log(`exported ${n} roots (${list.roots.length} listed) to status/history/`);
