// Only the final Base58 digits matter. 58^6 * 256 fits inside 53 bits.
const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export function matchesSuffix(bytes: Uint8Array, suffix: string) {
  if (!suffix || suffix.length > 6) return false
  let target = 0
  for (const char of suffix) {
    const n = alphabet.indexOf(char)
    if (n < 0) return false
    target = target * 58 + n
  }
  const modulus = 58 ** suffix.length
  let rem = 0
  for (const b of bytes) rem = (rem * 256 + b) % modulus
  return rem === target
}

// For integration code that needs the signer, run this in an isolated worker,
// retain the non-extractable key only until mint initialization is finalized,
// and release the worker on cancellation. The live flow uses IndexedDB for recovery.
export async function generateMintSigner(
  suffix: 'ora' | '',
  options: { signal?: AbortSignal; progress?: (count: number) => void; maxAttempts?: number } = {},
) {
  if (suffix !== '' && suffix !== 'ora') throw Error('Invalid mint suffix.')
  const limit = options.maxAttempts ?? 1_500_000
  const batch = suffix ? 32 : 1
  for (let i = 0; i < limit; i += batch) {
    options.signal?.throwIfAborted()
    const keys = await Promise.all(
      Array.from({ length: Math.min(limit - i, batch) }, async () => {
        const pair = (await crypto.subtle.generateKey('Ed25519', false, [
          'sign',
          'verify',
        ])) as CryptoKeyPair
        const bytes = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
        return { pair, bytes }
      }),
    )
    options.signal?.throwIfAborted()
    const match = keys.find((key) => !suffix || matchesSuffix(key.bytes, suffix))
    if (match) return { ...match, count: i + keys.length }
    if (i % 2048 === 0) options.progress?.(i + keys.length)
  }
  throw Error('No match this run. Try again.')
}
