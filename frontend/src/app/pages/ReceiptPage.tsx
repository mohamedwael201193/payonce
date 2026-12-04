import { markJourney } from '../../shell/journeyProgress'
// Receipt: a deep link by (seller, id). It works for any paid payable, in any
// browser, whether or not it was paid in this session: the receipt and the
// payable are both read from the API with the seller in the query, and the
// verifier list is re-run live. A full seller address in the link resolves on its own
// (no seller-list dependency), and if a live read fails the last good copy is shown
// (saved in this browser, or bundled for the receipts the landing links to) with a Retry.
import { useEffect, useState } from 'react'
import { useWallet } from '../../wallet/WalletContext'
import { readSessionJourney } from '../../shell/journeyProgress'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useReceipt } from '../../hooks/useApi'
import { usePayable } from '../../hooks/useApi'
import { ApiError } from '../../lib/types'
import { ReceiptView } from '../ReceiptView'
import { markMilestone, useDocumentTitle, useSellers } from '../hooks'
import { parseKeyPath, parseReceiptInput, resolveSeller, sellerName, type PayableKey } from '../keys'
import { ANY_SELLER, AnySeller } from '../AnySeller'
import { receiptPath } from '../keys'
import { Button, ButtonLink, EmptyState, Notice, PageHeader, Skeleton } from '../ui'
import { listedReceipts, saveReceipt, savedReceipt } from '../receiptCache'
import { formatUtcDateTime } from '../../lib/format'


function ReceiptHome() {
  const nav = useNavigate()
  const dir = useSellers()
  const [raw, setRaw] = useState('')
  const [err, setErr] = useState('')
  const listed = listedReceipts()
  const open = (e: React.FormEvent) => {
    e.preventDefault()
    const p = parseReceiptInput(raw)
    if (!p || p.tx) {
      setErr('Paste a receipt link or seller/id, for example /app/receipt/<account>/<id>.')
      return
    }
    const seller = p.sellerParam ? (resolveSeller(p.sellerParam, dir.sellers) ?? (p.sellerParam.length >= 50 ? p.sellerParam : null)) : (dir.sellers[0]?.seller ?? null)
    if (!seller) {
      setErr('Include the seller account as well as the payable id.')
      return
    }
    const q = new URLSearchParams()
    if (p.tx) q.set('tx', p.tx)
    if (p.book) q.set('book', p.book)
    const qs = q.toString()
    nav(`/app/receipt/${encodeURIComponent(seller)}/${p.id}${qs ? `?${qs}` : ''}`)
  }
  return (
    <div className="flex flex-col gap-6" data-testid="receipt-home">
      <p>Paste a receipt link, or a seller account and payable id, to verify it against the chain.</p>
      <form onSubmit={open} className="flex flex-col gap-3" data-testid="receipt-open-form">
        <label className="flex flex-col gap-1">
          <span>Receipt link or id</span>
          <input value={raw} onChange={(e) => { setRaw(e.target.value); setErr('') }} placeholder="/app/receipt/&lt;account&gt;/187742641995" aria-label="Receipt link or id" spellCheck={false} className="w-full" />
        </label>
        {err ? <Notice tone="error">{err}</Notice> : null}
        <Button type="submit" variant="primary">Verify receipt</Button>
      </form>
      {listed.length ? (
        <div>
          <h2>Receipts in this browser</h2>
          <ul className="flex flex-col gap-2" data-testid="receipt-list">
            {listed.map((row) => (
              <li key={`${row.seller}:${row.id}`}>
                <Link to={`/app/receipt/${encodeURIComponent(row.seller)}/${row.id}`}>Payable {row.id} · {sellerName(row.seller, dir.sellers)}</Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p data-testid="receipts-empty">No receipts saved in this browser yet. Pay an invoice and its receipt will appear here.</p>
      )}
    </div>
  )
}


function ReceiptSkeleton({ id, facts }: { id: number; facts?: { status?: { kind: string }; amount_display?: string } | null }) {
  return (
    <div className="flex flex-col gap-4" data-testid="receipt-skeleton" aria-busy="true">
      <p className="m-0 text-[15px] text-po-ink">
        {facts?.status?.kind === 'paid'
          ? <>Paid once{facts.amount_display ? <> · {facts.amount_display}</> : null} · payable {id}. Loading the verified receipt…</>
          : <>Loading receipt for payable {id}…</>}
      </p>
      <Skeleton className="h-[72px] w-full" />
      <Skeleton className="h-[200px] w-full" />
      <Skeleton className="h-[140px] w-full" />
    </div>
  )
}

export function ReceiptPage() {
  const [params] = useSearchParams()
  const lookup = { tx: params.get('tx') || undefined, book: params.get('book') || undefined }
  const splat = useParams()['*']
  const dir = useSellers()
  const parsed = parseKeyPath(splat)
  const seller = parsed ? resolveSeller(parsed.sellerParam, dir.sellers) : null
  const key: PayableKey | null = parsed && seller ? { seller, id: parsed.id } : null
  useDocumentTitle(parsed ? `Receipt ${parsed.id} - PayOnce` : 'Receipt - PayOnce')

  const payable = usePayable(key?.id ?? null, key?.seller, true, lookup)
  const receipt = useReceipt(key?.id ?? null, key?.seller, lookup)
  const paid = payable.data?.status.kind === 'paid'
  const acct = useWallet().session?.account ?? null

  useEffect(() => {
    if (paid && receipt.data) {
      markMilestone('receipt')
      if (receipt.data.payer && acct && receipt.data.payer === acct) {
        markJourney('receipt', acct, { earlier: !readSessionJourney(acct).includes('pay') })
      }
    }
    if (key && paid && receipt.data && payable.data && payable.data.seller === key.seller) saveReceipt(key.seller, key.id, payable.data, receipt.data)
  }, [paid, receipt.data, payable.data, key?.seller, key?.id, acct]) // eslint-disable-line react-hooks/exhaustive-deps

  const saved = key ? savedReceipt(key.seller, key.id) : null
  const liveFailed = (payable.isError && !payable.data) || (paid && receipt.isError && !receipt.data)
  const retry = () => {
    void payable.refetch()
    void receipt.refetch()
  }

  const title = parsed ? `Receipt for payable ${parsed.id}` : 'Receipt'
  const sellerLine = key ? sellerName(key.seller, dir.sellers) : undefined

  let body
  if (!parsed) {
    body = <ReceiptHome />
  } else if (parsed.sellerParam === ANY_SELLER) {
    body = <AnySeller id={parsed.id} to={receiptPath} />
  } else if (!seller) {
    body = dir.error ? (
      <Notice tone="error">This link names seller &ldquo;{parsed.sellerParam.slice(0, 24)}&rdquo;, which is not a full account address, and the seller list could not be loaded to look it up. Try again in a moment.</Notice>
    ) : dir.ready ? (
      <Notice tone="error">No seller matches &ldquo;{parsed.sellerParam.slice(0, 24)}&rdquo;. Check the receipt link.</Notice>
    ) : (
      <Skeleton className="h-[240px] w-full" />
    )
  } else if (saved && (liveFailed || payable.isLoading || (paid && receipt.isLoading))) {
    // Never a blank wait for a receipt we already know: show the saved copy while the live read runs or fails.
    const loading = !liveFailed
    body = (
      <div className="flex flex-col gap-4">
        <Notice
          tone="info"
          action={
            loading ? undefined : (
              <Button size="sm" onClick={retry}>
                Retry live read
              </Button>
            )
          }
        >
          {loading ? 'Reading the testnet live. Meanwhile this is the copy saved' : 'The testnet read is slow right now, so this is the copy saved'} {saved.source === 'bundled' ? 'with the site' : 'in this browser'} at{' '}
          {formatUtcDateTime(saved.saved_at)}. The payment itself is final on chain.
        </Notice>
        <ReceiptView keyOf={key!} receipt={saved.receipt} facts={saved.payable} sellers={dir.sellers} lookup={lookup} />
      </div>
    )
  } else if (payable.isLoading) {
    body = <ReceiptSkeleton id={parsed.id} />
  } else if (payable.isError || !payable.data) {
    body = (
      <Notice
        tone="error"
        action={
          <Button size="sm" onClick={retry}>
            Retry
          </Button>
        }
      >
        {payable.error instanceof ApiError ? payable.error.body.message : 'No payable with this number is on the test registry.'}
      </Notice>
    )
  } else if (payable.data.seller !== seller) {
    body = (
      <Notice tone="error">
        This payable belongs to a different seller than the link asked for, so it is not shown. Check the receipt link.
      </Notice>
    )
  } else if (!paid) {
    body = (
      <EmptyState
        title="Not paid yet"
        action={
          <ButtonLink to={`/app?invoice=${key!.id}&seller=${encodeURIComponent(key!.seller)}`} variant="primary">
            Pay this invoice
          </ButtonLink>
        }
      >
        Invoice {payable.data.payable_id} from {sellerLine} can be paid once. This page keeps checking the chain, and its receipt appears here when the payment lands.
      </EmptyState>
    )
  } else if (receipt.isLoading) {
    body = <ReceiptSkeleton id={parsed.id} facts={payable.data} />
  } else if (receipt.isError || !receipt.data) {
    body = (
      <Notice
        tone="error"
        action={
          <Button size="sm" onClick={retry}>
            Retry
          </Button>
        }
      >
        {receipt.error instanceof ApiError ? receipt.error.body.message : 'The receipt could not be loaded.'} The payment is
        recorded on chain; try again in a moment.
      </Notice>
    )
  } else if (receipt.data.seller && receipt.data.seller !== seller) {
    body = (
      <Notice tone="error">
        This receipt belongs to a different seller than the link asked for, so it is not shown. Check the receipt link.
      </Notice>
    )
  } else {
    body = <ReceiptView keyOf={key!} receipt={receipt.data} facts={payable.data} sellers={dir.sellers} lookup={lookup} />
  }

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb">
        <Link to="/app" className="inline-flex min-h-[44px] items-center text-[15px] text-po-grey underline decoration-po-line-strong">
          Overview
        </Link>
      </nav>
      <PageHeader title={title} lead={sellerLine ? `${sellerLine}. Read from the testnet.` : undefined} />
      {body}
    </div>
  )
}
