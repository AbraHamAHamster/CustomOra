import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Keypair } from '@solana/web3.js'
import { calculateFee } from '@solana/spl-token'
import {
  PROTOCOL_LIQUIDITY_MIGRATION_FEE_BPS,
  TokenType,
  MigrationFeeOption,
  TransferFeeWithheldAuthority,
  MigratedTransferFeeAuthorityOption,
} from '@meteora-ag/dynamic-bonding-curve-sdk'
import bs58 from 'bs58'
import {
  DBC_MIGRATION_FEE_BPS,
  pairedSol,
  initial,
  isStandard,
  issues,
  plan,
  transferTax,
  buyQuote,
  curve,
  standard,
} from '../src/model'
import { meteoraConfig, checkMeteora } from '../src/chain/meteora'
import { launchPresets, withPreset } from '../src/presets'
import { parseRegistry } from '../src/launchRegistry'
import { applyQuotes } from '../src/tokenFeed'

test('transfer tax matches Token-2022 rounding across tiny and large transfers', () => {
  for (const bps of [0, 1, 99, 250, 499, 500])
    for (const amount of [0n, 1n, 2n, 19999n, 100000000n, 1000000000000000000n]) {
      assert.equal(
        transferTax(amount, bps),
        calculateFee({ epoch: 0n, maximumFee: 2n ** 64n - 1n, transferFeeBasisPoints: bps }, amount),
      )
    }
  assert.equal(transferTax(100000000n, 500), 5000000n)
  assert.throws(() => transferTax(1n, 501))
})
test('presets and standard use the original SPL mint, including pre-tax drafts', () => {
  const legacy = { ...initial }
  delete legacy.taxBps
  const taxed = { ...initial, taxBps: 175 }
  assert.ok(!isStandard(taxed))
  assert.equal(plan(taxed).launch.taxBps, 175)
  for (const p of launchPresets) assert.equal(withPreset(taxed, p.settings).taxBps, 0)
  for (const d of [legacy, initial, { ...taxed, ...standard }]) {
    assert.ok(isStandard(d))
    const c = meteoraConfig(d)
    assert.equal(c.tokenType, TokenType.SPLToken)
    assert.equal(c.transferFeeParameters, null)
    assert.equal(c.migrationFeeOption, MigrationFeeOption.FixedBps25)
  }
})
test('creator can collect but cannot edit the tax, price and concentration limits are unchanged', () => {
  for (const supply of [100, 1e9])
    for (const taxBps of [1, 250, 500]) {
      const plain = { ...initial, supply, buy: '.1' }
      const d = { ...plain, taxBps }
      assert.deepEqual(issues(d), [])
      const taxable = checkMeteora(d),
        legacy = checkMeteora(plain)
      // The two DAMM fee configurations round the initial sqrt price independently.
      assert.ok(Math.abs(taxable.startPrice / legacy.startPrice - 1) < 1e-8)
      assert.equal(taxable.threshold, legacy.threshold)
      assert.equal(taxable.segments, legacy.segments)
      const c = meteoraConfig(d)
      assert.equal(c.tokenType, TokenType.Token2022)
      assert.deepEqual(c.transferFeeParameters, {
        transferFeeBasisPoints: taxBps,
        withheldAuthority: TransferFeeWithheldAuthority.Creator,
        migratedTransferFeeAuthorityOption: MigratedTransferFeeAuthorityOption.Immutable,
      })
      assert.equal(c.migrationFeeOption, MigrationFeeOption.Customizable)
      assert.equal(buyQuote(d, curve(d)!).cap, buyQuote(plain, curve(plain)!).cap)
    }
  assert.throws(
    () => plan({ ...initial, taxBps: 500, hook: Keypair.generate().publicKey.toString() }),
    /transfer hook/,
  )
})
test('registry and market data preserve only supported tax rates', () => {
  const row = {
    mint: Keypair.generate().publicKey.toBase58(),
    protocol: 'meteora',
    status: 'finalized',
    launchedAt: Date.now(),
    supply: 100,
    symbol: 'ORB',
    name: 'Orbit',
    signature: bs58.encode(new Uint8Array(64)),
  }
  const read = (taxBps: unknown, protocol = 'meteora') =>
    parseRegistry({
      version: 1,
      network: 'mainnet-beta',
      source: 'customora',
      launches: [{ ...row, protocol, taxBps }],
    })
  for (const rate of [501, -1, 2.5, null, '200']) assert.throws(() => read(rate))
  assert.throws(() => read(1, 'raydium'))
  assert.equal(applyQuotes(read(500), [])[0].taxBps, 500)
  assert.equal(read(undefined)[0].taxBps, undefined)
})

test('paired SOL matches DBC migration after protocol and transfer fees', () => {
  assert.equal(DBC_MIGRATION_FEE_BPS, PROTOCOL_LIQUIDITY_MIGRATION_FEE_BPS)
  for (const [taxBps, expected] of [
    [0, 79.84],
    [1, 79.832016],
    [250, 77.844],
    [500, 75.848],
  ]) {
    const d = { ...initial, taxBps }
    assert.ok(Math.abs(pairedSol(d, curve(d)!) - expected) < 1e-9)
  }
  const ray = { ...initial, protocol: 'raydium' as const }
  assert.equal(pairedSol(ray, curve(ray)!), curve(ray)!.net)
})
