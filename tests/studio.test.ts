import test from 'node:test'
import assert from 'node:assert/strict'
import bs58 from 'bs58'
import {
  amounts,
  buyQuote,
  curve,
  initial,
  issues,
  parseSol,
  plan,
  snapshot,
  sol,
  standard,
  isStandard,
  type Launch,
  parseLimits,
  WSOL,
  configId,
} from '../src/model'
import { checkMeteora, meteoraConfig } from '../src/chain/meteora'
import { checkRaydium } from '../src/chain/raydium'
import { matchesSuffix } from '../src/vanity'
const near = (a: number, b: number, tol = 1e-7) =>
  assert.ok(Math.abs(a - b) <= Math.abs(b) * tol + 1e-12, a + ' vs ' + b)

test('standard configuration has a consistent 80/20 handoff', () => {
  const m = curve(initial)!
  assert.equal(isStandard(Object.assign({}, initial, { lock: 50, bend: 10 }, standard)), true)
  assert.equal(m.sale, 80)
  assert.equal(m.pool, 20)
  near(m.reserve(80), 80)
  near(m.start, 25)
  near(m.end, 400)
  near((m.end * m.pool) / 100, m.net)
})
test('100 and one billion have identical FDV, raised SOL and first-buy share', () => {
  for (const bend of [-25, 0, 25])
    for (const lock of [0, 70]) {
      const a: Launch = { ...initial, buy: '.1', shape: 'Custom', bend, lock, supply: 100 }
      const b = { ...a, supply: 1e9 }
      const small = curve(a)!,
        big = curve(b)!
      for (let i = 0; i <= 100; i++) {
        const pct = (small.sale * i) / 100
        near(small.reserve(pct), big.reserve(pct))
        near(small.fdv(pct), big.fdv(pct))
      }
      near(buyQuote(a, small).pct, buyQuote(b, big).pct)
      assert.equal(buyQuote(a, small).cap, buyQuote(b, big).cap)
      near(checkMeteora(a).startPrice / checkMeteora(b).startPrice, 1e7, 1e-5)
    }
})
test('both SDKs agree with previews', () => {
  near(checkRaydium({ ...initial, protocol: 'raydium' }, snapshot).startPrice, 25 / 1e9)
  for (const sell of [60, 70, 80, 85])
    for (const bend of [-30, 0, 50])
      for (const target of [30, 80, 250]) {
        const d: Launch = { ...initial, shape: 'Custom', sell, bend, target, supply: 100 }
        const m = curve(d)!,
          sdk = checkMeteora(d)
        near(m.reserve(m.sale), d.target)
        near(m.fdv(0), sdk.startPrice * d.supply, 1e-6)
        assert.ok(Math.abs(Number(sdk.threshold) - target * 1e9) <= 1)
        if (bend) assert.equal(sdk.segments, 2)
        for (let i = 1; i <= 100; i++)
          assert.ok(m.fdv((i * m.sale) / 100) > m.fdv(((i - 1) * m.sale) / 100))
      }
})
test('vested units, sale and pool conserve total supply', () => {
  for (const supply of [100, 103, 1e9, 1e12]) {
    const d = { ...initial, lock: 63, supply }
    const a = amounts(d)
    assert.equal(a.sale + a.pool + a.locked, a.total)
    const vest = meteoraConfig(d).lockedVesting
    assert.equal(vest.amountPerPeriod.muln(12).add(vest.cliffUnlockAmount).toString(), String(a.locked))
  }
})
test('creator caps hold across sale shares and vesting', () => {
  for (const sell of [60, 65, 80, 85])
    for (const lock of [0, 25, 70])
      for (const bend of [-20, 0, 50]) {
        const d: Launch = { ...initial, shape: 'Custom', sell, bend, lock }
        const m = curve(d)!
        const { cap } = buyQuote(d, m)
        const q = buyQuote({ ...d, buy: sol(cap) }, m)
        assert.ok(q.impact <= 20.000001)
        assert.ok(q.pct <= 0.05 * (100 - lock) + 1e-8)
        assert.equal(plan({ ...d, buy: sol(cap) }).creatorBuyLamports, String(cap))
        assert.throws(() => plan({ ...d, buy: sol(cap + 1n) }), /Creator buy/)
      }
})
test('reject corrupted or unsafe custom parameters', () => {
  for (const buy of ['NaN', '-1', '1e-3', '0.0000000001', '9999', '.', 'Infinity'])
    assert.throws(() => plan({ ...initial, buy }))
  assert.equal(parseSol('.000000001'), 1n)
  for (const patch of [
    { sell: 89 },
    { supply: 0 },
    { target: 0 },
    { target: 251 },
    { lock: 90 },
    { sell: 81 },
    { supply: 100.1 },
    { target: NaN },
  ]) {
    assert.ok(issues({ ...initial, ...patch }).length)
  }
  assert.throws(() => plan({ ...initial, shape: 'Custom', sell: 85, bend: -50 }), /50×/)
})
test('Raydium limits are configuration specific and enforced during export', () => {
  const draft: Launch = { ...initial, protocol: 'raydium' }
  assert.throws(() => checkRaydium({ ...draft, supply: 100 }, snapshot), /at least/)
  assert.throws(() => plan({ ...draft, hook: WSOL }))
  assert.throws(() => plan(draft, { ...snapshot, minPool: 21 }))
  assert.throws(() => parseLimits({ data: { data: [] } }))
  assert.deepEqual(
    parseLimits({
      data: {
        data: [
          {
            key: {
              curveType: 0,
              pubKey: configId,
              mintB: WSOL,
              migrateFee: '0',
              minSupplyA: '10000000',
              minFundRaisingB: '24000000000',
              maxLockRate: '800000',
              minSellRateA: '200000',
              minMigrateRateA: '150000',
            },
          },
        ],
      },
    }),
    snapshot,
  )
})
test('Base58 suffix filter matches exact spelling and excludes O', () => {
  const bytes = bs58.decode('111111111111111111111111111111111111111ora')
  assert.equal(matchesSuffix(bytes, 'ora'), true)
  assert.equal(matchesSuffix(bytes, 'Ora'), false)
  assert.equal(matchesSuffix(bytes, 'ORa'), false)
  assert.equal(matchesSuffix(bs58.decode('11111111111111111111Custom'), 'Custom'), true)
})
test('mint key remains non-extractable and user cancellation stops the search', async () => {
  const { generateMintSigner } = await import('../src/vanity')
  const { pair, bytes } = await generateMintSigner('')
  assert.equal(bytes.length, 32)
  assert.equal(pair.privateKey.extractable, false)
  await assert.rejects(crypto.subtle.exportKey('pkcs8', pair.privateKey))
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(generateMintSigner('ora', { signal: controller.signal }), { name: 'AbortError' })
})
