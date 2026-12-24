import type { Wallet, WalletAccount } from '@wallet-standard/base'
import bs58 from 'bs58'
import { type Intent, type Quote, decode64, encode64, proofMessage } from './launchApi'
import type { Spec } from './chain/assemble'
import type { Protocol } from './model'
import type { FeeReview } from './fees'
import type { Signers } from './chain/verify.worker'

export type Session = { wallet: Wallet; address: string }
export type Recovery = { id: string; spec: Spec; keys: Signers }
type Features = {
  'solana:signMessage'?: {
    signMessage: (i: {
      account: WalletAccount
      message: Uint8Array
    }) => Promise<{ signature: Uint8Array }[]>
  }
  'solana:signTransaction'?: {
    signTransaction: (i: {
      account: WalletAccount
      chain: 'solana:mainnet'
      transaction: Uint8Array
    }) => Promise<{ signedTransaction: Uint8Array }[]>
  }
}
function current({ wallet, address }: Session) {
  const features = wallet.features as Features
  const account = wallet.accounts.find((a) => a.address === address && a.chains.includes('solana:mainnet'))
  if (!account || !features['solana:signMessage'] || !features['solana:signTransaction'])
    throw Error('Connect a Solana mainnet wallet that supports message and transaction signing.')
  return {
    account,
    signMessage: features['solana:signMessage'],
    signTransaction: features['solana:signTransaction'],
  }
}
export async function authorize(session: Session, i: Intent) {
  const { account, signMessage } = current(session)
  if (i.creator !== session.address) throw Error('Reconnect the original wallet.')
  const [proof] = await signMessage.signMessage({ account, message: await proofMessage(i) })
  return bs58.encode(proof.signature)
}

export function work<T>(
  data: object,
  signal: AbortSignal,
  progress?: (n: number) => void,
  workerPath = '/sdk/live.js?v=3',
) {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(workerPath)
    const stop = () => {
      worker.terminate()
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      stop()
      reject(Error('Cancelled.'))
    }
    signal.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }) => {
      if (typeof data.count === 'number') {
        progress?.(data.count)
        return
      }
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data.value)
    }
    worker.onerror = () => {
      stop()
      reject(Error('Wallet verification unavailable. Reload the page.'))
    }
    worker.postMessage(data)
  })
}
export async function signClaim(session: Session, mint: string, review: FeeReview, signal: AbortSignal) {
  const creator = session.address
  const wire = decode64(
    await work<string>({ creator, mint, review }, signal, undefined, '/sdk/fees.js?v=1'),
  )
  signal.throwIfAborted()
  const account = session.wallet.accounts.find(
    (a) => a.address === creator && a.chains.includes('solana:mainnet'),
  )
  const signer = (session.wallet.features as Features)['solana:signTransaction']
  if (!account || !signer) throw Error('Reconnect a Solana mainnet wallet with transaction signing.')
  const original = wire.slice(65)
  const [response] = await signer.signTransaction({ account, chain: 'solana:mainnet', transaction: wire })
  signal.throwIfAborted()
  const signed = response?.signedTransaction
  if (
    !session.wallet.accounts.some((a) => a.address === creator) ||
    !signed ||
    signed[0] !== 1 ||
    signed.length !== original.length + 65 ||
    !original.every((byte, i) => byte === signed[i + 65])
  )
    throw Error('Wallet or transaction changed. Nothing submitted.')
  return { wire: encode64(signed), signature: bs58.encode(signed.slice(1, 65)) }
}

export async function approve(session: Session, record: Recovery, quote: Quote, signal: AbortSignal) {
  const { keys, spec } = record
  if (session.address !== spec.creator) throw Error('Reconnect the original wallet.')
  const wire = await work<string>({ action: 'verify', keys, spec, quote }, signal)
  signal.throwIfAborted()
  const { account, signTransaction } = current(session)
  const [result] = await signTransaction.signTransaction({
    account,
    chain: 'solana:mainnet',
    transaction: decode64(wire),
  })
  signal.throwIfAborted()
  const signed = result?.signedTransaction
  if (!signed || signed.length > 1232 || encode64(signed.slice(1 + signed[0] * 64)) !== quote.message)
    throw Error('Wallet changed the transaction. Nothing was submitted.')
  return encode64(signed)
}

// IndexedDB stores non-exportable mint/config CryptoKeys by structured clone.
// Never store a wallet key, signed wire transaction or plaintext secret.
export async function recovery(
  address: string,
  protocol: Protocol,
  update?: Recovery | { remove: string },
): Promise<Recovery | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('customora.pending', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('launch')
    req.onerror = () => reject(Error('Local recovery storage unavailable.'))
    req.onsuccess = () => resolve(req.result)
  })
  try {
    return await new Promise<Recovery | undefined>((resolve, reject) => {
      const tx = db.transaction('launch', update === undefined ? 'readonly' : 'readwrite')
      const store = tx.objectStore('launch')
      // The original app keyed pending jobs only by wallet. Keep those records
      // readable and never overwrite or delete a job from another venue or tab.
      const slot = address + '/' + protocol
      const legacy = store.get(address)
      const current = store.get(slot)
      let result: Recovery | undefined
      current.onsuccess = () => {
        const old = legacy.result as Recovery | undefined
        const key = old?.spec.d.protocol === protocol ? address : slot
        result = key === address ? old : current.result
        if (update === undefined) return
        if ('remove' in update) {
          if (result?.id === update.remove) {
            store.delete(key)
            result = undefined
          }
        } else if (result || update.spec.d.protocol !== protocol || update.spec.creator !== address) {
          tx.abort()
        } else {
          store.add(update, slot)
          result = update
        }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () =>
        reject(Error('Could not save recovery keys. Check storage or resume the other tab.'))
    })
  } finally {
    db.close()
  }
}
export async function logoPixels(src: string) {
  if (!src.startsWith('data:image/webp;base64,')) throw Error('Add a token logo first.')
  const img = new Image()
  img.src = src
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const c = canvas.getContext('2d')!
  c.drawImage(img, 0, 0, 256, 256)
  return encode64(new Uint8Array(c.getImageData(0, 0, 256, 256).data.buffer))
}
