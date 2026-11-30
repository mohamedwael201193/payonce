// The Run-it flow as plain data: the steps. Kept free of React so it is unit-tested on its own.
// The check result is the v3 check_payee answer (dash/contracts.ts CheckPayee), read as the four EU outcomes.

export const STEPS = ['Payer', 'Invoice', 'Check', 'Approve', 'Paid once'] as const
export type StepIndex = 0 | 1 | 2 | 3 | 4

/** An account that is not a bound payee: the dashboard's "pay someone else" example. */
export const FAKE_PAYEE = '3kBx2h5Y8v3TfqmRZ3BmvNwKUX4ZRVJcVLRsC9cBRwLX9pYgyR'
