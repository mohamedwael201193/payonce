// /app/proof/history: the PayOnce History Witness. Post-quantum signed RFC 6962 roots over every PayOnce record, each
// embedding the last finalized Concordium block, chained and anchored. A second, application-level witness to the blocks
// our agents relied on, complementary to Concordium's planned PQC Attestation Layer (January 2027).
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { walletApi } from '../../wallet/api'
import { useDocumentTitle } from '../hooks'
import { CopyButton, Skeleton } from '../ui'
import { HISTORY_PINS, anchorHex, anchorStatus, entryHash, indexerBlock, leafHash, statementOf, verifyInclusion, verifySigs, type HInclusion, type HRoot, type HRootFull } from '../history'
import { sha256Hex } from '../../landing/sha256'
import './history.css'

const EXPLORER = 'https://ccdexplorer.io/testnet/transaction/'
const API = 'https://payonce-api-n98a.onrender.com'
const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`
type Row = { id: string; ok: boolean | null; t: string; c: string }

function Rows({ rows }: { rows: Row[] }) {
  return (
    <ul className="pq2-rows" aria-live="polite">
      {rows.map((r) => {
        const st = r.ok === null ? 'gone' : r.ok ? 'ok' : 'fail'
        return (
          <li key={r.id} className={`pq2-row is-${st}`} data-testid={`hw-row-${r.id}`} data-state={st}>
            <span className="pq2-row__mark" aria-hidden><svg viewBox="0 0 20 20" width="20" height="20">{st === 'ok' ? <path d="M5 10.5l3.2 3.2L15 6.8" /> : st === 'gone' ? <path d="M5 10h10" /> : <path d="M6 6l8 8M14 6l-8 8" />}</svg></span>
            <span className="pq2-row__text"><b>{r.t}</b><small>{r.c}</small></span>
            <span className="pq2-row__note">{r.ok === null ? 'Checking…' : r.ok ? 'Holds' : 'Fails'}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function HistoryPage() {
  useDocumentTitle('PayOnce History Witness')
  const roots = useQuery({ queryKey: ['hw-roots'], queryFn: () => walletApi<{ count: number; roots: HRoot[] }>('/api/history/roots?limit=48'), staleTime: 60_000 })
  const [pick, setPick] = useState<number | null>(null)
  const list = roots.data?.roots ?? []
  const chosen = pick ?? list.find((r) => r.anchor?.state === 'finalized')?.n ?? list[0]?.n ?? null
  const full = useQuery({ queryKey: ['hw-root', chosen], enabled: chosen != null, queryFn: () => walletApi<HRootFull>(`/api/history/root/${chosen}`), staleTime: 3_600_000 })
  const receipts = useQuery({ queryKey: ['pq-receipts'], queryFn: () => walletApi<{ items: { tx: string }[]; featured?: { tx: string } | null }>('/api/pq/receipts'), staleTime: 60_000 })
  const recTx = receipts.data?.featured?.tx ?? receipts.data?.items?.[0]?.tx ?? null
  const inc = useQuery({ queryKey: ['hw-inc', recTx, chosen], enabled: !!recTx && chosen != null, retry: 0, queryFn: () => walletApi<HInclusion>(`/api/history/inclusion/${recTx}?root=${chosen}`), staleTime: 3_600_000 })

  // live verification of the chosen root
  const verified = useQuery({
    queryKey: ['hw-verify', chosen, !!full.data],
    enabled: !!full.data,
    queryFn: async () => {
      const f = full.data!
      const st = statementOf(f)
      const sha = sha256Hex(st)
      const prev = list.find((r) => r.n === f.n - 1)
      const [sigs, a, b] = await Promise.all([verifySigs(st, f), f.anchor?.tx_hash ? anchorStatus(f.anchor.tx_hash) : Promise.resolve(null), indexerBlock(f.checkpoint.block_hash)])
      return {
        statement: st === f.statement && sha === f.statement_sha256, sigs,
        chain: f.n === 1 ? f.prev_root_sha256 === '0'.repeat(64) : prev ? prev.statement_sha256 === f.prev_root_sha256 : null,
        anchor: a ? a.status === 'finalized' && a.outcome === 'success' && String(a.registeredData).toLowerCase() === anchorHex(f, sha) && a.sender === HISTORY_PINS.anchor_account : false,
        block: b ? String(b.blockHeight) === String(f.checkpoint.height) && b.finalized : false,
      }
    },
  })
  const v = verified.data
  const rootRows: Row[] = [
    { id: 'statement', ok: v ? v.statement : null, t: 'The signed statement recomputes from the root’s fields', c: 'SHA-256 · PVOHR1' },
    { id: 'ml', ok: v ? v.sigs.ml && v.sigs.pinMl : null, t: 'Post-quantum signature #1 verifies with the pinned key', c: 'ML-DSA-65 · NIST FIPS 204 · category 3' },
    { id: 'slh', ok: v ? v.sigs.slh && v.sigs.pinSlh : null, t: 'Post-quantum signature #2 verifies with the pinned key', c: 'SLH-DSA-SHA2-192s · NIST FIPS 205 · category 3 · hash-based' },
    { id: 'chain', ok: v ? v.chain : null, t: 'It names the previous root’s hash: the roots form a chain', c: 'SHA-256 · prev_root_sha256' },
    { id: 'anchor', ok: v ? v.anchor : null, t: 'Its 82-byte fingerprint is anchored on Concordium testnet', c: 'registerData PVOHR1 · re-read from the wallet proxy now' },
    { id: 'block', ok: v ? v.block : null, t: 'The Concordium block it signed has the same hash on a public indexer today', c: 'Last finalized block at issue time · CCDScan' },
  ]

  // "Try to rewrite history" (client-side only: your edit of a PayOnce record, never Concordium)
  const [editRecord, setEditRecord] = useState(false)
  const [editBlock, setEditBlock] = useState(false)
  const demo = useMemo(() => {
    if (!inc.data?.ledger_row || !full.data) return null
    const row = structuredClone(inc.data.ledger_row)
    const key = typeof row.entry.record_sha256 === 'string' ? 'record_sha256' : Object.keys(row.entry).find((k) => typeof row.entry[k] === 'string') ?? ''
    const before = String(row.entry[key] ?? '')
    if (editRecord && key) row.entry[key] = (before[0] === '0' ? '1' : '0') + before.slice(1)
    const eh = entryHash(row)
    const rootFields = { ...full.data, checkpoint: { ...full.data.checkpoint, block_hash: editBlock ? (full.data.checkpoint.block_hash[0] === '0' ? '1' : '0') + full.data.checkpoint.block_hash.slice(1) : full.data.checkpoint.block_hash } }
    const st = statementOf(rootFields)
    return {
      key, before, after: String(row.entry[key] ?? ''), seq: row.seq, kind: String(row.entry.kind ?? 'entry'),
      entryOk: eh === inc.data.leaf.entry_hash,
      inclusionOk: verifyInclusion(leafHash(eh), inc.data.leaf_index, full.data.tree_size, inc.data.proof.path, full.data.merkle_root),
      statementOk: sha256Hex(st) === full.data.statement_sha256,
      st,
    }
  }, [inc.data, full.data, editRecord, editBlock])
  const demoSigs = useQuery({ queryKey: ['hw-demo-sigs', demo?.st, chosen], enabled: !!demo && !!full.data, queryFn: () => verifySigs(demo!.st, full.data!) })
  const demoRows: Row[] = demo ? [
    { id: 'd-entry', ok: demo.entryOk, t: `Record ${demo.seq} re-hashes to the entry hash that is in the tree`, c: 'SHA-256 · PVOPL1 ledger entry' },
    { id: 'd-incl', ok: demo.inclusionOk, t: `Record ${demo.seq} is inside signed root ${chosen}`, c: `RFC 6962 inclusion · ${inc.data?.proof.path.length ?? 0} hashes · tree of ${full.data?.tree_size ?? '…'}` },
    { id: 'd-cp', ok: demo.statementOk && (demoSigs.data ? demoSigs.data.ml && demoSigs.data.slh : null), t: 'The signed checkpoint (block hash and height) still matches both signatures', c: 'ML-DSA-65 + SLH-DSA-SHA2-192s over PVOHR1' },
  ] : []
  const edited = editRecord || editBlock
  const allOk = demoRows.every((r) => r.ok === true)
  const npx = `npx payonce-pq-verify@0.5.1 history${chosen ? ` --root ${chosen}` : ''}${inc.data ? ` --record ${inc.data.seq}` : ''}`

  return (
    <div className="pq2 hw">
      <header className="pq2-hook">
        <p className="pq2-eyebrow">PayOnce History Witness · post-quantum signed</p>
        <h1 className="pq2-h1" data-testid="hw-hook">Every PayOnce record, and the Concordium block it relied on, under one signed root.</h1>
        <p className="pq2-lead">Every hour, and after each payment, PayOnce puts its whole ledger into an RFC 6962 Merkle tree, signs the root with ML-DSA-65 and SLH-DSA-SHA2-192s, embeds the last finalized Concordium block and the previous root, and anchors the result on chain. It is a second, application-level witness, complementary to Concordium’s planned PQC Attestation Layer (January 2027). Accounts still sign with Ed25519.</p>
      </header>

      <section className="pq2-card" aria-labelledby="hw-verify">
        <div className="pq2-card__top">
          <div>
            <h2 id="hw-verify" className="pq2-h2">{full.data ? <>Root {full.data.n}: {full.data.tree_size.toLocaleString('en-US')} records, block {Number(full.data.checkpoint.height).toLocaleString('en-US')}</> : 'Loading the latest signed root…'}</h2>
            {full.data ? <p className="pq2-sub">Issued {new Date(full.data.issued_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} ({full.data.trigger === 'pay' ? 'after a payment' : 'hourly'}) · Merkle root <span className="pq2-mono">{short(full.data.merkle_root)}</span>{full.data.anchor?.tx_hash ? <> · anchor <a className="pq2-mono" href={EXPLORER + full.data.anchor.tx_hash} target="_blank" rel="noreferrer">{short(full.data.anchor.tx_hash)}</a></> : null}</p> : null}
          </div>
        </div>
        {v ? (
          <div className={`pq2-banner ${rootRows.every((r) => r.ok) ? 'pq2-banner--ok' : 'pq2-banner--bad'}`} role="status" data-testid="hw-summary">
            <b>{rootRows.filter((r) => r.ok).length} of {rootRows.length} checks pass, verified in your browser.</b>
            <span>Signatures, chain and Merkle math run here; the anchor and the block are re-read from public Concordium endpoints.</span>
          </div>
        ) : null}
        {full.data ? <Rows rows={rootRows} /> : roots.isError ? <p className="pq2-sub">The API did not answer. Try again in a minute.</p> : roots.data && !list.length ? <p className="pq2-sub">The first root is issued within the hour.</p> : <Skeleton className="h-64" />}
      </section>

      <section className={`pq2-card hw-demo ${edited ? 'is-edited' : ''}`} aria-labelledby="hw-rewrite" data-testid="hw-rewrite">
        <div className="pq2-card__top">
          <div>
            <h2 id="hw-rewrite" className="pq2-h2">Try to rewrite history</h2>
            <p className="pq2-sub">Edit one byte of a past PayOnce payment record, or of the block hash inside the signed root. The edit happens only in this page: it is your edit of a PayOnce record, and nothing on Concordium changes.</p>
          </div>
          <div className="pq2-controls">
            <button type="button" className={`pq2-tamper ${editRecord ? 'is-on' : ''}`} aria-pressed={editRecord} onClick={() => setEditRecord((x) => !x)} data-testid="hw-edit-record">{editRecord ? 'Record edited' : 'Edit one byte of the record'}</button>
            <button type="button" className={`pq2-tamper ${editBlock ? 'is-on' : ''}`} aria-pressed={editBlock} onClick={() => setEditBlock((x) => !x)} data-testid="hw-edit-block">{editBlock ? 'Block hash edited' : 'Edit the signed block hash'}</button>
            <button type="button" className="hw-revert" disabled={!edited} onClick={() => { setEditRecord(false); setEditBlock(false) }} data-testid="hw-revert">Revert</button>
          </div>
        </div>
        {demo ? (
          <>
            <div className={`pq2-banner ${allOk ? 'pq2-banner--ok' : 'pq2-banner--bad'}`} role={allOk ? 'status' : 'alert'} data-testid="hw-demo-result">
              <b>{allOk ? (edited ? 'Checking…' : 'History holds: the proof verifies.') : 'Rewrite detected: the proof fails.'}</b>
              <span>{allOk ? 'Press an edit button to change one byte.' : editBlock && !editRecord ? 'The block hash no longer matches what both post-quantum signatures cover.' : 'The edited record no longer hashes into the signed root. Press Revert and it goes green again.'}</span>
            </div>
            <dl className="hw-diff">
              <div><dt>{demo.kind === 'pq_attest' ? 'Post-quantum signed payment record' : 'Ledger record'} · seq {demo.seq} · field <code>{demo.key}</code></dt><dd className="pq2-mono"><span className={editRecord ? 'hw-byte is-edited' : 'hw-byte'}>{demo.after.slice(0, 1)}</span>{demo.after.slice(1, 40)}…</dd></div>
              <div><dt>Signed block {full.data ? Number(full.data.checkpoint.height).toLocaleString('en-US') : ''}</dt><dd className="pq2-mono"><span className={editBlock ? 'hw-byte is-edited' : 'hw-byte'}>{demo.st.split('|')[7]?.slice(0, 1)}</span>{demo.st.split('|')[7]?.slice(1, 40)}…</dd></div>
            </dl>
            <Rows rows={demoRows} />
          </>
        ) : inc.isError ? <p className="pq2-sub">This record is newer than the chosen root; pick a later root below.</p> : <Skeleton className="h-40" />}
      </section>

      <section className="pq2-card" aria-labelledby="hw-timeline">
        <h2 id="hw-timeline" className="pq2-h2">Signed roots</h2>
        <p className="pq2-sub">Newest first. Pick one to verify it above. Each root extends the previous one; <code>/api/history/consistency</code> proves the earlier records were only appended to.</p>
        <ol className="hw-timeline" data-testid="hw-timeline">
          {list.map((r) => (
            <li key={r.n} className={r.n === chosen ? 'is-chosen' : ''}>
              <button type="button" onClick={() => setPick(r.n)} aria-pressed={r.n === chosen}>
                <b>Root {r.n}</b>
                <span>{new Date(r.issued_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })} · {r.trigger === 'pay' ? 'after a payment' : 'hourly'}</span>
                <span>{r.tree_size.toLocaleString('en-US')} records · block {Number(r.checkpoint.height).toLocaleString('en-US')}</span>
                <span className={`hw-state is-${r.anchor?.state ?? 'none'}`}>{r.anchor?.state === 'finalized' ? 'anchored' : r.anchor?.state === 'sent' ? 'anchor sent' : r.anchor?.state ?? 'no anchor'}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="pq2-card" aria-labelledby="hw-layers">
        <h2 id="hw-layers" className="pq2-h2">What each layer proves</h2>
        <table className="hw-table">
          <thead><tr><th>Layer</th><th>Signed by</th><th>Shows</th></tr></thead>
          <tbody>
            <tr><td>Payment record (PVOPQ2)</td><td>ML-DSA-65 + SLH-DSA-SHA2-128f</td><td>what the agent checked and paid</td></tr>
            <tr><td>History root (PVOHR1)</td><td>ML-DSA-65 + SLH-DSA-SHA2-192s</td><td>no record was removed, inserted or reordered</td></tr>
            <tr><td>Block checkpoint</td><td>inside PVOHR1</td><td>which Concordium blocks PayOnce relied on</td></tr>
            <tr><td>Owner key binding (PVOK2)</td><td>registry owner account + PQ possession</td><td>which agent owner stands behind the keys</td></tr>
            <tr><td>Concordium PQC Attestation Layer</td><td>Concordium validators (planned, January 2027)</td><td>the native witness; PayOnce adds it as a row when it ships</td></tr>
          </tbody>
        </table>
      </section>

      <section className="pq2-cli" aria-labelledby="hw-cli">
        <h2 id="hw-cli" className="pq2-h2">Check it without us</h2>
        <pre className="pq2-pre">{npx}</pre>
        <div className="pq2-row-btns"><CopyButton value={npx} label="command" /></div>
        <p className="pq2-sub">Pinned fingerprints (also in the verifier package and the repo): ML-DSA-65 <code className="pq2-mono">{short(HISTORY_PINS.ml_dsa_65)}</code>, SLH-DSA-SHA2-192s <code className="pq2-mono">{short(HISTORY_PINS.slh_dsa_sha2_192s)}</code>. Keys and owner bindings: <a href={`${API}/.well-known/agent-keys.json`} target="_blank" rel="noreferrer">/.well-known/agent-keys.json</a>. API: <a href={`${API}/api/history/roots`} target="_blank" rel="noreferrer">/api/history/roots</a>. Agents: MCP tool <code>check_pq_readiness</code>. Payment records: <Link to="/app/proof/quantum">PQ Bridge</Link>.</p>
      </section>
    </div>
  )
}
