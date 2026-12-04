/** SHA-256 of bytes in the browser (or Node), lowercase hex. */
export async function sha256HexOfBytes(data: ArrayBuffer | Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('This browser cannot hash the file.')
  const src: BufferSource = data instanceof Uint8Array ? data.slice() : data
  const hash = await subtle.digest('SHA-256', src)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function hashesMatch(a: string, b: string): boolean {
  const n = (s: string) => s.replace(/^0x/i, '').trim().toLowerCase()
  return n(a).length === 64 && n(a) === n(b)
}
