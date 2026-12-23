import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Keypair, Message, Transaction } from '@solana/web3.js'
import { generateKeyPairSync, sign } from 'node:crypto'
import bs58 from 'bs58'
import { initial, type Protocol } from '../src/model'
import { proofMessage, type Intent, encode64 } from '../src/launchApi'
import { launchFixture } from './launchFixture'
import { cloudPublisher, profileUrl } from '../server/pinata'
import { decode } from 'fast-png'

async function input(protocol: Protocol, buy: string) {
  const { privateKey } = generateKeyPairSync('ed25519')
  const payer = Keypair.fromSeed(privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32))
  const mint = Keypair.generate(),
    config = Keypair.generate()
  const intent: Intent = {
    id: crypto.randomUUID(),
    issued: Date.now(),
    pixels: encode64(new Uint8Array(262144)),
    storage: 'cloud',
    d: { ...initial, protocol, suffix: '', name: 'Moon', symbol: 'MOON', buy },
    mint: mint.publicKey.toString(),
    creator: payer.publicKey.toString(),
    config: protocol === 'meteora' ? config.publicKey.toString() : '',
  }
  const signature = bs58.encode(sign(null, await proofMessage(intent), privateKey))
  return { intent, signature, signers: [payer, mint, config] }
}
for (const protocol of ['raydium', 'meteora'] as const)
  for (const buy of ['', '.1']) {
    test(
      protocol +
        (buy ? ' with buy' : ' without buy') +
        ' checks signatures and lists exactly once after finalization',
      async () => {
        const { intent, signature, signers } = await input(protocol, buy)
        const { id } = intent
        const { engine, sent, receipts } = launchFixture()
        const state = await engine.begin(intent, signature)
        await assert.rejects(engine.begin(intent, signature), /already/)
        assert.equal(state.steps, protocol === 'meteora' && buy ? 2 : 1)
        for (let n = 0; n < state.steps; n++) {
          const q = await engine.quote(id)
          assert.equal(q.step, n)
          assert.equal(BigInt(q.minimum) > 0n, !!buy)
          const tx = Transaction.populate(Message.from(Buffer.from(q.message, 'base64')))
          const msg = tx.compileMessage()
          const active = signers.filter((s) =>
            msg.accountKeys.slice(0, msg.header.numRequiredSignatures).some((k) => k.equals(s.publicKey)),
          )
          tx.sign(...active)
          const wire = tx.serialize()
          const modified = Buffer.from(wire)
          modified[1] ^= 1
          await assert.rejects(engine.submit(id, modified.toString('base64')), /signature/)
          modified[modified.length - 1] ^= 1
          await assert.rejects(engine.submit(id, modified.toString('base64')), /changed/)
          assert.equal(sent.size, n)
          assert.equal((await engine.submit(id, wire.toString('base64'))).phase, 'pending')
          await assert.rejects(engine.submit(id, wire.toString('base64')), /current/)
          assert.equal(sent.size, n + 1)
          assert.equal(receipts.length, 0)
          await engine.status(id)
        }
        assert.equal((await engine.status(id)).phase, 'done')
        assert.equal(receipts.length, 1)
        assert.equal(receipts[0].mint, intent.mint)
      },
    )
  }
test('only a fresh wallet approval for this exact upload is accepted', async () => {
  const { engine, jobs } = launchFixture()
  const { intent, signature } = await input('meteora', '')
  await assert.rejects(engine.begin({ ...intent, issued: 0 }, signature), /expired/)
  await assert.rejects(
    engine.begin({ ...intent, d: { ...intent.d, name: 'Altered' } }, signature),
    /authorization/,
  )
  await assert.rejects(engine.begin({ ...intent, d: { ...intent.d, buy: '20' } }, signature), /exceeds/)
  assert.equal(jobs.size, 0)
})
test('a failed simulation and an expired quote both prevent submission', async () => {
  const { engine, rpc, sent } = launchFixture()
  const { intent, signature, signers } = await input('meteora', '')
  const { id } = intent
  await engine.begin(intent, signature)
  const quote = await engine.quote(id)
  const tx = Transaction.populate(Message.from(Buffer.from(quote.message, 'base64')))
  tx.sign(...signers)
  rpc.getBlockHeight = async () => 250
  await assert.rejects(engine.submit(id, tx.serialize().toString('base64')), /expired/)
  rpc.simulateTransaction = async () => ({
    context: { slot: 1 },
    value: { err: 'InstructionError', logs: [] },
  })
  await assert.rejects(engine.quote(id), /Simulation failed/)
  assert.equal(sent.size, 0)
})
test('Cloud metadata includes only intended fields and a fresh server-encoded PNG', async () => {
  const { intent } = await input('raydium', '')
  const build = cloudPublisher('https://storage.example', 'test', intent.mint, async (_, init) => {
    const { metadata, mint, logo_png } = JSON.parse(String(init?.body))
    assert.equal(mint, intent.mint)
    assert.deepEqual(Object.keys(metadata), ['name', 'symbol', 'description', 'image'])
    assert.equal(metadata.image, profileUrl(mint).replace('.json', '.png'))
    const image = decode(Buffer.from(logo_png, 'base64'))
    assert.deepEqual([image.width, image.height], [256, 256])
    return new Response(null, { status: 201 })
  })
  const out = await build(intent.d, new Uint8Array(262144))
  assert.equal(out.uri, profileUrl(intent.mint))
})
