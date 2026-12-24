import { PublicKey, Transaction } from '@solana/web3.js'
import {
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createWithdrawWithheldTokensFromMintInstruction,
  createWithdrawWithheldTokensFromAccountsInstruction,
} from '@solana/spl-token'
import { claimLimit, type Batch, type ClaimPlan } from '../fees'
import { validMint } from '../launchRegistry'

export function checkBatch(batch: Batch) {
  if (
    !batch ||
    !Array.isArray(batch.sources) ||
    batch.sources.length > claimLimit ||
    !batch.sources.every(validMint) ||
    new Set(batch.sources).size !== batch.sources.length ||
    typeof batch.fromMint !== 'boolean' ||
    (!batch.fromMint && !batch.sources.length) ||
    typeof batch.amount !== 'string' ||
    !/^[1-9]\d{0,19}$/.test(batch.amount) ||
    BigInt(batch.amount) > 0xffffffffffffffffn
  )
    throw Error('Invalid fee batch.')
}
export function feeDestination(creator: string, mint: string) {
  return getAssociatedTokenAddressSync(
    new PublicKey(mint),
    new PublicKey(creator),
    false,
    TOKEN_2022_PROGRAM_ID,
  )
}

// Shared by the independent browser signer and the relay. Neither accepts an
// arbitrary program, beneficiary, instruction, SOL transfer or fee recipient.
export function claimTransaction(creator: string, mint: string, plan: ClaimPlan) {
  checkBatch(plan)
  if (
    !validMint(plan.blockhash) ||
    typeof plan.createAccount !== 'boolean' ||
    !validMint(creator) ||
    !validMint(mint) ||
    plan.sources.includes(creator) ||
    plan.sources.includes(mint)
  )
    throw Error('Invalid fee plan.')
  const wallet = new PublicKey(creator),
    token = new PublicKey(mint),
    destination = feeDestination(creator, mint)
  const tx = new Transaction({ feePayer: wallet, recentBlockhash: plan.blockhash })
  if (plan.createAccount)
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        wallet,
        destination,
        wallet,
        token,
        TOKEN_2022_PROGRAM_ID,
      ),
    )
  if (plan.fromMint)
    tx.add(
      createWithdrawWithheldTokensFromMintInstruction(
        token,
        destination,
        wallet,
        [],
        TOKEN_2022_PROGRAM_ID,
      ),
    )
  if (plan.sources.length)
    tx.add(
      createWithdrawWithheldTokensFromAccountsInstruction(
        token,
        destination,
        wallet,
        [],
        plan.sources.map((s) => new PublicKey(s)),
        TOKEN_2022_PROGRAM_ID,
      ),
    )
  return tx
}
