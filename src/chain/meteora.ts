import {
  ActivationType,
  BaseFeeMode,
  buildCurve,
  buildCurveWithMidPrice,
  type BuildCurveParams,
  CollectFeeMode,
  MigrationFeeOption,
  MigrationOption,
  MigratedCollectFeeMode,
  DammV2DynamicFeeMode,
  TransferFeeWithheldAuthority,
  MigratedTransferFeeAuthorityOption,
  TokenType,
  TokenAuthorityOption,
  validateConfigParameters,
  getPriceFromSqrtPrice,
} from '@meteora-ag/dynamic-bonding-curve-sdk'
import { PublicKey } from '@solana/web3.js'
import BN from 'bn.js'
import { curve, allocation, amounts, decimals, issues, type Launch, WSOL } from '../model'

export function meteoraConfig(d: Launch) {
  if (d.protocol !== 'meteora' || issues(d).length) throw Error(issues(d)[0] ?? 'Select Meteora.')
  const { locked } = amounts(d)
  const params: BuildCurveParams = {
    token: {
      tokenType: d.hook || d.taxBps ? TokenType.Token2022 : TokenType.SPLToken,
      tokenBaseDecimal: decimals,
      tokenQuoteDecimal: 9,
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: d.supply,
      leftover: d.bend ? Math.max(10, Math.ceil(d.supply * 0.1)) / 1e6 : 0,
    },
    activationType: ActivationType.Timestamp,
    percentageSupplyOnMigration: allocation(d).pool,
    migrationQuoteThreshold: d.target,
    fee: {
      baseFeeParams: {
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: { startingFeeBps: 100, endingFeeBps: 100, numberOfPeriod: 0, totalDuration: 0 },
      },
      dynamicFeeEnabled: false,
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage: 100,
      poolCreationFee: 0,
      enableFirstSwapWithMinFee: false,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      migrationFeeOption: d.taxBps ? MigrationFeeOption.Customizable : MigrationFeeOption.FixedBps25,
      ...(d.taxBps
        ? {
            migratedPoolFee: {
              collectFeeMode: MigratedCollectFeeMode.Compounding,
              dynamicFee: DammV2DynamicFeeMode.Disabled,
              poolFeeBps: 25,
              compoundingFeeBps: 0,
            },
          }
        : {}),
      migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
    },
    liquidityDistribution: {
      creatorPermanentLockedLiquidityPercentage: 100,
      creatorLiquidityPercentage: 0,
      partnerLiquidityPercentage: 0,
      partnerPermanentLockedLiquidityPercentage: 0,
    },
    lockedVesting: {
      totalLockedVestingAmount: Number(locked) / 1e6,
      cliffUnlockAmount: 0,
      cliffDurationFromMigrationTime: d.lock ? 30 * 86400 : 0,
      numberOfVestingPeriod: d.lock ? 12 : 0,
      totalVestingDuration: d.lock ? 360 * 86400 : 0,
    },
  }
  const m = curve(d)!
  const config = d.bend
    ? buildCurveWithMidPrice({
        ...params,
        initialMarketCap: m.start,
        migrationMarketCap: m.end,
        midPrice: m.fdv(m.sale / 2) / d.supply,
      })
    : buildCurve(params)
  if (d.lock) {
    // The SDK helper rounds down to whole tokens per period. Preserve fractional
    // units for low-supply launches, with just the raw-unit remainder at cliff.
    config.lockedVesting.amountPerPeriod = new BN(String(locked / 12n))
    config.lockedVesting.cliffUnlockAmount = new BN(String(locked % 12n))
  }
  return {
    ...config,
    transferFeeParameters: d.taxBps
      ? {
          transferFeeBasisPoints: d.taxBps,
          withheldAuthority: TransferFeeWithheldAuthority.Creator,
          migratedTransferFeeAuthorityOption: MigratedTransferFeeAuthorityOption.Immutable,
        }
      : null,
  }
}

export function checkMeteora(d: Launch) {
  const config = meteoraConfig(d)
  const transferHookProgram = d.hook ? new PublicKey(d.hook) : undefined
  // Non-default placeholder only for the offline SDK address check. The actual
  // recipient must be the creator when constructing transactions.
  validateConfigParameters(
    { ...config, leftoverReceiver: new PublicKey(WSOL) },
    {
      transferFeeParameters: config.transferFeeParameters,
      isTransferHook: !!d.hook,
      transferHookProgram,
    },
  )
  return {
    startPrice: Number(getPriceFromSqrtPrice(config.sqrtStartPrice, decimals, 9)),
    threshold: config.migrationQuoteThreshold.toString(),
    segments: config.curve.length,
  }
}
