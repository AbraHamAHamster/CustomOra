import test from 'node:test'
import assert from 'node:assert/strict'
import bs58 from 'bs58'
import { mergeTokens, parseJupiter, parseMeteora, parseRaydium, validMint, venues } from '../src/tokenFeed'

const address = (byte: number) => bs58.encode(new Uint8Array(32).fill(byte))
const mint = address(1)
const date = '2025-04-17T10:15:45Z'
const ts = Date.parse(date)

test('accepts only 32-byte addresses and rejects unusable feed responses', () => {
  assert.ok(validMint(mint))
  for (const value of [null, '', '1'.repeat(33), 'l'.repeat(44), mint + '/', mint + '\n', mint.slice(1)])
    assert.equal(validMint(value), false)
  assert.deepEqual(parseJupiter([]), [])
  assert.throws(() => parseJupiter({ error: true }))
  assert.throws(() => parseJupiter([{ id: 'bad' }]))
  assert.throws(() => parseRaydium({ success: false, data: { rows: [] } }))
  assert.throws(() => parseMeteora({ data: [{ relationships: {} }] }))
})

test('normalizes token metadata and treats missing metrics separately from zero', () => {
  const icon = 'https://static.datapi.jup.ag/token-icons/' + '1'.repeat(64) + '.webp'
  const [t, other] = parseJupiter([
    null,
    {
      id: mint,
      name: '  Pearl   \u202eMint ',
      symbol: 'P'.repeat(40),
      usdPrice: 0,
      liquidity: '-2',
      fdv: '',
      holderCount: 0,
      launchpad: 'met-dbc',
      firstPool: { createdAt: date },
      createdAt: 'invalid',
      stats5m: { priceChange: '-1.25', numBuys: '0' },
      icon,
      audit: { isSus: true },
    },
    { id: address(2), launchpad: 'Meteora DBC', icon: icon + '.untrusted.example', usdPrice: 'Infinity' },
  ])
  assert.equal(t.name, 'Pearl Mint')
  assert.equal(t.symbol.length, 20)
  assert.equal(t.platform, venues.meteora)
  assert.equal(t.icon, icon)
  assert.equal(t.flagged, true)
  assert.equal(t.created, undefined)
  assert.equal(t.firstPool, ts)
  assert.deepEqual(
    [t.price, t.change, t.holders, t.buys, t.sells, t.fdv, t.liquidity],
    [0, -1.25, 0, 0, undefined, undefined, undefined],
  )
  assert.equal(other.icon, undefined)
  assert.equal(other.price, undefined)
  assert.equal(other.platform, 'Other')
})

test('matches the DBC base token by address and preserves pool metrics when a quote is incomplete', () => {
  const pool = {
    relationships: {
      dex: { data: { id: 'meteora-dbc' } },
      base_token: { data: { id: 'solana_' + mint } },
    },
    attributes: {
      pool_created_at: date,
      base_token_price_usd: '0.012',
      reserve_in_usd: '420',
      fdv_usd: '1200',
      price_change_percentage: { m5: '1.5' },
      transactions: { m5: { buys: 3, sells: 0 } },
    },
  }
  const [row] = parseMeteora({
    data: [pool],
    included: [
      { attributes: { address: address(2), symbol: 'SOL' } },
      { attributes: { address: mint, symbol: 'PEARL', name: 'Pearl' } },
    ],
  })
  assert.equal(row.symbol, 'PEARL')
  const [quote] = parseJupiter([{ id: mint, usdPrice: '0.015', liquidity: 0 }])
  const [result] = mergeTokens([row], [quote], [])
  assert.equal(result.platform, venues.meteora)
  assert.equal(result.origin, 'GeckoTerminal')
  assert.equal(result.firstPool, ts)
  assert.deepEqual(
    [result.price, result.liquidity, result.fdv, result.change, result.buys, result.sells],
    [0.015, 0, 1200, 1.5, 3, 0],
  )
})

test('deduplicates by mint, retains LaunchLab identity and keeps watched quotes out of discovery', () => {
  const [row] = parseRaydium({
    success: true,
    data: { rows: [{ mint, createAt: ts, supply: '100', symbol: 'DUSK' }] },
  })
  const quotes = parseJupiter(
    [mint, address(2), address(3)].map((id) => ({ id, symbol: 'DUSK', usdPrice: 1.25 })),
  )
  const tokens = mergeTokens([row, quotes[0]], quotes, [address(2)])
  assert.equal(tokens.length, 2)
  assert.deepEqual(
    tokens.map((t) => t.mint),
    [mint, address(2)],
  )
  assert.equal(tokens[0].platform, venues.raydium)
  assert.equal(tokens[0].supply, 100)
  assert.equal(tokens[0].price, 1.25)
  assert.equal(tokens[0].firstPool, ts)
  assert.equal(tokens[0].watchOnly, false)
  assert.equal(tokens[1].watchOnly, true)
})
