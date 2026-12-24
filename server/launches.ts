// Server-only transaction verification. No public write endpoint.
// Never accept a PendingLaunch from a client. Load it from the server's own
// pre-signing record and accept only the transaction id from the caller.
import type { Connection, PublicKey, VersionedTransactionResponse } from '@solana/web3.js'
import { prepareMeteora, prepareRaydium, type BuildContext } from '../src/chain/transactions'
import { validSignature, type LaunchReceipt } from '../src/launchRegistry'
import type { Launch } from '../src/model'

export const mainnetGenesis = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'

type PendingLaunch = Readonly<
  Pick<LaunchReceipt, 'mint' | 'protocol' | 'name' | 'symbol' | 'supply' | 'taxBps'> & {
    poolMessage: string
  }
>

export async function prepareTrackedLaunch(
  rpc: Connection,
  launch: Launch,
  inputs: BuildContext,
  config?: PublicKey,
) {
  const d = { ...launch }
  const ctx = { ...inputs }
  if (d.protocol === 'meteora' && !config) throw Error('Meteora requires a config signer.')
  if (d.protocol !== 'raydium' && d.protocol !== 'meteora') throw Error('Unknown protocol.')
  const built = d.protocol === 'meteora' ? await prepareMeteora(rpc, d, ctx, config!) : null
  const pool = built ? built.createPoolWithFirstBuyTx : await prepareRaydium(rpc, d, ctx)
  const transactions = built ? [built.createConfigTx, pool] : [pool]
  const lifetime = await rpc.getLatestBlockhash('confirmed')
  for (const tx of transactions) {
    tx.feePayer = ctx.creator
    tx.recentBlockhash = lifetime.blockhash
  }
  const pending: PendingLaunch = {
    mint: ctx.mint.toBase58(),
    protocol: d.protocol,
    name: d.name.trim(),
    symbol: d.symbol,
    supply: d.supply,
    ...(d.taxBps ? { taxBps: d.taxBps } : {}),
    poolMessage: pool.serializeMessage().toString('base64'),
  }
  return { pending, transactions, lifetime }
}

export async function finalizedLaunch(
  rpc: Connection,
  pending: PendingLaunch,
  signature: string,
): Promise<LaunchReceipt> {
  if (!validSignature(signature)) throw Error('Invalid transaction signature.')
  if ((await rpc.getGenesisHash()) !== mainnetGenesis) throw Error('Expected Solana mainnet.')
  const result = await rpc.getTransaction(signature, {
    commitment: 'finalized',
    maxSupportedTransactionVersion: 0,
  })
  return verifiedReceipt(pending, signature, result)
}

export function verifiedReceipt(
  pending: PendingLaunch,
  signature: string,
  result: VersionedTransactionResponse | null,
): LaunchReceipt {
  if (!result || result.meta?.err !== null || !result.blockTime)
    throw Error('Launch has not finalized successfully.')
  // The full message binds the blockhash, signer accounts, program, mint, pool,
  // instructions and parameters. A similar trade or matching suffix is insufficient.
  if (
    result.transaction.signatures[0] !== signature ||
    Buffer.from(result.transaction.message.serialize()).toString('base64') !== pending.poolMessage
  )
    throw Error('Transaction does not match the prepared Customora launch.')
  const { mint, protocol, name, symbol, supply } = pending
  return {
    mint,
    protocol,
    name,
    symbol,
    supply,
    ...(pending.taxBps ? { taxBps: pending.taxBps } : {}),
    signature,
    status: 'finalized',
    launchedAt: result.blockTime * 1000,
  }
}
