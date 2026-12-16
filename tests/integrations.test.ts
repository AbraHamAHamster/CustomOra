import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Connection, Keypair, PublicKey, type AccountInfo } from '@solana/web3.js'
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
