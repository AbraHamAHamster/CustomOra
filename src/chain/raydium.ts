import { LaunchConstantProductCurve } from '@raydium-io/raydium-sdk-v2'
import BN from 'bn.js'
import { amounts, issues, type Launch, type Limits, decimals } from '../model'

export function raydiumParams(d: Launch, limits: Limits) {
  if (d.protocol !== 'raydium' || issues(d, limits).length)
    throw Error(issues(d, limits)[0] ?? 'Select Raydium.')
  const { total, locked, sale, quote } = amounts(d)
  return {
    supply: new BN(String(total)),
    totalSell: new BN(String(sale)),
    totalLockedAmount: new BN(String(locked)),
    totalFundRaising: new BN(String(quote)),
    migrateFee: new BN(Math.round(limits.fee * 1e9)),
  }
}

export function checkRaydium(d: Launch, limits: Limits) {
  const params = raydiumParams(d, limits)
  const { a, b } = LaunchConstantProductCurve.getInitParam(params)
  if (a.bitLength() > 64 || b.bitLength() > 64) throw Error('Virtual reserves exceed the program limit.')
  const price = LaunchConstantProductCurve.getPoolInitPriceByInit({
    a,
    b,
    decimalA: decimals,
    decimalB: 9,
  })
  return { startPrice: price.toNumber(), threshold: params.totalFundRaising.toString(), segments: 1 }
}
