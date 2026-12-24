// All token quantities on the wire are decimal strings in 1/1,000,000 token units.
export const claimLimit = 16
export type Batch = {
  sources: string[]
  fromMint: boolean
  amount: string
}
export type FeeBalance = {
  total: string
  count: number
  mintAmount: string
  partial: boolean
  batch: Batch
}
export type ClaimPlan = Batch & {
  blockhash: string
  createAccount: boolean
}
export type FeeReview = {
  plan: ClaimPlan
  destination: string
  fee: number
  rent: number
  validUntil: number
}
export type PendingFee = Pick<FeeReview, 'plan' | 'validUntil'> & { signature: string }
export type FeeStatus =
  { state: 'pending' | 'expired' | 'failed' } | { state: 'confirmed'; amount: string }

export function tokenUnits(amount: string) {
  if (!/^\d{1,20}$/.test(amount)) throw Error('Invalid token amount.')
  const v = BigInt(amount)
  const fraction = String(v % 1000000n)
    .padStart(6, '0')
    .replace(/0+$/, '')
  return (v / 1000000n).toLocaleString('en-US') + (fraction ? '.' + fraction : '')
}
