// A verified receipt: what was paid, the real transactions, and the
// verifier's check list read from the chain right now. Used inline at the end
// of the pay flow and as the body of /app/receipt/:seller/:id, so both always
// say the same thing.
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { api } from '../lib/api'
import { COPY, receiptBookRef, verifierHeadline } from '../lib/copy'
import { formatUtcTime } from '../lib/format'
import { ApiError, type PayableFacts, type Receipt } from '../lib/types'
import type { PayableLookup } from '../lib/api'
import { useConfig } from '../hooks/useApi'
import { CheckRows, CheckRowsSkeleton } from './Checks'
import { InvoiceHashCheck } from './InvoiceHashCheck'
import { tidyAmount } from './format'
import { sellerName, type PayableKey, type SellerInfo } from './keys'
import { PUBLIC_API_BASE, receiptCommands } from './verifier'
import { PqSignatureRow } from './PqSignature'
import { CoSignRow } from './CoSignRow'
import '../shell/shell-pages.css'
import { Button, Card, CopyButton, ExplorerTx, KeyValue, Notice, StatusPill, useExplorerBase } from './ui'
import { MandateCaps } from '../shell/Mandate'
import { Address } from './Address'

export function receiptLookup(opts: { lookup?: PayableLookup; facts?: PayableFacts | null; receipt?: Receipt }): PayableLookup {
  const tx =
    opts.lookup?.tx ||
    (opts.facts?.status.kind === 'paid' ? opts.facts.status.payment_tx : undefined) ||
    opts.receipt?.txs?.[0]?.tx_hash
  const book = opts.lookup?.book || opts.facts?.book || opts.receipt?.book || undefined
  return { tx: tx || undefined, book: book || undefined }
}

export function ReceiptView({
  keyOf,
  receipt,
  facts,
  sellers,
  lookup,
}: {
  keyOf: PayableKey
  receipt: Receipt
  facts?: PayableFacts | null
  sellers: SellerInfo[]
  lookup?: PayableLookup
}) {
  const explorer = useExplorerBase()
  const config = useConfig()
  const lookupOf = receiptLookup({ lookup, facts, receipt })
  const verify = useQuery({
    queryKey: ['verify-after', keyOf.seller, keyOf.id, lookupOf.book, lookupOf.tx],
    queryFn: () => api.verify(keyOf.id, 'after_pay', undefined, keyOf.seller, lookupOf),
    retry: 1,
    staleTime: 30_000,
    refetchOnMount: 'always',
  })
  const cmd = receiptCommands({
    payableId: receipt.payable_id,
    seller: keyOf.seller,
    sellerOne: sellers[0]?.seller,
    txs: receipt.txs,
    apiBase: PUBLIC_API_BASE,
    book: lookupOf.book,
  })
  const result = verify.data

  return (
    <Card as="article" aria-labelledby={`receipt-${keyOf.id}-title`} className="flex flex-col gap-6" data-testid="receipt-view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`receipt-${keyOf.id}-title`} className="text-2xl font-medium tracking-[-0.01em] text-po-ink">
          Paid once
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone="ok">Testnet receipt</StatusPill>
          <CopyButton value={typeof window !== 'undefined' ? window.location.href : ''} label="link to this receipt" />
        </div>
      </div>

      <dl className="divide-y divide-po-line">
        <KeyValue label="Payable">
          {receipt.payable_id}, {sellerName(keyOf.seller, sellers)}
        </KeyValue>
        <KeyValue label="Amount">{tidyAmount(receipt.amount_display)}</KeyValue>
        <KeyValue label="Payee, from the chain">
          <Address value={receipt.payee} kind="account" label="payee account" expandable />
        </KeyValue>
        <KeyValue label="Paid from">
          {receipt.payer ? (
            <>
              <Address value={receipt.payer} kind="account" label="payer account" expandable />
              {receipt.payer_label && receipt.payer_label !== receipt.payer ? (
                <span className="text-sm text-po-grey"> ({receipt.payer_label})</span>
              ) : null}
            </>
          ) : (
            receipt.payer_label
          )}
        </KeyValue>
        {facts?.status.kind === 'paid' ? <KeyValue label="Paid at">{formatPaidAt(facts.status.paid_at)}</KeyValue> : null}
      </dl>

      <ol className="flex flex-col gap-0 border-l-2 border-po-line pl-5" aria-label="What happened, in order" data-testid="receipt-timeline">
        <TimelineItem title="Registered on chain" when={null}>
          The seller fixed the payee, the amount and the invoice fingerprint in the contract.
        </TimelineItem>
        <TimelineItem title="Checked before paying" when={null}>
          The agent compared the invoice with the chain: payee, fingerprint, status, due date.
        </TimelineItem>
        <TimelineItem title="Paid once" when={facts?.status.kind === 'paid' ? formatPaidAt(facts.status.paid_at) : null} done>
          {tidyAmount(receipt.amount_display)} went to the registered payee.{' '}
          {receipt.txs[0] ? <ExplorerTx hash={receipt.txs[0].tx_hash} base={explorer} /> : null}
          {receipt.txs[0] ? <>{' '}<Link className="underline font-semibold" to={`/accountability/${receipt.txs[0].tx_hash}`} data-testid="receipt-accountability">Who did what for this payment</Link></> : null}
        </TimelineItem>
        <TimelineItem title="Any second payment is refused" when={null} last>
          The contract now marks this invoice Paid, so another payment reverts. The checks below re-read the chain right now.
        </TimelineItem>
      </ol>

      <div>
        <h3 className="text-lg font-medium text-po-ink">Transactions</h3>
        <ul className="mt-2 flex flex-col">
          {receipt.txs.map((t) => (
            <li key={t.tx_hash} className="flex flex-wrap items-center gap-x-3">
              <span className="text-[15px] text-po-grey">{t.label}</span>
              <ExplorerTx hash={t.tx_hash} base={explorer} />
            </li>
          ))}
        </ul>
        {receipt.payment_tx_source === 'server_store' ? (
          <p className="mt-2 text-sm text-po-grey">
            The payment hash comes from the receipt record and is matched against the transaction on chain.
            Check the payee's history on the explorer to confirm it.
          </p>
        ) : null}
      </div>

      <MandateCaps compact receipt={receipt} />

      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-medium text-po-ink">Checked against the chain now</h3>
          <Button small onClick={() => void verify.refetch()} busy={verify.isFetching}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Check again
          </Button>
        </div>
        <div className="mt-3 flex flex-col gap-3" aria-live="polite">
          {verify.isLoading ? (
            <CheckRowsSkeleton />
          ) : verify.isError ? (
            <Notice tone="error">
              {verify.error instanceof ApiError
                ? verify.error.body.message
                : 'The verifier could not finish.'}{' '}
              The transaction links above are still correct.
            </Notice>
          ) : result ? (
            <>
              <p className="text-[15px] text-po-ink" data-testid="verifier-line">
                {verifierHeadline(result, formatUtcTime(result.checked_at))}
              </p>
              <details>
                <summary className="cursor-pointer text-[15px] text-po-grey">Show every check</summary>
                <div className="mt-3"><CheckRows result={result} /></div>
              </details>
              {facts?.doc_sha256 ? <div className="mt-3"><InvoiceHashCheck onChainHash={facts.doc_sha256} /></div> : null}
            </>
          ) : null}
        </div>
      </div>

      {receipt.txs.length ? (
        <div className="receipt-cli min-w-0 w-full">
          <h3 className="text-lg font-medium text-po-ink">Check it without us</h3>
          <p className="mt-1 text-[15px] text-po-grey">One command, no clone and no account. It reads the chain and the public record, and needs no keys.</p>
          <pre className="receipt-cli__pre mt-3" data-testid="npx-verifier-command">{`npx -y payonce-pq-verify receipt --tx ${receipt.txs[receipt.txs.length - 1].tx_hash}`}</pre>
          <div className="mt-3">
            <CopyButton value={`npx -y payonce-pq-verify receipt --tx ${receipt.txs[receipt.txs.length - 1].tx_hash}`} label="npx command" />
          </div>
          {cmd ? (
            <details className="mt-4">
              <summary className="cursor-pointer text-[15px] text-po-grey">Full payable check from the repository</summary>
              <p className="mt-1 text-[15px] text-po-grey">
                From the <code className="po-code">api/</code> folder, after <code className="po-code">npm install</code> there and in <code className="po-code">backend/</code>. The first line downloads the registered invoice text.
              </p>
              <pre className="receipt-cli__pre mt-3" data-testid="verifier-command">{cmd}</pre>
              <div className="mt-3"><CopyButton value={cmd} label="verifier command" /></div>
            </details>
          ) : null}
        </div>
      ) : null}

      <CoSignRow payableId={receipt.payable_id} seller={receipt.seller ?? null} />

      <PqSignatureRow txs={[(receipt as Receipt & { pq?: { payment_tx?: string | null } | null }).pq?.payment_tx, ...receipt.txs.filter((t) => /payment|transfer|pay_ccd/i.test(t.label)).map((t) => t.tx_hash)].filter((t): t is string => !!t)} />

      <p className="border-t border-po-line pt-4 text-sm text-po-grey" data-testid="receipt-footer">
        {COPY.receiptFooter}
        {receiptBookRef(facts, receipt)
          ? ` Registry ${receiptBookRef(facts, receipt)}, verifier ${config.data?.verifier.file ?? 'verify-payable-v2.mjs'}.`
          : config.data?.verifier.file
            ? ` Verifier ${config.data.verifier.file}.`
            : ''}
      </p>
    </Card>
  )
}

function formatPaidAt(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`
}

function TimelineItem({ title, when, children, done, last }: { title: string; when: string | null; children: React.ReactNode; done?: boolean; last?: boolean }) {
  return (
    <li className={`relative ${last ? '' : 'pb-5'}`}>
      <span aria-hidden className={`absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 ${done ? 'border-po-ok bg-po-ok' : 'border-po-line-strong bg-po-surface'}`} />
      <p className="text-[17px] font-medium text-po-ink">
        {title}
        {when ? <span className="ml-2 text-[15px] font-normal text-po-grey">{when}</span> : null}
      </p>
      <p className="text-[15px] text-po-grey">{children}</p>
    </li>
  )
}
