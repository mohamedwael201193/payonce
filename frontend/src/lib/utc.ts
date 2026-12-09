// One way to show a time: always UTC, always labelled. Never a bare or browser-local time.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const p2 = (n: number) => String(n).padStart(2, '0')

export function utcStamp(iso: string | number | Date | null | undefined, opts: { seconds?: boolean; year?: boolean } = {}): string {
  if (iso == null || iso === '') return ''
  const d = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(d.getTime())) return typeof iso === 'string' ? iso : ''
  const day = `${d.getUTCDate()} ${MON[d.getUTCMonth()]}${opts.year ? ` ${d.getUTCFullYear()}` : ''}`
  const time = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}${opts.seconds ? `:${p2(d.getUTCSeconds())}` : ''}`
  return `${day}, ${time} UTC`
}

export function utcClock(iso: string | number | Date | null | undefined): string {
  if (iso == null || iso === '') return ''
  const d = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())} UTC`
}
