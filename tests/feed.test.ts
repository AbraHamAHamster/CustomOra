import test from 'node:test'
import assert from 'node:assert/strict'
import bs58 from 'bs58'
import { readFileSync } from 'node:fs'
import { parseRegistry, validMint, validSignature } from '../src/launchRegistry'
import { applyQuotes, venues } from '../src/tokenFeed'

const address = (byte: number, length = 32) => bs58.encode(new Uint8Array(length).fill(byte))
const entry = {
  protocol: 'meteora',
  mint: address(1),
  signature: address(1, 64),
  status: 'finalized',
  launchedAt: Date.parse('2025-04-17T10:15:45Z'),
  name: 'Pearl',
  symbol: 'PEARL',
  supply: 100,
}
const registry = { version: 1, source: 'customora', network: 'mainnet-beta', launches: [entry] }

test('the published launch list has a valid Customora registry envelope', () => {
  const file = JSON.parse(
    readFileSync(new URL('../public/customora-launches.json', import.meta.url), 'utf8'),
  )
  assert.equal(parseRegistry(file).length, file.launches.length)
})
test('rejects external feeds, pending or fake launch entries and invalid network data', () => {
  assert.ok(validMint(entry.mint))
  assert.ok(validSignature(entry.signature))
  for (const id of [
    null,
    '',
    entry.signature,
    entry.mint + '/',
    entry.mint.slice(1),
    '1'.repeat(33),
    'l'.repeat(44),
  ])
    assert.equal(validMint(id), false)
  for (const data of [
    null,
    [],
    { data: { rows: [entry] } },
    { ...registry, source: 'jupiter' },
    { ...registry, network: 'devnet' },
    { ...registry, version: 2 },
  ])
    assert.throws(() => parseRegistry(data))
  for (const changes of [
    { signature: entry.mint },
    { protocol: 'pump.fun' },
    { status: 'pending' },
    { status: 'failed' },
    { status: 'simulated' },
    { mint: 'fakeora' },
    { launchedAt: 0 },
    { supply: 0 },
    { symbol: 'BAD!' },
    { name: ' ' },
  ]) {
    assert.throws(() => parseRegistry({ ...registry, launches: [{ ...entry, ...changes }] }))
  }
  assert.throws(() =>
    parseRegistry({ ...registry, launches: [entry, { ...entry, signature: address(2, 64) }] }),
  )
  assert.throws(() => parseRegistry({ ...registry, launches: [entry, { ...entry, mint: address(2) }] }))
})
test('launches sort by finalization time, independently of market listings', () => {
  const other = {
    ...entry,
    protocol: 'raydium',
    launchedAt: entry.launchedAt + 1000,
    mint: address(2),
    signature: address(2, 64),
  }
  const launches = parseRegistry({ ...registry, launches: [entry, other] })
  const rows = applyQuotes(launches, [])
  assert.deepEqual(
    rows.map((t) => t.platform),
    [venues.raydium, venues.meteora],
  )
  assert.equal(rows[0].price, undefined)
  assert.equal(rows[0].supply, 100)
})
test('extra quote matches, lookalike names and vanity endings cannot add or relabel tokens', () => {
  const vanity = address(9).slice(0, -3) + 'ora'
  assert.ok(validMint(vanity))
  const fake = { id: vanity, symbol: entry.symbol, name: entry.name, launchpad: 'met-dbc', usdPrice: 500 }
  const quotes = [
    fake,
    {
      ...fake,
      id: entry.mint,
      name: 'Impostor',
      symbol: 'Fake',
      launchpad: 'pump.fun',
      totalSupply: 1e9,
      usdPrice: 0,
      liquidity: '-2',
      fdv: '',
      holderCount: 0,
      stats5m: { priceChange: '-1.25', numBuys: '0' },
      icon: 'https://example.org/icon.webp',
      audit: { isSus: true },
    },
  ]
  assert.deepEqual(applyQuotes([], quotes), [])
  const rows = applyQuotes(parseRegistry(registry), quotes)
  assert.equal(rows.length, 1)
  const row = rows[0]
  assert.equal(row.name, entry.name)
  assert.equal(row.symbol, entry.symbol)
  assert.equal(row.supply, 100)
  assert.equal(row.platform, venues.meteora)
  assert.equal(row.signature, entry.signature)
  assert.equal(row.icon, undefined)
  assert.equal(row.flagged, true)
  assert.deepEqual(
    [row.price, row.change, row.holders, row.buys, row.sells, row.fdv, row.liquidity],
    [0, -1.25, 0, 0, undefined, undefined, undefined],
  )
})
