// Developer entry points. No wallet, private keys, blockhash, submission or
// funding endpoints. Pass only independently checked inputs from a trusted host.
import { Connection, PublicKey, Transaction } from '@solana/web3.js'
import {
  TOKEN_PROGRAM_ID,
  NATIVE_MINT,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
} from '@solana/spl-token'
import { DynamicBondingCurveClient } from '@meteora-ag/dynamic-bonding-curve-sdk'
import {
  LAUNCHPAD_PROGRAM,
  LAUNCHPAD_PLATFORM,
  LAUNCHPAD_CONFIG,
  LAUNCHPAD_AUTH,
  initializeV2,
  CpmmCreatorFeeOn,
  getPdaLaunchpadPoolId,
  getPdaLaunchpadVaultId,
  getPdaMetadataKey,
  getPdaCreatorVault,
  getPdaPlatformVault,
  buyExactInInstruction,
  PlatformConfig,
  LaunchpadConfig,
} from '@raydium-io/raydium-sdk-v2'
import BN from 'bn.js'
import { configId, decimals, issues, metadataIssues, parseSol, type Launch, type Limits } from '../model'
import { meteoraConfig } from './meteora'
import { raydiumParams, checkRaydium } from './raydium'

export interface BuildContext {
  creator: PublicKey
  mint: PublicKey
  metadataUri: string
  // Must come from a fresh, fee-aware protocol quote with slippage applied.
  minimumOutput?: bigint
}
function preflight(d: Launch, ctx: BuildContext, limits?: Limits) {
  const bad = [...issues(d, limits), ...metadataIssues(d)]
  if (bad.length) throw Error(bad[0])
  if (!/^(https:\/\/|ipfs:\/\/)\S+$/.test(ctx.metadataUri) || Buffer.byteLength(ctx.metadataUri) > 200)
    throw Error('Provide a valid metadata URI.')
  if (ctx.creator.equals(ctx.mint) || !PublicKey.isOnCurve(ctx.mint.toBytes()))
    throw Error('Use a fresh mint signer.')
  if (d.suffix && !ctx.mint.toBase58().endsWith(d.suffix))
    throw Error('Mint does not match the selected suffix.')
  if (d.hook)
    throw Error(
      'Transfer hook needs an audited program and remaining-account policy before transaction assembly.',
    )
  const input = parseSol(d.buy)!
  if (input && (!ctx.minimumOutput || ctx.minimumOutput < 1n || ctx.minimumOutput >= 2n ** 64n))
    throw Error('A positive minimum output quote is required.')
  return { buy: new BN(String(input)), min: new BN(String(ctx.minimumOutput ?? 0)) }
}

export async function prepareMeteora(
  connection: Connection,
  d: Launch,
  ctx: BuildContext,
  config: PublicKey,
) {
  const { creator, mint, metadataUri } = ctx
  const { buy, min } = preflight(d, ctx)
  if (config.equals(creator) || config.equals(mint)) throw Error('Use a separate config signer.')
  const client = new DynamicBondingCurveClient(connection, 'confirmed')
  return client.partner.createConfigAndPoolWithFirstBuy({
    ...meteoraConfig(d),
    config,
    payer: creator,
    quoteMint: NATIVE_MINT,
    feeClaimer: creator,
    leftoverReceiver: creator,
    preCreatePoolParam: {
      baseMint: mint,
      poolCreator: creator,
      name: d.name.trim(),
      symbol: d.symbol,
      uri: metadataUri,
    },
    firstBuyParam: buy.isZero()
      ? undefined
      : { buyer: creator, buyAmount: buy, minimumAmountOut: min, referralTokenAccount: null },
  })
}

// Mainnet account reads only. Refuse new restrictions instead of relying on
// cached API limits. The caller supplies an already funded WSOL ATA for buys.
export async function prepareRaydium(connection: Connection, d: Launch, ctx: BuildContext) {
  const program = LAUNCHPAD_PROGRAM,
    platform = LAUNCHPAD_PLATFORM,
    cfg = LAUNCHPAD_CONFIG
  const [globalAccount, platformAccount] = await connection.getMultipleAccountsInfo(
    [cfg, platform],
    'confirmed',
  )
  if (!globalAccount?.owner.equals(program) || !platformAccount?.owner.equals(program))
    throw Error('LaunchLab account owner mismatch.')
  const global = LaunchpadConfig.decode(globalAccount.data)
  const route = PlatformConfig.decode(platformAccount.data)
  if (cfg.toBase58() !== configId || global.curveType !== 0 || !global.mintB.equals(NATIVE_MINT))
    throw Error('Unsupported LaunchLab config.')
  if (route.restrictCurveParam || route.restrictGlobalConfig)
    throw Error('Platform restrictions require separate checks.')
  const limits = {
    fee: global.migrateFee.toNumber() / 1e9,
    raise: global.minFundRaisingB.toNumber() / 1e9,
    supply: global.minSupplyA.toNumber(),
    maxLock: global.maxLockRate.toNumber() / 1e4,
    minSale: global.minSellRateA.toNumber() / 1e4,
    minPool: global.minMigrateRateA.toNumber() / 1e4,
  }
  const { buy, min } = preflight(d, ctx, limits)
  checkRaydium(d, limits)
  const { supply, totalSell, totalLockedAmount, totalFundRaising } = raydiumParams(d, limits)
  const { creator, mint, metadataUri } = ctx
  const pool = getPdaLaunchpadPoolId(program, mint, NATIVE_MINT).publicKey
  const vault = getPdaLaunchpadVaultId(program, pool, mint).publicKey
  const quoteVault = getPdaLaunchpadVaultId(program, pool, NATIVE_MINT).publicKey
  const tx = new Transaction().add(
    initializeV2(
      program,
      creator,
      creator,
      cfg,
      platform,
      LAUNCHPAD_AUTH,
      pool,
      mint,
      NATIVE_MINT,
      vault,
      quoteVault,
      getPdaMetadataKey(mint).publicKey,
      TOKEN_PROGRAM_ID,
      decimals,
      d.name.trim(),
      d.symbol,
      metadataUri,
      {
        type: 'ConstantCurve',
        supply,
        totalSellA: totalSell,
        totalFundRaisingB: totalFundRaising,
        migrateType: 'cpmm',
      },
      totalLockedAmount,
      new BN(d.lock ? 30 * 86400 : 0),
      new BN(d.lock ? 360 * 86400 : 0),
      CpmmCreatorFeeOn.OnlyTokenB,
    ),
  )
  if (!buy.isZero()) {
    const userBase = getAssociatedTokenAddressSync(mint, creator)
    const userQuote = getAssociatedTokenAddressSync(NATIVE_MINT, creator)
    tx.add(createAssociatedTokenAccountIdempotentInstruction(creator, userBase, creator, mint))
    tx.add(
      buyExactInInstruction(
        program,
        creator,
        LAUNCHPAD_AUTH,
        cfg,
        platform,
        pool,
        userBase,
        userQuote,
        vault,
        quoteVault,
        mint,
        NATIVE_MINT,
        TOKEN_PROGRAM_ID,
        TOKEN_PROGRAM_ID,
        getPdaPlatformVault(program, platform, NATIVE_MINT).publicKey,
        getPdaCreatorVault(program, creator, NATIVE_MINT).publicKey,
        buy,
        min,
      ),
    )
  }
  return tx
}
