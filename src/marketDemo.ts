import type { Candle, Trade, Period, Snapshot } from './marketData'

// One isolated, non-tradable example. No valid mint, wallet, or registry record.
export function sampleMarket(now: number, interval: Period) {
  const step = interval === '1h' ? 60 : parseInt(interval)
  const end = Math.floor(now / (60000 * step)) * 60000 * step
  let seed = 121 + step
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const segments = [39, 50, 43, 58, 54, 69, 79, 62, 66, 57, 61, 75, 68, 84, 92, 86, 97, 100]
  const price = 0.00010684
  const candles: Candle[] = []
  let last = price * 0.38
  for (let i = 0; i < 102; i++) {
    const a = Math.floor(i / 6),
      b = ((i % 6) + 1) / 6
    const open = last
    const close =
      (price * (segments[a] * (1 - b) + segments[a + 1] * b + (i === 101 ? 0 : 6 * (random() - 0.5)))) /
      100
    candles.push({
      time: end - (101 - i) * 60000 * step,
      open,
      close,
      high: Math.max(open, close) + price * random() * 0.034,
      low: Math.min(open, close) - price * random() * 0.036,
      volume: 10 + random() ** 4 * 220,
    })
    last = close
  }
  const receipt = {
    mint: 'demo',
    name: 'Ember',
    symbol: 'EMBR',
    signature: '',
    launchedAt: now - 86400000 * 5,
    protocol: 'meteora' as const,
    status: 'finalized' as const,
    supply: 100000000,
  }
  const snapshot: Snapshot = {
    receipt,
    token: {
      ...receipt,
      platform: 'Meteora DBC',
      price,
      icon: '/ember.svg',
      change: 4.78,
      volume: 8640,
      marketCap: 6410,
      fdv: 10684,
      liquidity: 5630,
      holders: 286,
    },
    profile: {
      creator: 'Example wallet',
      description:
        'An example of a low-float launch with 40% of supply vested. Change the chart interval or try a trade amount to explore the market page.',
      website: '',
      cloudLogo: false,
      target: 80,
      shape: 'Balanced',
      bend: 0,
      sell: 80,
      lock: 40,
    },
    chain: {
      launchPool: '',
      marketPool: '',
      status: 'active',
      raised: 54.4,
      target: 80,
      observed: now,
      priceSol: 0.00000182,
    },
    checked: now,
    activity: [],
  }
  seed = 720
  const trades: Trade[] = Array.from({ length: 10 }, (_, i) => {
    const sol = 0.05 + random() ** 3 * 1.72
    return {
      time: now - (i * 48 + 4) * 1000,
      side: random() > 0.36 ? 'buy' : 'sell',
      sol,
      amount: sol / snapshot.chain!.priceSol,
      usd: sol * 58.7,
      signature: '',
      account: 'Trader ' + (i + 1),
    }
  })
  return { snapshot, candles, trades }
}
