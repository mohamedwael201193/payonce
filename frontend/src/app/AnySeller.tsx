// A link that names a payable number but no seller (shared before payables were
// keyed by seller). The number alone can name two invoices, so it is resolved
// against the registry list: one match opens it, several ask which seller.
import { Link, Navigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { walletApi } from '../wallet/api'
import { useAppData, useSellers } from './hooks'
import { sellerName, type PayableKey } from './keys'
import { Notice, Skeleton } from './ui'

export const ANY_SELLER = 'any'

export function AnySeller({ id, to }: { id: number; to: (k: PayableKey) => string }) {
  const data = useAppData()
  const dir = useSellers()
  const matches = data.source === 'loading' ? [] : data.items.filter((i) => i.payable_id === id)
  // Not on the open-invoice list (for example a paid receipt on another book): the API resolves the number across books.
  const api = useQuery({
    queryKey: ['receipt-any', id],
    enabled: data.source !== 'loading' && matches.length === 0,
    queryFn: () => walletApi<{ seller?: string; book_index?: string }>(`/api/receipts/${id}`),
    retry: 1,
    staleTime: 300_000,
  })
  if (data.source === 'loading') return <Skeleton className="h-[160px] w-full" />
  if (matches.length === 1) return <Navigate to={to({ seller: matches[0].seller, id })} replace />
  if (matches.length === 0) {
    if (api.isLoading) return <Skeleton className="h-[160px] w-full" />
    if (api.data?.seller) return <Navigate to={`${to({ seller: api.data.seller, id })}${api.data.book_index ? `?book=${api.data.book_index}` : ''}`} replace />
    return <Notice tone="error">No receipt number {id} was found. Check the link, or pick one from the invoices.</Notice>
  }
  return (
    <Notice tone="info">
      <p>Invoice number {id} exists for more than one seller. Which one do you mean?</p>
      <ul className="mt-2 flex flex-col gap-1">
        {matches.map((m) => (
          <li key={m.seller}>
            <Link className="font-medium text-po-accent-ink underline" to={to({ seller: m.seller, id })}>
              {sellerName(m.seller, dir.sellers)}, payable {id}
            </Link>
          </li>
        ))}
      </ul>
    </Notice>
  )
}
