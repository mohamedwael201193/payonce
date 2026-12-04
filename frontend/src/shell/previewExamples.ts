// The four one-click examples for "Preview before you pay", one per verdict, on the PayOnce Labs demo account.
export const DEMO_ACCOUNT = '42jaZZgd69oXcGWPNjCjYfcbe4Z2fyewYAwyfFBHZLqVzmRjNB'
const UNPROVEN_ACCOUNT = '3cjnRyk51g6b3ox6Ez64KrFxC69TCjthnxKL2PDTA5q6rvJh8n'
export const PREVIEW_EXAMPLES = [
  { label: 'The real payee · Match', payee: DEMO_ACCOUNT, name: 'PayOnce Labs', seller: DEMO_ACCOUNT },
  { label: 'A lookalike · Close match', payee: DEMO_ACCOUNT, name: 'PayOnce Lab', seller: DEMO_ACCOUNT },
  { label: 'Another company · No match', payee: DEMO_ACCOUNT, name: 'Acme Corp', seller: DEMO_ACCOUNT },
  { label: 'An unproven account · Not possible', payee: UNPROVEN_ACCOUNT, name: 'PayOnce Labs', seller: DEMO_ACCOUNT },
]
