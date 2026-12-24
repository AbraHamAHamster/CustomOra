import { TOKEN_2022_PROGRAM_ID, unpackMint, getTransferFeeConfig } from '@solana/spl-token'
import { Connection, PublicKey } from '@solana/web3.js'
import {
  createDbcProgram,
  deriveDbcPoolAddress,
  deriveDammV2PoolAddress,
  DAMM_V2_MIGRATION_FEE_ADDRESS,
  MigrationFeeOption,
  DYNAMIC_BONDING_CURVE_PROGRAM_ID,
  getPriceFromSqrtPrice,
  type VirtualPool,
} from '@meteora-ag/dynamic-bonding-curve-sdk'
import {
  LAUNCHPAD_PROGRAM,
  LAUNCHPAD_PLATFORM,
  LAUNCHPAD_CONFIG,
  LaunchpadPool,
  PlatformConfig,
  getPdaLaunchpadPoolId,
  getCpmmPdaPoolId,
  CREATE_CPMM_POOL_PROGRAM,
} from '@raydium-io/raydium-sdk-v2'
import { parseRegistry, validMint, validSignature } from '../src/launchRegistry'
import { WSOL, metadataIssues } from '../src/model'
import type { Spec } from '../src/chain/assemble'
import type { Market, PoolState, Tx } from '../src/marketTypes'
import { mainnetGenesis } from './launches'
import { profileUrl } from './pinata'

const sol = new PublicKey(WSOL)
export function poolKey(s: Spec) {
  const m = new PublicKey(s.mint)
  return s.d.protocol === 'meteora'
    ? deriveDbcPoolAddress(sol, m, new PublicKey(s.config))
    : getPdaLaunchpadPoolId(LAUNCHPAD_PROGRAM, m, sol).publicKey
}

// The server chooses all addresses from the finalized job. Never accept a pool,
// RPC method, config or launch parameters from a market page request.
export async function readPool(s: Spec, rpc: Connection): Promise<PoolState> {
  if ((await rpc.getGenesisHash()) !== mainnetGenesis) throw Error('Network mismatch')
  const mint = new PublicKey(s.mint),
    pool = poolKey(s)
  const meteora = s.d.protocol === 'meteora'
  const [a, b, mintInfo] = await rpc.getMultipleAccountsInfo(
    [pool, meteora ? new PublicKey(s.config) : LAUNCHPAD_PLATFORM, ...(s.d.taxBps ? [mint] : [])],
    'confirmed',
  )
  if (!a || !b) throw Error('Missing pool')
  let raised: number,
    target: number,
    priceSol: number,
    migrated: boolean,
    waiting = false
  let market = pool
  if (meteora) {
    if (
      !a.owner.equals(DYNAMIC_BONDING_CURVE_PROGRAM_ID) ||
      !b.owner.equals(DYNAMIC_BONDING_CURVE_PROGRAM_ID)
    )
      throw Error('Wrong program')
    const coder = createDbcProgram(rpc, 'confirmed').coder.accounts
    const state = coder.decode<VirtualPool>('virtualPool', a.data).poolState
    const cfg = coder.decode('poolConfig', b.data)
    if (
      !state.baseMint.equals(mint) ||
      state.creator.toBase58() !== s.creator ||
      state.config.toBase58() !== s.config ||
      !cfg.quoteMint.equals(sol)
    )
      throw Error('Wrong curve')
    if (s.d.taxBps) {
      const fees = getTransferFeeConfig(unpackMint(mint, mintInfo, TOKEN_2022_PROGRAM_ID))
      if (
        !fees ||
        !fees.transferFeeConfigAuthority.equals(PublicKey.default) ||
        fees.withdrawWithheldAuthority.toBase58() !== s.creator ||
        ![fees.olderTransferFee, fees.newerTransferFee].every(
          (f) => f.transferFeeBasisPoints === s.d.taxBps && f.maximumFee === 0xffffffffffffffffn,
        )
      )
        throw Error('Transfer tax mismatch')
    }
    raised = state.quoteReserve.toNumber() / 1e9
    target = cfg.migrationQuoteThreshold.toNumber() / 1e9
    priceSol = Number(getPriceFromSqrtPrice(state.sqrtPrice, 6, 9))
    migrated = state.isMigrated === 1
    waiting = state.migrationProgress > 0
    if (migrated) {
      const fee =
        DAMM_V2_MIGRATION_FEE_ADDRESS[
          s.d.taxBps ? MigrationFeeOption.Customizable : MigrationFeeOption.FixedBps25
        ]
      market = deriveDammV2PoolAddress(fee, mint, sol)
    }
  } else {
    if (!a.owner.equals(LAUNCHPAD_PROGRAM) || !b.owner.equals(LAUNCHPAD_PROGRAM))
      throw Error('Wrong program')
    const state = LaunchpadPool.decode(a.data)
    if (
      !state.mintA.equals(mint) ||
      !state.mintB.equals(sol) ||
      state.creator.toBase58() !== s.creator ||
      !state.configId.equals(LAUNCHPAD_CONFIG) ||
      !state.platformId.equals(LAUNCHPAD_PLATFORM) ||
      state.status > 2
    )
      throw Error('Wrong curve')
    raised = state.realB.toNumber() / 1e9
    target = state.totalFundRaisingB.toNumber() / 1e9
    priceSol =
      Number(state.virtualB.add(state.realB).toString()) /
      Number(state.virtualA.sub(state.realA).toString()) /
      1000
    migrated = state.status === 2
    waiting = state.status === 1
    if (migrated) {
      const [x, y] = [mint, sol].sort((l, r) => l.toBuffer().compare(r.toBuffer()))
      market = getCpmmPdaPoolId(
        CREATE_CPMM_POOL_PROGRAM,
        PlatformConfig.decode(b.data).cpConfigId,
        x,
        y,
      ).publicKey
    }
  }
  if (target !== s.d.target || target <= 0 || !Number.isFinite(raised) || raised < 0)
    throw Error('Invalid reserve')
  if (!migrated && (!Number.isFinite(priceSol) || priceSol <= 0)) throw Error('Invalid price')
  return {
    launchPool: pool.toBase58(),
    marketPool: market.toBase58(),
    raised: migrated ? target : raised,
    target,
    status: migrated ? 'migrated' : waiting || raised >= target ? 'migrating' : 'active',
    priceSol: migrated ? 0 : priceSol,
    observed: Date.now(),
  }
}

export async function lookupMarket(
  base: string,
  key: string,
  mint: string,
  rpc: Connection,
  request: typeof fetch = fetch,
): Promise<Market | null> {
  if (!validMint(mint)) return null
  if (!base || !key) throw Error('Missing settings')
  const query = new URLSearchParams({
    mint: 'eq.' + mint,
    receipt: 'not.is.null',
    select: 'receipt,spec:body->spec,uri:body->>uri',
    limit: '1',
  })
  const response = await request(base + '/rest/v1/customora_jobs?' + query, {
    headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }) },
    redirect: 'error',
    signal: AbortSignal.timeout(6500),
  })
  if (!response.ok) throw Error('Registry offline')
  const [row] = await response.json()
  if (!row?.receipt) return null
  const [receipt] = parseRegistry({
    network: 'mainnet-beta',
    source: 'customora',
    version: 1,
    launches: [row.receipt],
  })
  const spec: Spec = row.spec
  if (
    receipt.mint !== mint ||
    spec.mint !== mint ||
    !validMint(spec.creator) ||
    spec.d.protocol !== receipt.protocol ||
    spec.d.supply !== receipt.supply ||
    (spec.d.taxBps ?? 0) !== (receipt.taxBps ?? 0) ||
    metadataIssues(spec.d).length
  )
    return null
  const { website, description, twitter, telegram, shape, target, lock, bend, sell } = spec.d
  // Allowlist the public projection. Never serialize the preparation, auth, quote or URI.
  const profile = {
    creator: spec.creator,
    website,
    description,
    twitter,
    telegram,
    shape,
    target,
    lock,
    bend,
    sell,
    cloudLogo: row.uri === profileUrl(mint),
  }
  const chain = await readPool(spec, rpc).catch(() => null)
  let activity: Tx[] = []
  if (chain) {
    const sigs = await rpc
      .getSignaturesForAddress(new PublicKey(chain.marketPool), { limit: 15 }, 'finalized')
      .catch(() => [])
    activity = sigs
      .filter((s) => !s.err && validSignature(s.signature))
      .map((s) => ({ signature: s.signature, time: s.blockTime ? 1000 * s.blockTime : null }))
  }
  return { receipt, profile, chain, activity }
}

// Coalesce popular page refreshes per worker. Unknown mints never reach Solana.
const recent = new Map<string, { expires: number; value: Promise<Market | null> }>()
export async function marketFor(base: string, key: string, mint: string, rpc: Connection) {
  const id = base + '/' + mint,
    hit = recent.get(id)
  if (hit && hit.expires > Date.now()) return hit.value
  if (recent.size >= 128) recent.delete(recent.keys().next().value!)
  const value = lookupMarket(base, key, mint, rpc)
  recent.set(id, { expires: Date.now() + 15000, value })
  try {
    const data = await value
    if (!data) recent.delete(id)
    return data
  } catch (e) {
    recent.delete(id)
    throw e
  }
}
