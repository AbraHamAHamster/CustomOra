import { configured, callLaunch } from './launchClient'
import { parseRegistry, validMint, validSignature } from './launchRegistry'
import type { Market } from './marketTypes'
import { applyQuotes, feedUrls, read, type Token } from './tokenFeed'
import { metadataIssues, initial, WSOL } from './model'

export type Candle = {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number | null
}
export type Trade = {
  time: number
  side: 'buy' | 'sell'
  amount: number
  sol: number
  usd?: number
  signature: string
  account: string
}
export type Snapshot = Market & { token: Token; checked: number }
export const periods = {
  '1m': 'minute?aggregate=1',
  '5m': 'minute?aggregate=5',
  '15m': 'minute?aggregate=15',
  '1h': 'hour?aggregate=1',
} as const
export type Period = keyof typeof periods
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
// New launches can trade before any indexer has candles. Aggregate only
// observed spot readings in this tab. Never fill gaps or guess trade volume.
export function addObservation(bars: Candle[], period: Period, observed: number, price: number) {
  if (!positive(observed) || !positive(price)) return bars
  const width = (period === '1h' ? 60 : parseInt(period)) * 60000
  const time = Math.floor(observed / width) * width
  const last = bars.at(-1)
  if (last && last.time > time) return bars
  if (last?.time === time)
    return [
      ...bars.slice(0, -1),
      { ...last, high: Math.max(last.high, price), low: Math.min(last.low, price), close: price },
    ]
  return [...bars.slice(-119), { time, open: price, high: price, low: price, close: price, volume: null }]
}
export function parseBars(input: unknown, mint: string): Candle[] {
  const result = input as {
    meta?: { base?: { address: string }; quote?: { address: string } }
    data?: { attributes?: { ohlcv_list?: unknown[] } }
  }
  const { base, quote } = result?.meta ?? {}
  if (!(
    (base?.address === mint && quote?.address === WSOL) ||
    (base?.address === WSOL && quote?.address === mint)
  ))
    return []
  const bars = new Map<number, Candle>()
  const rows = result.data?.attributes?.ohlcv_list
  if (!Array.isArray(rows)) return []
  for (const row of rows.slice(0, 160)) {
    if (!Array.isArray(row)) continue
    const [seconds, open, high, low, close, volume] = row
    if (
      !Number.isSafeInteger(seconds) ||
      seconds < 1577836800 ||
      seconds * 1000 > Date.now() + 60_000 ||
      ![open, high, low, close].every(positive) ||
      !Number.isFinite(volume) ||
      volume < 0 ||
      high < Math.max(open, close) ||
      low > Math.min(open, close)
    )
      continue
    const time = seconds * 1000
    bars.set(time, { time, open, high, low, close, volume })
  }
  return [...bars.values()].sort((a, b) => a.time - b.time)
}
export function parseTrades(input: unknown, mint: string): Trade[] {
  const list = (input as { data?: { attributes?: Record<string, unknown> }[] })?.data
  if (!Array.isArray(list)) return []
  const trades: Trade[] = []
  for (const item of list.slice(0, 300)) {
    const r = item?.attributes
    if (!r || r.is_anomalous || !validSignature(r.tx_hash) || !validMint(r.tx_from_address)) continue
    const buy = r.to_token_address === mint && r.from_token_address === WSOL
    if (!buy && !(r.from_token_address === mint && r.to_token_address === WSOL)) continue
    const amount = Number(buy ? r.to_token_amount : r.from_token_amount)
    const sol = Number(buy ? r.from_token_amount : r.to_token_amount)
    const usd = Number(r.volume_in_usd)
    const time = Date.parse(String(r.block_timestamp))
    if (!positive(time) || !positive(amount) || !positive(sol)) continue
    trades.push({
      time,
      amount,
      sol,
      usd: positive(usd) ? usd : undefined,
      side: buy ? 'buy' : 'sell',
      signature: r.tx_hash,
      account: r.tx_from_address,
    })
  }
  return trades.sort((a, b) => b.time - a.time).slice(0, 20)
}

const external = async (url: string, signal: AbortSignal) => {
  const res = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  })
  if (!res.ok) throw Error('Source unavailable')
  return res.json()
}
export async function getSnapshot(mint: string, signal: AbortSignal): Promise<Snapshot | null> {
  if (!validMint(mint) || !configured) return null
  const m = await callLaunch<Market>(
    'market',
    { mint },
    AbortSignal.any([signal, AbortSignal.timeout(18000)]),
  )
  if (m.receipt === null) return null
  const [receipt] = parseRegistry({
    version: 1,
    source: 'customora',
    network: 'mainnet-beta',
    launches: [m.receipt],
  })
  if (
    receipt.mint !== mint ||
    !validMint(m.profile.creator) ||
    metadataIssues({ ...initial, ...m.profile, name: receipt.name, symbol: receipt.symbol }).length ||
    (m.chain &&
      (!validMint(m.chain.marketPool) ||
        !validMint(m.chain.launchPool) ||
        m.chain.target !== m.profile.target ||
        !positive(m.chain.target) ||
        !Number.isFinite(m.chain.raised) ||
        m.chain.raised < 0))
  )
    throw Error('Invalid token')
  const metrics = await read(feedUrls.quotes + mint, signal).catch(() => [])
  const [token] = applyQuotes([receipt], Array.isArray(metrics) ? metrics : [])
  if (!token.icon && m.profile.cloudLogo) token.icon = '/t/' + mint + '.png'
  return {
    ...m,
    receipt,
    token,
    checked: Date.now(),
    activity: m.activity.filter((tx) => validSignature(tx.signature)),
  }
}
export async function historyFor(mint: string, pool: string, period: Period, signal: AbortSignal) {
  if (!validMint(mint) || !validMint(pool)) throw Error('Invalid pool')
  const url = 'https://api.geckoterminal.com/api/v2/networks/solana/pools/' + pool
  const [candles, trades] = await Promise.all([
    external(url + '/ohlcv/' + periods[period] + '&limit=120&currency=usd&token=' + mint, signal)
      .then((data) => parseBars(data, mint))
      .catch(() => null),
    external(url + '/trades', signal)
      .then((data) => parseTrades(data, mint))
      .catch(() => null),
  ])
  return { candles, trades }
}

export type Direction = 'buy' | 'sell'
export function rawAmount(value: string, decimals: number) {
  if (!/^(?:\d{1,15}(?:\.\d*)?|\.\d+)$/.test(value) || value.length > 26) return null
  const [w, f = ''] = value.split('.')
  if (f.length > decimals) return null
  const n = BigInt((w || '0') + f.padEnd(decimals, '0'))
  return n > 0n && n < 2n ** 64n ? String(n) : null
}
export function swapPair(mint: string, side: Direction) {
  if (!validMint(mint) || mint === WSOL) throw Error('Invalid mint')
  const [inputMint, outputMint] = side === 'buy' ? [WSOL, mint] : [mint, WSOL]
  return { inputMint, outputMint }
}
export async function routeQuote(mint: string, side: Direction, amount: string, signal: AbortSignal) {
  const pair = swapPair(mint, side)
  // A quote-only request omits taker and never obtains or signs a transaction.
  const r = await external(
    'https://api.jup.ag/swap/v2/order?' + new URLSearchParams({ ...pair, amount }),
    signal,
  )
  if (
    r?.inputMint !== pair.inputMint ||
    r.outputMint !== pair.outputMint ||
    r.swapMode !== 'ExactIn' ||
    r.inAmount !== amount ||
    typeof r.outAmount !== 'string' ||
    !/^[1-9]\d{0,19}$/.test(r.outAmount) ||
    BigInt(r.outAmount) >= 2n ** 64n ||
    r.transaction ||
    r.errorCode
  )
    throw Error('No route')
  return {
    out: Number(r.outAmount) / (side === 'buy' ? 1e6 : 1e9),
    impact: Number.isFinite(r.priceImpact) ? Math.abs(r.priceImpact) : undefined,
    at: Date.now(),
  }
}
