import { markJourney } from '../../shell/journeyProgress'
// Receipt: a deep link by (seller, id). It works for any paid payable, in any
// browser, whether or not it was paid in this session: the receipt and the
// payable are both read from the API with the seller in the query, and the
// verifier list is re-run live. A full seller address in the link resolves on its own
// (no seller-list dependency), and if a live read fails the last good copy is shown
// (saved in this browser, or bundled for the receipts the landing links to) with a Retry.
import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useReceipt } from '../../hooks/useApi'
import { usePayable } from '../../hooks/useApi'
import { ApiError } from '../../lib/types'
import { ReceiptView } from '../ReceiptView'
import { markMilestone, useDocumentTitle, useSellers } from '../hooks'
import { parseKeyPath, resolveSeller, sellerName, type PayableKey } from '../keys'
import { ANY_SELLER, AnySeller } from '../AnySeller'
import { receiptPath } from '../keys'
import { Button, ButtonLink, EmptyState, Notice, PageHeader, Skeleton } from '../ui'
import { saveReceipt, savedReceipt } from '../receiptCache'
import { formatUtcDateTime } from '../../lib/format'

export function ReceiptPage() {
  const splat = useParams()['*']
  const dir = useSellers()
  const parsed = parseKeyPath(splat)
  const seller = parsed ? resolveSeller(parsed.sellerParam, dir.sellers) : null
  const key: PayableKey | null = parsed && seller ? { seller, id: parsed.id } : null
  useDocumentTitle(parsed ? `Receipt ${parsed.id} - PayOnce` : 'Receipt - PayOnce')

  const payable = usePayable(key?.id ?? null, key?.seller, true)
  const receipt = useReceipt(key?.id ?? null, key?.seller)
  const paid = payable.data?.status.kind === 'paid'

  useEffect(() => {
    if (paid && receipt.data) { markMilestone('receipt'); markJourney('receipt') }
    if (key && paid && receipt.data && payable.data && payable.data.seller === key.seller) saveReceipt(key.seller, key.id, payable.data, receipt.data)
  }, [paid, receipt.data, payable.data, key?.seller, key?.id]) // eslint-disable-line react-hooks/exhaustive-deps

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
    body = (
      <EmptyState
        title="This receipt link is incomplete"
        action={
          <ButtonLink to="/app" variant="primary">
            Run it on an invoice
          </ButtonLink>
        }
      >
        A receipt link names a seller and an invoice number, like /app/receipt/1/10. Pay an invoice and its receipt link appears.
      </EmptyState>
    )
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
        <ReceiptView keyOf={key!} receipt={saved.receipt} facts={saved.payable} sellers={dir.sellers} />
      </div>
    )
  } else if (payable.isLoading) {
    body = <Skeleton className="h-[320px] w-full" />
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
    body = <Skeleton className="h-[320px] w-full" />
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
    body = <ReceiptView keyOf={key!} receipt={receipt.data} facts={payable.data} sellers={dir.sellers} />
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
