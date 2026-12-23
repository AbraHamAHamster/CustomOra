import { test } from 'node:test'
import bs58 from 'bs58'
import { prepareTrackedLaunch, finalizedLaunch } from '../server/launches'
import { parseRegistry } from '../src/launchRegistry'
import assert from 'node:assert/strict'
import {
  Connection,
  Keypair,
  PublicKey,
  type AccountInfo,
  type TransactionResponse,
} from '@solana/web3.js'
import { NATIVE_MINT, TOKEN_PROGRAM_ID, MINT_SIZE } from '@solana/spl-token'
import {
  LAUNCHPAD_CONFIG,
  LAUNCHPAD_PROGRAM,
  LaunchpadConfig,
  PlatformConfig,
} from '@raydium-io/raydium-sdk-v2'
import { prepareMeteora, prepareRaydium } from '../src/chain/transactions'
import { initial, type Launch } from '../src/model'
import { uploadMetadata } from '../server/pinata'

const ctx = {
  creator: Keypair.generate().publicKey,
  mint: Keypair.generate().publicKey,
  metadataUri: 'https://example.org/token.json',
}
const draft: Launch = { ...initial, name: 'Test', symbol: 'TST', suffix: '' }
const account = (owner: PublicKey, data: Buffer): AccountInfo<Buffer> => ({
  owner,
  data,
  executable: false,
  lamports: 1,
  rentEpoch: 0,
})
function fixture() {
  const rpc = new Connection('http://127.0.0.1:8899', 'confirmed')
  rpc.getEpochInfo = async () => ({ absoluteSlot: 1, epoch: 1, slotIndex: 1, slotsInEpoch: 100 })
  rpc.getAccountInfo = async (id) => {
    if (!id.equals(NATIVE_MINT)) return null
    const data = Buffer.alloc(MINT_SIZE)
    data[44] = 9
    data[45] = 1
    return account(TOKEN_PROGRAM_ID, data)
  }
  rpc.getMultipleAccountsInfo = async (ids) => {
    assert.ok(ids[0].equals(LAUNCHPAD_CONFIG))
    const data = Buffer.alloc(LaunchpadConfig.span)
    NATIVE_MINT.toBuffer().copy(data, 19 + 8 * 8)
    return [
      account(LAUNCHPAD_PROGRAM, data),
      account(LAUNCHPAD_PROGRAM, Buffer.alloc(PlatformConfig.span)),
    ]
  }
  return rpc
}
test('Meteora prepares separate unsigned config and pool, optional buy in pool transaction', async () => {
  const rpc = fixture()
  const id = Keypair.generate().publicKey
  const plain = await prepareMeteora(rpc, { ...draft, supply: 100 }, ctx, id)
  const bought = await prepareMeteora(
    rpc,
    { ...draft, supply: 100, buy: '.1' },
    { ...ctx, minimumOutput: 350000n },
    id,
  )
  assert.equal(plain.createConfigTx.signatures.length, 0)
  assert.equal(plain.createConfigTx.instructions.length, 1)
  assert.ok(
    bought.createPoolWithFirstBuyTx.instructions.length >
      plain.createPoolWithFirstBuyTx.instructions.length,
  )
  await assert.rejects(prepareMeteora(rpc, { ...draft, hook: ctx.mint.toBase58() }, ctx, id), /audited/)
  await assert.rejects(prepareMeteora(rpc, { ...draft, buy: '0.1' }, ctx, id), /minimum output/)
})
test('Raydium assembles CPMM initialization and optional first buy with WSOL', async () => {
  const rpc = fixture()
  const d: Launch = { ...draft, protocol: 'raydium' }
  const tx = await prepareRaydium(rpc, d, ctx)
  assert.equal(tx.instructions.length, 1)
  assert.ok(tx.instructions[0].programId.equals(LAUNCHPAD_PROGRAM))
  assert.equal(tx.signatures.length, 0)
  const withBuy = await prepareRaydium(
    rpc,
    { ...d, buy: '.05' },
    { ...ctx, minimumOutput: 1_800_000_000_000n },
  )
  assert.equal(withBuy.instructions.length, 3)
  assert.ok(withBuy.instructions[2].programId.equals(LAUNCHPAD_PROGRAM))
  await assert.rejects(prepareRaydium(rpc, { ...d, buy: '5' }, ctx), /Creator buy/)
})
test('Pinata uses authorization only on the server and uploads image before JSON', async () => {
  const calls: File[] = []
  const cid = 'bafy' + 'a'.repeat(50)
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, 'https://uploads.pinata.cloud/v3/files')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer fake-test-token')
    const body = init?.body as FormData
    calls.push(body.get('file') as File)
    return Response.json({ data: { cid } })
  }
  const logo = 'data:image/webp;base64,' + btoa('RIFF0000WEBPtest')
  await assert.rejects(uploadMetadata(draft, '', request), /missing/)
  await assert.rejects(
    uploadMetadata({ ...draft, image: 'data:text/plain,hello' }, 'fake-test-token', request),
    /WebP/,
  )
  await uploadMetadata({ ...draft, image: logo }, 'fake-test-token', request)
  assert.deepEqual(
    calls.map((f) => f.type),
    ['image/webp', 'application/json'],
  )
  const result = await calls[1].text()
  assert.equal(JSON.parse(result).image, 'ipfs://' + cid)
  assert.ok(!result.includes('fake-test-token'))
})

for (const protocol of ['meteora', 'raydium'] as const) {
  test(
    protocol + ' only lists the exact successful finalized pool transaction prepared by Customora',
    async () => {
      const rpc = fixture()
      const signature = bs58.encode(new Uint8Array(64).fill(3))
      rpc.getLatestBlockhash = async () => ({
        blockhash: Keypair.generate().publicKey.toBase58(),
        lastValidBlockHeight: 1000,
      })
      rpc.getGenesisHash = async () => '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
      const { pending, transactions } = await prepareTrackedLaunch(
        rpc,
        { ...draft, protocol },
        ctx,
        Keypair.generate().publicKey,
      )
      assert.equal(transactions.length, protocol === 'meteora' ? 2 : 1)
      const pool = transactions.at(-1)!
      const finalized: TransactionResponse = {
        slot: 400,
        blockTime: 1735830120,
        transaction: { signatures: [signature], message: pool.compileMessage() },
        meta: { err: null, fee: 5000, preBalances: [], postBalances: [] },
      }
      let result: TransactionResponse | null = null
      rpc.getTransaction = async (id: string, options?: { commitment?: string }) => {
        assert.equal(id, signature)
        assert.equal(options?.commitment, 'finalized')
        return result
      }
      await assert.rejects(finalizedLaunch(rpc, pending, signature), /not finalized/)
      result = { ...finalized, meta: null }
      await assert.rejects(finalizedLaunch(rpc, pending, signature), /not finalized/)
      result = { ...finalized, meta: { ...finalized.meta!, err: 'TransactionError' } }
      await assert.rejects(finalizedLaunch(rpc, pending, signature), /not finalized/)
      result = finalized
      const receipt = await finalizedLaunch(rpc, pending, signature)
      assert.equal(receipt.mint, ctx.mint.toBase58())
      assert.equal(receipt.protocol, protocol)
      assert.equal(receipt.launchedAt, 1735830120000)
      assert.equal('poolMessage' in receipt, false)
      assert.deepEqual(
        parseRegistry({ source: 'customora', network: 'mainnet-beta', version: 1, launches: [receipt] }),
        [receipt],
      )
      pool.recentBlockhash = Keypair.generate().publicKey.toBase58()
      result = { ...finalized, transaction: { signatures: [signature], message: pool.compileMessage() } }
      await assert.rejects(finalizedLaunch(rpc, pending, signature), /does not match/)
      if (protocol === 'meteora') {
        result = {
          ...finalized,
          transaction: { signatures: [signature], message: transactions[0].compileMessage() },
        }
        await assert.rejects(finalizedLaunch(rpc, pending, signature), /does not match/)
      }
      result = finalized
      rpc.getGenesisHash = async () => 'devnet'
      await assert.rejects(finalizedLaunch(rpc, pending, signature), /mainnet/)
    },
  )
}
