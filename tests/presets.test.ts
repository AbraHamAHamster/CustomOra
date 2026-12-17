import test from 'node:test'
import assert from 'node:assert/strict'
import { launchPresets, withPreset } from '../src/presets'
import { amounts, curve, initial, issues, snapshot } from '../src/model'
import { checkMeteora } from '../src/chain/meteora'
import { checkRaydium } from '../src/chain/raydium'

test('favorites always identify a single preset', () => {
  assert.equal(new Set(launchPresets.map((p) => p.id)).size, launchPresets.length)
})

for (const { title, settings: d } of launchPresets) {
  test(title + ' matches the launchpad SDK and conserves supply', () => {
    assert.deepEqual(issues(d), [])
    const { pool, sale, locked, total } = amounts(d)
    assert.equal(sale + pool + locked, total)
    const m = curve(d)!
    assert.ok(m.start > 0 && m.end > m.start)
    assert.ok(Math.abs(m.reserve(m.sale) - d.target) < 1e-8)
    const sdk = d.protocol === 'meteora' ? checkMeteora(d) : checkRaydium(d, snapshot)
    assert.equal(sdk.segments, d.bend ? 2 : 1)
    assert.ok(Math.abs((sdk.startPrice * d.supply) / m.start - 1) < 0.0001)
  })
}

test('the 100-token preset follows the same valuation and reserve path as 1B', () => {
  const small = launchPresets.find((p) => p.id === 'hundred')!.settings
  const full = launchPresets.find((p) => p.id === 'standard')!.settings
  assert.equal(small.supply, 100)
  assert.equal(full.supply, 1e9)
  const a = curve(small)!
  const b = curve(full)!
  for (let sold = 0; sold <= a.sale; sold++) {
    assert.equal(a.fdv(sold), b.fdv(sold))
    assert.equal(a.reserve(sold), b.reserve(sold))
  }
})

test('a preset only replaces launch settings and clears incompatible hooks', () => {
  const draft = {
    ...initial,
    name: 'Ember',
    symbol: 'EMB',
    buy: '1',
    hook: 'program',
    suffix: '' as const,
  }
  for (const { settings } of launchPresets) {
    assert.deepEqual(withPreset(draft, settings), {
      ...settings,
      name: 'Ember',
      symbol: 'EMB',
      buy: '1',
      suffix: '',
      hook: '',
    })
  }
  assert.equal(draft.hook, 'program')
})
