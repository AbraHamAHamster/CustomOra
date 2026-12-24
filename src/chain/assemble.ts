// Deterministic assembly shared by the service and the wallet verification worker.
// The only variable chain inputs are the current Raydium config and platform accounts.
import { Connection, PublicKey, Transaction, ComputeBudgetProgram, SystemProgram } from '@solana/web3.js'
import {
  TOKEN_PROGRAM_ID,
  NATIVE_MINT,
  MINT_SIZE,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createSyncNativeInstruction,
} from '@solana/spl-token'
import { getQuoteFromInputAmount } from '@meteora-ag/dynamic-bonding-curve-sdk'
import {
  Curve,
  LaunchConstantProductCurve,
  LaunchpadConfig,
  PlatformConfig,
  LAUNCHPAD_PROGRAM,
} from '@raydium-io/raydium-sdk-v2'
import { Buffer } from 'buffer'
import BN from 'bn.js'
import { type Launch, parseSol, snapshot } from '../model'
import { meteoraConfig } from './meteora'
import { raydiumParams } from './raydium'
import { prepareMeteora, prepareRaydium } from './transactions'

// One small, deterministic priority fee. Both server and wallet worker must
// agree on every instruction. No tip account or extra transfer is involved.
const units = 400_000
const microLamports = 25_000
export const priorityFee = (units * microLamports) / 1_000_000

export interface Spec {
  d: Launch
  mint: string
  creator: string
  config: string
}
export type Assembly = Spec & { uri: string; accounts: string[]; blockhash: string }

function offline(accounts: Buffer[]) {
  const connection = new Connection('https://offline.invalid', 'confirmed')
  const info = (data: Buffer, owner: PublicKey) => ({ data, owner, lamports: 0, executable: false })
  connection.getMultipleAccountsInfo = async () => accounts.map((data) => info(data, LAUNCHPAD_PROGRAM))
  // The wrapped SOL mint has nine decimals and no Token-2022 transfer fee.
  connection.getAccountInfo = async (id) => {
    if (!id.equals(NATIVE_MINT)) return null
    const data = Buffer.alloc(MINT_SIZE)
    data[44] = 9
    data[45] = 1
    return info(data, TOKEN_PROGRAM_ID)
  }
  connection.getEpochInfo = async () => ({ absoluteSlot: 0, epoch: 0, slotIndex: 0, slotsInEpoch: 1 })
  return connection
}

function minimum(d: Launch, accounts: Buffer[], buy: bigint) {
  if (!buy) return 0n
  const amount = new BN(buy.toString())
  let tokens: BN
  if (d.protocol === 'meteora') {
    tokens = getQuoteFromInputAmount({
      config: meteoraConfig(d),
      swapBaseForQuote: false,
      amountIn: amount,
      slippageBps: 0,
      baseTransferFeeBasisPoints: d.taxBps || undefined,
    }).excludedTransferFeeAmountOut
  } else {
    const g = LaunchpadConfig.decode(accounts[0]),
      p = PlatformConfig.decode(accounts[1])
    const inputs = raydiumParams(d, { ...snapshot, fee: g.migrateFee.toNumber() / 1e9 })
    const { a, b } = LaunchConstantProductCurve.getInitParam(inputs)
    tokens = Curve.buyExactIn({
      poolInfo: {
        virtualA: a,
        virtualB: b,
        realA: new BN(0),
        realB: new BN(0),
        totalSellA: inputs.totalSell,
        totalFundRaisingB: inputs.totalFundRaising,
      },
      amountB: amount,
      protocolFeeRate: g.tradeFeeRate,
      platformFeeRate: p.feeRate,
      creatorFeeRate: p.creatorFeeRate,
      curveType: 0,
      shareFeeRate: new BN(0),
      transferFeeConfigA: undefined,
      slot: 0,
    }).amountA.amount
  }
  const floor = (BigInt(tokens.toString()) * 99n) / 100n
  if (floor < 1n) throw Error('Creator buy is too small.')
  return floor
}

export async function assemble(input: Assembly) {
  const { d, uri, blockhash } = input
  if (
    !/^ipfs:\/\/[A-Za-z0-9]{32,128}$/.test(uri) &&
    uri !== 'https://customora.fun/t/' + input.mint + '.json'
  )
    throw Error('Invalid metadata URI.')
  const creator = new PublicKey(input.creator),
    mint = new PublicKey(input.mint)
  const accounts = input.accounts.map((a) => Buffer.from(a, 'base64'))
  const rpc = offline(accounts)
  const buy = parseSol(d.buy)
  if (buy === null) throw Error('Invalid buy amount.')
  const minimumOutput = minimum(d, accounts, buy)
  const ctx = { creator, mint, metadataUri: uri, minimumOutput }
  const build = (...parts: Transaction[]) => {
    const tx = new Transaction({ feePayer: creator, recentBlockhash: blockhash })
    tx.add(
      ComputeBudgetProgram.setComputeUnitLimit({ units }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports }),
      ...parts,
    )
    return tx
  }
  let transactions: Transaction[]
  if (d.protocol === 'meteora') {
    const { createConfigTx: setup, createPoolWithFirstBuyTx: pool } = await prepareMeteora(
      rpc,
      d,
      ctx,
      new PublicKey(input.config),
    )
    // Leave any pre-existing WSOL account open. The SDK would close and unwrap it.
    pool.instructions = pool.instructions.filter(
      (ix) => !(ix.programId.equals(TOKEN_PROGRAM_ID) && ix.data[0] === 9),
    )
    const combined = build(setup, pool)
    try {
      combined.serialize({ requireAllSignatures: false, verifySignatures: false })
      transactions = [combined]
    } catch {
      transactions = [build(setup), build(pool)]
    }
  } else {
    const pool = await prepareRaydium(rpc, d, ctx)
    if (buy) {
      const ata = getAssociatedTokenAddressSync(NATIVE_MINT, creator)
      pool.instructions.splice(
        1,
        0,
        createAssociatedTokenAccountIdempotentInstruction(creator, ata, creator, NATIVE_MINT),
        SystemProgram.transfer({ fromPubkey: creator, toPubkey: ata, lamports: buy }),
        createSyncNativeInstruction(ata),
      )
    }
    transactions = [build(pool)]
  }
  for (const tx of transactions) tx.serialize({ requireAllSignatures: false, verifySignatures: false })
  return { transactions, minimumOutput: String(minimumOutput) }
}
