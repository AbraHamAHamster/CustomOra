import type { LaunchReceipt } from './launchRegistry'
import type { Launch } from './model'

export type Profile = Pick<
  Launch,
  'description' | 'website' | 'twitter' | 'telegram' | 'target' | 'shape' | 'bend' | 'lock' | 'sell'
> & {
  creator: string
  cloudLogo: boolean
}
export type PoolState = {
  launchPool: string
  marketPool: string
  raised: number
  target: number
  status: 'active' | 'migrating' | 'migrated'
  priceSol: number
  observed: number
}
export type Tx = { signature: string; time: number | null }
export type Market = { receipt: LaunchReceipt; profile: Profile; chain: PoolState | null; activity: Tx[] }
