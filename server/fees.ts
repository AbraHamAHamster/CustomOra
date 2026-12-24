import { Connection, PublicKey, VersionedTransaction, type AccountInfo } from '@solana/web3.js'
import {
  TOKEN_2022_PROGRAM_ID,
  getTransferFeeAmount,
  getTransferFeeConfig,
  unpackAccount,
  unpackMint,
  AccountType,
  ACCOUNT_SIZE,
} from '@solana/spl-token'
import { Buffer } from 'buffer'
import bs58 from 'bs58'
import { parseRegistry, validMint, validSignature, type LaunchReceipt } from '../src/launchRegistry'
import {
  claimLimit,
  type Batch,
  type ClaimPlan,
  type FeeBalance,
  type FeeReview,
  type FeeStatus,
  type PendingFee,
} from '../src/fees'
import { checkBatch, claimTransaction, feeDestination } from '../src/chain/fees'
import { mainnetGenesis } from './launches'
import { Refusal } from './engine'
import { chainReason, SubmissionRejected } from './rpc'

function requireFee(value: unknown, message = 'Invalid fee request.'): asserts value {
  if (!value) throw new Refusal(message)
}
type Source = { pubkey: PublicKey; account: AccountInfo<Buffer> }
type Holding = { key: string; amount: bigint }
type Token = { mint: string; creator: string; taxBps: number }
const stale = 'The fees changed. Refresh and review a new withdrawal.'
const notEligible = 'Only the original creator can claim fees on this Customora launch.'

// Read only the finalized public receipts for the requesting address. No private
// job, intent, RPC URL or other database fields are returned to the browser.
export async function creatorTokens(
  base: string,
  key: string,
  creator: string,
  mint?: string,
  request: typeof fetch = fetch,
) {
  requireFee(validMint(creator) && PublicKey.isOnCurve(creator))
  if (mint !== undefined) requireFee(validMint(mint))
  const query = new URLSearchParams({
    select: 'receipt',
    creator: 'eq.' + creator,
    receipt: 'not.is.null',
    'receipt->>taxBps': 'not.is.null',
    order: 'created_at.desc',
    ...(mint ? { mint: 'eq.' + mint } : {}),
  })
  const response = await request(base + '/rest/v1/customora_jobs?' + query, {
    headers: { apikey: key, ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }) },
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw Error('Registry unavailable')
  const rows: { receipt: LaunchReceipt }[] = await response.json()
  return parseRegistry({
    network: 'mainnet-beta',
    version: 1,
    source: 'customora',
    launches: rows.map((r) => r.receipt),
  }).filter((t) => t.protocol === 'meteora' && !!t.taxBps && (!mint || t.mint === mint))
}

function verifyMint(token: Token, info: AccountInfo<Buffer> | null) {
  requireFee(info?.owner.equals(TOKEN_2022_PROGRAM_ID), notEligible)
  const mint = unpackMint(new PublicKey(token.mint), info, TOKEN_2022_PROGRAM_ID)
  const fees = getTransferFeeConfig(mint)
  requireFee(
    mint.isInitialized &&
      mint.decimals === 6 &&
      fees &&
      fees.withdrawWithheldAuthority.toBase58() === token.creator &&
      fees.transferFeeConfigAuthority.equals(PublicKey.default) &&
      [fees.olderTransferFee, fees.newerTransferFee].every(
        (f) => f.transferFeeBasisPoints === token.taxBps && f.maximumFee === 0xffffffffffffffffn,
      ),
    notEligible,
  )
  return fees.withheldAmount
}
function sourceBalance(mint: string, { pubkey, account }: Source) {
  const acc = unpackAccount(pubkey, account, TOKEN_2022_PROGRAM_ID)
  requireFee(acc.isInitialized && acc.mint.toBase58() === mint, stale)
  return getTransferFeeAmount(acc)?.withheldAmount ?? 0n
}

export function selectFees(mintAmount: bigint, holdings: Holding[], partial = false): FeeBalance {
  const available = holdings
    .filter((h) => h.amount > 0n)
    .sort((a, b) => (a.amount === b.amount ? a.key.localeCompare(b.key) : a.amount > b.amount ? -1 : 1))
  const batch = available.slice(0, claimLimit)
  const sum = (items: Holding[]) => items.reduce((total, h) => total + h.amount, mintAmount).toString()
  return {
    total: sum(available),
    count: available.length,
    mintAmount: String(mintAmount),
    partial,
    batch: { sources: batch.map((h) => h.key), fromMint: mintAmount > 0n, amount: sum(batch) },
  }
}

export async function feeBalance(token: Token, rpc: Connection) {
  const mint = new PublicKey(token.mint)
  const info = await rpc.getAccountInfoAndContext(mint, 'confirmed')
  const mintAmount = verifyMint(token, info.value)
  let sources: readonly Source[]
  try {
    sources = await rpc.getProgramAccounts(TOKEN_2022_PROGRAM_ID, {
      commitment: 'confirmed',
      minContextSlot: info.context.slot,
      filters: [
        { memcmp: { offset: 0, bytes: token.mint } },
        { memcmp: { offset: ACCOUNT_SIZE, bytes: bs58.encode(Uint8Array.of(AccountType.Account)) } },
      ],
    })
  } catch {
    // Some RPC plans disable program scans. Never present a failed scan as zero fees.
    return selectFees(mintAmount, [], true)
  }
  const holdings: Holding[] = []
  for (const source of sources) {
    const amount = sourceBalance(token.mint, source)
    if (amount > 0n) holdings.push({ key: source.pubkey.toBase58(), amount })
  }
  return selectFees(mintAmount, holdings)
}

// Re-read this exact set before both approval and submission. A public harvest
// can move withheld amounts to the mint between scans, even without the creator.
async function inspect(token: Token, batch: Batch, rpc: Connection) {
  try {
    checkBatch(batch)
  } catch {
    throw new Refusal('Invalid fee batch.')
  }
  const destination = feeDestination(token.creator, token.mint)
  const ids = batch.sources.map((k) => new PublicKey(k))
  const {
    context,
    value: [mint, account, ...sources],
  } = await rpc.getMultipleAccountsInfoAndContext(
    [new PublicKey(token.mint), destination, ...ids],
    'confirmed',
  )
  const withheld = verifyMint(token, mint)
  let total = batch.fromMint ? withheld : 0n
  for (const [i, source] of sources.entries()) {
    requireFee(source, stale)
    total += sourceBalance(token.mint, { pubkey: ids[i], account: source })
  }
  requireFee(total >= BigInt(batch.amount), stale)
  const createAccount = !account || (account.owner.equals(PublicKey.default) && account.data.length === 0)
  const recipient = createAccount ? null : unpackAccount(destination, account, TOKEN_2022_PROGRAM_ID)
  if (recipient)
    requireFee(
      recipient.isInitialized &&
        !recipient.isFrozen &&
        recipient.owner.toBase58() === token.creator &&
        recipient.mint.toBase58() === token.mint,
      'Check your receiving token account.',
    )
  return { destination, createAccount, total, slot: context.slot }
}

export async function reviewFees(token: Token, batch: Batch, rpc: Connection): Promise<FeeReview> {
  const { destination, createAccount, total, slot } = await inspect(token, batch, rpc)
  const {
    context,
    value: { blockhash, lastValidBlockHeight },
  } = await rpc.getLatestBlockhashAndContext({ commitment: 'confirmed', minContextSlot: slot })
  const plan = {
    sources: batch.sources,
    fromMint: batch.fromMint,
    amount: String(total),
    createAccount,
    blockhash,
  }
  const tx = claimTransaction(token.creator, token.mint, plan)
  const message = tx.compileMessage()
  const [fee, sim] = await Promise.all([
    rpc.getFeeForMessage(message, 'confirmed'),
    rpc.simulateTransaction(new VersionedTransaction(message), {
      sigVerify: false,
      commitment: 'confirmed',
      minContextSlot: context.slot,
      accounts: { addresses: [destination.toBase58()], encoding: 'base64' },
    }),
  ])
  requireFee(
    !sim.value.err,
    'Withdrawal check failed. ' + chainReason(sim.value.err) + ' Nothing was submitted.',
  )
  const rent = createAccount ? sim.value.accounts?.[0]?.lamports : 0
  requireFee(
    rent != null &&
      Number.isSafeInteger(rent) &&
      rent >= 0 &&
      fee.value != null &&
      Number.isSafeInteger(fee.value) &&
      fee.value >= 0,
    'Could not estimate SOL costs. Refresh and try again.',
  )
  return {
    plan,
    destination: destination.toBase58(),
    validUntil: lastValidBlockHeight,
    fee: fee.value,
    rent,
  }
}

function canonical(creator: string, mint: string, plan: ClaimPlan) {
  try {
    return claimTransaction(creator, mint, plan)
  } catch {
    throw new Refusal('Invalid withdrawal instructions.')
  }
}
export async function submitFees(token: Token, plan: ClaimPlan, wire: string, rpc: Connection) {
  requireFee(typeof wire === 'string' && wire.length <= 1644)
  const bytes = Buffer.from(wire, 'base64')
  const tx = canonical(token.creator, token.mint, plan)
  // Only a legacy transaction with exactly one signature over our independently
  // constructed message can be relayed. No user-provided transaction is executed as-is.
  requireFee(
    bytes.length <= 1232 && bytes[0] === 1 && bytes.subarray(65).equals(tx.serializeMessage()),
    'Withdrawal changed. Nothing submitted.',
  )
  tx.addSignature(new PublicKey(token.creator), bytes.subarray(1, 65))
  requireFee(tx.verifySignatures(), 'Wallet approval failed. Nothing submitted.')
  const { slot, createAccount } = await inspect(token, plan, rpc)
  requireFee(createAccount === plan.createAccount, stale)
  const signature = bs58.encode(bytes.subarray(1, 65))
  try {
    const accepted = await rpc.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
      preflightCommitment: 'confirmed',
      maxRetries: 2,
      minContextSlot: slot,
    })
    if (accepted !== signature) throw Error('Unknown response')
  } catch (e) {
    if (e instanceof SubmissionRejected) throw new Refusal(e.message)
    // An RPC timeout can still mean acceptance. The client tracks the original
    // signature across refreshes. Never resend an uncertain transaction.
  }
  return { signature }
}

export async function feeStatus(token: Token, pending: PendingFee, rpc: Connection): Promise<FeeStatus> {
  requireFee(
    pending &&
      validSignature(pending.signature) &&
      Number.isSafeInteger(pending.validUntil) &&
      pending.validUntil > 0,
  )
  const tx = canonical(token.creator, token.mint, pending.plan)
  tx.addSignature(new PublicKey(token.creator), Buffer.from(bs58.decode(pending.signature)))
  requireFee(tx.verifySignatures(), 'Invalid claim receipt.')
  const status = (await rpc.getSignatureStatuses([pending.signature], { searchTransactionHistory: true }))
    .value[0]
  if (!status) {
    if (
      (await rpc.getBlockHeight('finalized')) > pending.validUntil &&
      !(await rpc.isBlockhashValid(pending.plan.blockhash, { commitment: 'finalized' })).value
    )
      return { state: 'expired' }
    return { state: 'pending' }
  }
  if (status.confirmationStatus !== 'confirmed' && status.confirmationStatus !== 'finalized')
    return { state: 'pending' }
  if (status.err) return { state: 'failed' }
  const result = await rpc.getTransaction(pending.signature, {
    commitment: 'confirmed',
    maxSupportedTransactionVersion: 0,
  })
  if (!result?.meta) return { state: 'pending' }
  requireFee(
    !result.meta.err && Buffer.from(result.transaction.message.serialize()).equals(tx.serializeMessage()),
    'Unable to verify the confirmed withdrawal.',
  )
  const destination = feeDestination(token.creator, token.mint)
  const index = tx.compileMessage().accountKeys.findIndex((k) => k.equals(destination))
  const balance = (rows: typeof result.meta.preTokenBalances) =>
    rows?.find(
      (t) =>
        t.accountIndex === index &&
        t.mint === token.mint &&
        (t.owner === undefined || t.owner === token.creator),
    )?.uiTokenAmount.amount
  const before = balance(result.meta.preTokenBalances),
    after = balance(result.meta.postTokenBalances)
  requireFee(
    after !== undefined && (before !== undefined || pending.plan.createAccount),
    'Check the confirmed amount on Solscan.',
  )
  const difference = BigInt(after) - BigInt(before ?? 0)
  requireFee(difference >= 0n, 'Check the confirmed amount on Solscan.')
  return { state: 'confirmed', amount: String(difference) }
}

type FeeRequest = { creator: string } & (
  | { action: 'feeTokens' }
  | { action: 'feeBalance'; mint: string }
  | { action: 'feeReview'; mint: string; batch: Batch }
  | { action: 'feeSubmit'; mint: string; plan: ClaimPlan; wire: string }
  | { action: 'feeStatus'; mint: string; pending: PendingFee }
)
export async function handleFees(base: string, key: string, rpc: Connection, data: FeeRequest) {
  const { creator, action } = data
  if (action === 'feeTokens') return { tokens: await creatorTokens(base, key, creator) }
  const { mint } = data
  requireFee(validMint(mint))
  const [receipt] = await creatorTokens(base, key, creator, mint)
  requireFee(receipt?.taxBps, notEligible)
  const token = { creator, mint, taxBps: receipt.taxBps }
  requireFee((await rpc.getGenesisHash()) === mainnetGenesis, 'Mainnet unavailable.')
  switch (action) {
    case 'feeBalance':
      return feeBalance(token, rpc)
    case 'feeReview':
      return reviewFees(token, data.batch, rpc)
    case 'feeSubmit':
      return submitFees(token, data.plan, data.wire, rpc)
    case 'feeStatus':
      return feeStatus(token, data.pending, rpc)
    default:
      throw new Refusal('Unknown fee operation.')
  }
}
