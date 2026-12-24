import { claimTransaction, feeDestination } from './fees'
import { encode64 } from '../launchApi'
import type { FeeReview } from '../fees'

self.onmessage = ({ data }: { data: { creator: string; mint: string; review: FeeReview } }) => {
  try {
    const { creator, mint, review } = data
    if (feeDestination(creator, mint).toBase58() !== review.destination) throw Error()
    const tx = claimTransaction(creator, mint, review.plan)
    postMessage({ value: encode64(tx.serialize({ requireAllSignatures: false })) })
  } catch {
    postMessage({ error: 'The withdrawal could not be verified. Refresh your balances.' })
  }
}
