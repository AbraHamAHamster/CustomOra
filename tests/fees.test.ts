import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Keypair, SystemProgram, Transaction } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { creatorTokens, feeBalance, reviewFees, submitFees, feeStatus, selectFees } from '../server/fees'
import { claimTransaction } from '../src/chain/fees'
import { claimLimit, tokenUnits } from '../src/fees'
import { feeFixture } from './feeFixture'
const key = () => Keypair.generate().publicKey.toString()
const wallet = Keypair.generate()
const creator = wallet.publicKey.toString()
async function fixture() {
  const f = feeFixture(creator)
  const { batch } = await feeBalance(f.token, f.rpc)
  const quote = await reviewFees(f.token, batch, f.rpc)
  const signed = claimTransaction(creator, f.token.mint, quote.plan)
  signed.sign(wallet)
  return { ...f, batch, quote, signed }
}
test('only finalized taxed receipts from this creator are eligible, no private fields leak', async () => {
  const { receipt } = feeFixture(creator)
  const list = await creatorTokens('https://offline.invalid', 'test', creator, undefined, async (url) => {
    const q = new URL(String(url)).searchParams
    assert.equal(q.get('creator'), 'eq.' + creator)
    assert.equal(q.get('select'), 'receipt')
    assert.equal(q.get('receipt'), 'not.is.null')
    return Response.json([
      { receipt: { ...receipt, private: 'no' } },
      { receipt: { ...receipt, mint: key(), signature: '1'.repeat(64), taxBps: 0 } },
    ])
  })
  assert.deepEqual(list, [receipt])
  await assert.rejects(
    creatorTokens('https://offline.invalid', 'test', 'bad', undefined, async () => {
      throw Error('unexpected fetch')
    }),
    /Invalid fee/,
  )
})
test('six decimals and capped, largest-first batches preserve exact balances including the mint', () => {
  const holdings = Array.from({ length: claimLimit + 1 }, (_, i) => ({
    key: key(),
    amount: BigInt(i + 1),
  }))
  const summary = selectFees(1n, holdings)
  assert.equal(summary.count, claimLimit + 1)
  assert.equal(summary.batch.sources.length, claimLimit)
  assert.equal(summary.batch.sources[0], holdings.at(-1)!.key)
  assert.equal(BigInt(summary.total) - BigInt(summary.batch.amount), 1n)
  assert.equal(tokenUnits('123456789999999999'), '123,456,789,999.999999')
  assert.equal(tokenUnits('1'), '0.000001')
  assert.equal(tokenUnits('0'), '0')
  const tx = claimTransaction(creator, key(), { ...summary.batch, blockhash: key(), createAccount: true })
  assert.ok(tx.serialize({ requireAllSignatures: false }).length <= 1232)
})
test('scan checks actual withdrawal authority and distinguishes partial results from no fees', async () => {
  const { token, rpc, state } = feeFixture(creator)
  const balance = await feeBalance(token, rpc)
  assert.equal(balance.total, '32000000')
  assert.equal(balance.batch.fromMint, true)
  state.scanFails = true
  const partial = await feeBalance(token, rpc)
  assert.ok(partial.partial)
  assert.equal(partial.total, '1750000')
  state.authority = key()
  await assert.rejects(feeBalance(token, rpc), /original creator/)
  await assert.rejects(reviewFees(token, balance.batch, rpc), /original creator/)
})
test('the only allowed destination is the creator ATA and rent is shown if missing', async () => {
  const { token, destination, batch, rpc, state } = await fixture()
  state.existing = false
  const review = await reviewFees(token, batch, rpc)
  assert.equal(review.rent, 2200000)
  assert.equal(review.fee, 5000)
  assert.equal(review.destination, destination.toString())
  const tx = claimTransaction(creator, token.mint, review.plan)
  assert.deepEqual(
    tx.instructions.map((ix) => ix.programId.toBase58()),
    [ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].map((id) => id.toBase58()),
  )
  assert.ok(tx.instructions[0].keys[2].pubkey.equals(wallet.publicKey))
  for (const ix of tx.instructions.slice(1)) assert.ok(ix.keys[1].pubkey.equals(destination))
})
test('reject stale fees, redirected instructions, invalid signatures and duplicated sources before sending', async () => {
  const { token, batch, quote, signed, rpc, state } = await fixture()
  const submit = (t: Transaction) => submitFees(token, quote.plan, t.serialize().toString('base64'), rpc)
  const other = Transaction.from(signed.serialize())
  other.add(
    SystemProgram.transfer({
      fromPubkey: wallet.publicKey,
      toPubkey: Keypair.generate().publicKey,
      lamports: 1,
    }),
  )
  other.sign(wallet)
  await assert.rejects(submit(other), /changed/)
  const altered = signed.serialize()
  altered[1] ^= 1
  await assert.rejects(submitFees(token, quote.plan, altered.toString('base64'), rpc), /approval/)
  await assert.rejects(
    reviewFees(token, { ...batch, sources: [...batch.sources, ...batch.sources] }, rpc),
    /Invalid fee/,
  )
  state.withheld = 0n
  await assert.rejects(submit(signed), /fees changed/)
  assert.equal(state.sent, 0)
})
test('a dropped response is reconciled using the signed transaction and actual wallet delta', async () => {
  const { token, quote, signed, rpc, state } = await fixture()
  const send = rpc.sendRawTransaction
  rpc.sendRawTransaction = async (bytes) => {
    await send(bytes)
    throw Error('lost response')
  }
  const { signature } = await submitFees(token, quote.plan, signed.serialize().toString('base64'), rpc)
  const track = { ...quote, signature }
  assert.equal((await feeStatus(token, track, rpc)).state, 'pending')
  state.confirmed = true
  assert.deepEqual(await feeStatus(token, track, rpc), { state: 'confirmed', amount: '32000000' })
  await assert.rejects(feeStatus(token, { ...track, signature: '1'.repeat(64) }, rpc), /Invalid claim/)
  assert.equal(state.sent, 1)
})
test('mint-only, account-only and expired approvals take separate paths', async () => {
  const { token, rpc, state, quote, signed } = await fixture()
  state.mintFees = 0n
  assert.equal((await feeBalance(token, rpc)).batch.fromMint, false)
  state.withheld = 0n
  state.mintFees = 1n
  const { batch } = await feeBalance(token, rpc)
  assert.deepEqual(batch.sources, [])
  assert.equal((await reviewFees(token, batch, rpc)).plan.amount, '1')
  rpc.getBlockHeight = async () => 556
  rpc.isBlockhashValid = async () => ({ context: { slot: 4500 }, value: false })
  const bs58 = (await import('bs58')).default
  assert.equal(
    (await feeStatus(token, { ...quote, signature: bs58.encode(signed.signature!) }, rpc)).state,
    'expired',
  )
})
