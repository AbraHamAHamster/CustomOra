import bs58 from 'bs58'
import { generateMintSigner } from './vanity'

// The simulator intentionally releases the signer and shows a sample only.
self.onmessage = async () => {
  try {
    const { bytes, count } = await generateMintSigner('ora', {
      progress: (n) => self.postMessage({ count: n }),
    })
    self.postMessage({ count, address: bs58.encode(bytes) })
  } catch (err) {
    self.postMessage({
      error:
        err instanceof Error && err.message.startsWith('No match')
          ? err.message
          : 'Ed25519 requires a recent browser and a secure connection.',
    })
  }
}
