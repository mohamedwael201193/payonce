// Q8: five fast clicks on Next advance one chapter at most, and Next stays locked until the live check has answered.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

configure({ asyncUtilTimeout: 6000 })

let release: () => void = () => {}
vi.mock('../dash/contracts', async (orig) => {
  const m = await orig<typeof import('../dash/contracts')>()
  return {
    ...m,
    dashApi: {
      ...m.dashApi,
      checkPayee: () => new Promise((res) => {
        release = () => res({ verdict: 'MATCH', checks: [], verified_name: 'PayOnce Labs', checked_at: '2026-12-09T08:00:00Z' })
      }),
    },
  }
})
vi.mock('../shell/contractPreview', async (orig) => {
  const m = await orig<typeof import('../shell/contractPreview')>()
  return { ...m, useContractPreview: () => ({ data: undefined, isError: false, isLoading: true }) }
})
vi.mock('framer-motion', async (orig) => {
  const m = await orig<typeof import('framer-motion')>()
  return { ...m, useReducedMotion: () => true }
})

import { TryTour } from './TryTour'

const mount = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter><TryTour /></MemoryRouter></QueryClientProvider>)
}
const chapter = () => document.querySelector('.tt-dot.is-now') as HTMLElement
const index = () => Array.from(document.querySelectorAll('.tt-dot')).indexOf(chapter())

describe('/try Next button', () => {
  beforeEach(() => { release = () => {} })

  it('five fast clicks move one chapter, never skip', async () => {
    mount()
    const next = screen.getByTestId('try-next')
    for (let n = 0; n < 5; n++) fireEvent.click(next)
    expect(index()).toBe(1)
  })

  it('stays locked while the live check is pending, then unlocks with its result on screen', async () => {
    mount()
    fireEvent.click(screen.getByTestId('try-next')) // now chapter 1: the 4 verdicts (live check pending)
    await waitFor(() => expect((screen.getByTestId('try-next') as HTMLButtonElement).disabled).toBe(true))
    for (let n = 0; n < 5; n++) fireEvent.click(screen.getByTestId('try-next'))
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(index()).toBe(1)
    await act(async () => { release() })
    await waitFor(() => expect((screen.getByTestId('try-next') as HTMLButtonElement).disabled).toBe(false))
    expect(screen.getByText('Match')).toBeTruthy()
  })

  it('Enter outside a control acts like the button, with the same lock', async () => {
    mount()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(index()).toBe(1)
  })
})
