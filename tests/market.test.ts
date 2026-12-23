import { test } from 'node:test'
import assert from 'node:assert/strict'
import bs58 from 'bs58'
import { Connection } from '@solana/web3.js'
import {
  LaunchpadPool,
  LAUNCHPAD_PROGRAM,
  LAUNCHPAD_CONFIG,
  LAUNCHPAD_PLATFORM,
  PlatformConfig,
} from '@raydium-io/raydium-sdk-v2'
import { PublicKey } from '@solana/web3.js'
import { mainnetGenesis } from '../server/launches'
import { initial, metadataIssues, WSOL } from '../src/model'
import { addObservation, parseBars, parseTrades, rawAmount, swapPair } from '../src/marketData'
import { applyQuotes } from '../src/tokenFeed'
import { lookupMarket, readPool } from '../server/market'
import { profileUrl } from '../server/pinata'
import { sampleMarket } from '../src/marketDemo'
const addr = (n: number, bytes = 32) => bs58.encode(new Uint8Array(bytes).fill(n))
const mint = addr(14),
  creator = addr(15)
const receipt = {
  protocol: 'raydium' as const,
  mint,
  signature: addr(16, 64),
  launchedAt: Date.now() - 6000,
  status: 'finalized' as const,
  supply: 1e9,
  symbol: 'TEST',
  name: 'Test',
}
const spec = {
  mint,
  creator,
  config: '',
  d: { ...initial, ...receipt, telegram: 'https://t.me/example', buy: '0.51' },
}
const record = { receipt, spec, uri: profileUrl(mint), quote: { wire: 'private' } }
const db = 'https://database.invalid'
test('foreign, malformed and unfinalized tokens cannot trigger calls to the private RPC', async () => {
  const rpc = new Connection(db)
  let calls = 0
  rpc.getGenesisHash = async () => {
    calls++
    return mainnetGenesis
  }
  assert.equal(
    await lookupMarket(db, 'key', 'not-a-key', rpc, async () => {
      throw Error()
    }),
    null,
  )
  for (const rows of [
    [],
    [{ ...record, receipt: null }],
    [{ ...record, spec: { ...spec, mint: creator } }],
  ]) {
    assert.equal(await lookupMarket(db, 'key', mint, rpc, async () => Response.json(rows)), null)
  }
  await assert.rejects(
    lookupMarket(db, 'key', mint, rpc, async () =>
      Response.json([{ ...record, receipt: { ...receipt, status: 'pending' } }]),
    ),
  )
  assert.equal(calls, 0)
})
test('a provider outage still returns the finalized public fields, without private launch details', async () => {
  const rpc = new Connection(db)
  rpc.getGenesisHash = async () => {
    throw Error('secret-provider-error')
  }
  const m = await lookupMarket(db, 'key', mint, rpc, async (url) => {
    const q = new URL(String(url)).searchParams
    assert.equal(q.get('mint'), 'eq.' + mint)
    assert.equal(q.get('receipt'), 'not.is.null')
    return Response.json([record])
  })
  assert.ok(m)
  assert.equal(m.chain, null)
  assert.equal(m.profile.creator, creator)
  assert.equal(m.profile.cloudLogo, true)
  assert.equal(m.profile.telegram, spec.d.telegram)
  assert.doesNotMatch(JSON.stringify(m), /secret|private|"buy"|quote|wire|config|spec|uri/)
})
test('migration uses real reserves and validates owner, mint, config and mainnet', async () => {
  const rpc = new Connection(db)
  rpc.getGenesisHash = async () => mainnetGenesis
  const data = Buffer.alloc(LaunchpadPool.span)
  const platform = Buffer.alloc(PlatformConfig.span)
  const state = LaunchpadPool.decode(data)
  state.mintA = new PublicKey(mint)
  state.mintB = new PublicKey(WSOL)
  state.creator = new PublicKey(creator)
  state.configId = LAUNCHPAD_CONFIG
  state.platformId = LAUNCHPAD_PLATFORM
  state.virtualA.iaddn(1000)
  state.virtualB.iaddn(1000)
  state.realB.iaddn(24).imuln(1000000).imuln(1000)
  state.totalFundRaisingB.iaddn(80).imuln(1000000).imuln(1000)
  let owner = LAUNCHPAD_PROGRAM
  rpc.getMultipleAccountsInfo = async () =>
    [data, platform].map((x) => ({ data: x, owner, executable: false, lamports: 1 }))
  for (const [i, status] of ['active', 'migrating', 'migrated'].entries()) {
    state.status = i
    LaunchpadPool.encode(state, data)
    const pool = await readPool(spec, rpc)
    assert.equal(pool.status, status)
    assert.equal(pool.raised, i === 2 ? 80 : 24)
    assert.equal(pool.launchPool === pool.marketPool, i !== 2)
  }
  owner = PublicKey.default
  await assert.rejects(readPool(spec, rpc), /program/)
  owner = LAUNCHPAD_PROGRAM
  await assert.rejects(readPool({ ...spec, mint: creator }, rpc), /Wrong curve/)
  rpc.getGenesisHash = async () => 'devnet'
  await assert.rejects(readPool(spec, rpc), /Network/)
})
test('only full mint matches can populate candles, swaps, market cap and volume', () => {
  const t = Math.floor(Date.now() / 1000) - 120
  const bars = {
    meta: { base: { address: mint }, quote: { address: WSOL } },
    data: {
      attributes: {
        ohlcv_list: [
          [t, 1, 2, 0.8, 1.3, 503],
          [t - 60, 1, 1, 1, 1, 0],
          [t, 1, 2, 0.8, 1.3, 503],
          [t + 10, 1, 1, 0.8, 1.3, 500],
          [t + 11, 1, 2, 0.8, 1.3, -1],
        ],
      },
    },
  }
  assert.deepEqual(
    parseBars(bars, mint).map((b) => b.time),
    [(t - 60) * 1000, t * 1000],
  )
  assert.deepEqual(parseBars(bars, creator), [])
  const attributes = {
    tx_hash: receipt.signature,
    block_timestamp: new Date().toISOString(),
    tx_from_address: creator,
    from_token_address: WSOL,
    to_token_address: mint,
    from_token_amount: '0.31',
    to_token_amount: '127.22',
    volume_in_usd: 22,
  }
  const data = [
    { attributes },
    { attributes: { ...attributes, is_anomalous: true } },
    { attributes: { ...attributes, to_token_address: creator } },
  ]
  assert.deepEqual(
    parseTrades({ data }, mint).map((t) => [t.side, t.amount, t.sol]),
    [['buy', 127.22, 0.31]],
  )
  const [tkn] = applyQuotes(
    [receipt],
    [
      { id: creator, mcap: 999999 },
      { id: mint, mcap: 101, stats24h: { buyVolume: 10, sellVolume: 21 } },
    ],
  )
  assert.equal(tkn.volume, 31)
  assert.equal(tkn.marketCap, 101)
  assert.equal(applyQuotes([receipt], [{ id: mint, fdv: 5000 }])[0].marketCap, undefined)
})
test('trade amounts have exact base units, no silent rounding and correct direction', () => {
  assert.equal(rawAmount('0.000000001', 9), '1')
  assert.equal(rawAmount('0.000001', 6), '1')
  assert.equal(rawAmount('1000000000000', 6), '1000000000000000000')
  for (const v of ['0', '.', '1e3', '-3', '0.0000009', '1,000', '1 2', '184467440737095'])
    assert.equal(rawAmount(v, 6), null)
  assert.deepEqual(swapPair(mint, 'sell'), { inputMint: mint, outputMint: WSOL })
  assert.deepEqual(swapPair(mint, 'buy'), { inputMint: WSOL, outputMint: mint })
  assert.throws(() => swapPair(sampleMarket(Date.now(), '5m').snapshot.token.mint, 'buy'))
})
test('optional social links reject spoofed domains and unsafe schemes', () => {
  assert.deepEqual(metadataIssues({ ...spec.d, twitter: 'https://x.com/example' }), [])
  for (const twitter of [
    'https://x.com.evil.test/a',
    'https://x.com@fake.test/a',
    'javascript:alert(1)',
    'https://x.com/a/b',
  ])
    assert.ok(metadataIssues({ ...spec.d, twitter }).length)
  assert.ok(metadataIssues({ ...spec.d, telegram: 'http://t.me/example' }).length)
})

test('unindexed markets use actual pool observations, without synthetic trades or missing periods', () => {
  const t = Date.UTC(2026, 1, 2)
  const a = addObservation([], '1m', t, 3)
  const b = addObservation(addObservation(a, '1m', t + 20000, 2), '1m', t + 40000, 5)
  assert.deepEqual(b, [{ time: t, open: 3, high: 5, low: 2, close: 5, volume: null }])
  assert.equal(addObservation(b, '1m', t + 180000, 9).length, 2)
  assert.equal(addObservation(b, '1m', t - 60000, 4), b)
  assert.equal(addObservation(b, '1m', t, 0), b)
})
