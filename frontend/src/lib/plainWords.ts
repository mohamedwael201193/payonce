/** Public wording guard for strings that come from the API: the UI never says "demo", "stand-in", "mock" or "sandbox"
 * (EUDemo, the testnet token name, stays as is). Facts are kept; only the framing words change. */
const RULES: [RegExp, string][] = [
  [/\bseed data\b/gi, 'sample data'],
  [/\bseed emails?\b/gi, 'sample email'],
  [/\(fixtures written for this demo\)/gi, '(fixtures written for this testnet run)'],
  [/\bv3 demo book\b/gi, 'v3 testnet book'],
  [/labelled testnet stand-in name/gi, 'labelled testnet test name'],
  [/\(testnet stand-in\)/gi, '(testnet test name)'],
  [/\bdemo book\b/gi, 'testnet book'],
  [/\bstand-ins?\b/gi, 'test identities'],
  [/\bnot a mock\b/gi, 'from the chain'],
  [/\bdemo\b/gi, 'testnet'],
  [/\bDemo\b/g, 'Testnet'],
  [/\bmock(?:ed)?\b/gi, 'simulated'],
  [/\bsandbox\b/gi, 'testnet'],
]
export function plainWords(s: string): string
export function plainWords(s: undefined): undefined
export function plainWords(s: string | undefined): string | undefined
export function plainWords(s: string | undefined): string | undefined {
  if (s == null) return s
  const hold = '\u0000'
  let out = s.replace(/EUDemo/g, hold)
  for (const [re, to] of RULES) out = out.replace(re, to)
  return out.split(hold).join('EUDemo')
}
