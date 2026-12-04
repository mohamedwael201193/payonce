import { useCallback, useState } from 'react'
import { COPY } from '../lib/copy'
import { hashesMatch, sha256HexOfBytes } from './invoiceHash'

export function InvoiceHashCheck({ onChainHash }: { onChainHash: string }) {
  const [dragging, setDragging] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState<{ name: string; hash: string; ok: boolean } | null>(null)

  const onFile = useCallback(async (file: File | undefined) => {
    if (!file) return
    setErr('')
    try {
      const hash = await sha256HexOfBytes(await file.arrayBuffer())
      setResult({ name: file.name, hash, ok: hashesMatch(hash, onChainHash) })
    } catch {
      setErr('This browser could not hash the file.')
      setResult(null)
    }
  }, [onChainHash])

  return (
    <div className="invoice-hash-check" data-testid="invoice-hash-check">
      <p className="text-[15px] font-medium text-po-ink">{COPY.dropInvoice}</p>
      <p className="mt-1 text-sm text-po-grey">{COPY.dropInvoiceHint}</p>
      <label
        className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-[10px] border border-dashed px-4 py-6 text-[15px] text-po-grey ${dragging ? 'border-po-ink bg-po-sunken' : 'border-po-line bg-po-surface'}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void onFile(e.dataTransfer.files?.[0]) }}
      >
        <input type="file" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
        Choose or drop the invoice file
      </label>
      {err ? <p className="mt-2 text-sm text-po-bad">{err}</p> : null}
      {result ? (
        <p className={`mt-2 text-[15px] ${result.ok ? 'text-po-ok' : 'text-po-bad'}`} data-testid="invoice-hash-result">
          {result.ok ? 'Pass' : 'Fail'} — SHA-256 of {result.name} {result.ok ? 'matches' : 'does not match'} the on-chain document hash.
        </p>
      ) : null}
    </div>
  )
}
