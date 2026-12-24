import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Keypair, Message, Transaction } from '@solana/web3.js'
import { generateKeyPairSync, sign } from 'node:crypto'
import bs58 from 'bs58'
import { initial, type Protocol } from '../src/model'
import { proofMessage, type Intent, encode64 } from '../src/launchApi'
import { launchFixture } from './launchFixture'
import { validateIntent } from '../server/engine'
import { SubmissionRejected } from '../server/rpc'
import { cloudPublisher, profileUrl } from '../server/pinata'
import { decode } from 'fast-png'

async function input(protocol: Protocol, buy: string, taxBps = 0) {
  const { privateKey } = generateKeyPairSync('ed25519')
  const payer = Keypair.fromSeed(privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32))
  const mint = Keypair.generate(),
    config = Keypair.generate()
  const intent: Intent = {
    id: crypto.randomUUID(),
    issued: Date.now(),
    pixels: encode64(new Uint8Array(262144)),
    storage: 'cloud',
    d: { ...initial, protocol, taxBps, suffix: '', name: 'Moon', symbol: 'MOON', buy },
    mint: mint.publicKey.toString(),
    creator: payer.publicKey.toString(),
    config: protocol === 'meteora' ? config.publicKey.toString() : '',
  }
  const signature = bs58.encode(sign(null, await proofMessage(intent), privateKey))
  return { intent, signature, signers: [payer, mint, config] }
}
for (const protocol of ['raydium', 'meteora'] as const)
  for (const taxBps of protocol === 'meteora' ? [0, 500] : [0])
    for (const buy of ['', '.1']) {
      test(
        protocol +
          (taxBps ? ' with 5% tax' : '') +
          (buy ? ' with buy' : ' without buy') +
          ' checks signatures and lists exactly once after finalization',
        async () => {
          const { intent, signature, signers } = await input(protocol, buy, taxBps)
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
              msg.accountKeys
                .slice(0, msg.header.numRequiredSignatures)
                .some((k) => k.equals(s.publicKey)),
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
          assert.equal(receipts[0].taxBps ?? 0, taxBps)
        },
      )
    }
test('old plans, explicit fee approvals and API tax limits', async () => {
  const { intent } = await input('meteora', '')
  delete intent.d.taxBps
  assert.doesNotThrow(() => validateIntent(intent))
  assert.doesNotMatch(new TextDecoder().decode(await proofMessage(intent)), /transfer tax/i)
  for (const taxBps of [-1, 1.5, 501, 1000, null, '250', false, NaN]) {
    assert.throws(
      () => validateIntent({ ...intent, d: { ...intent.d, taxBps: taxBps as number } }),
      /Transfer tax/i,
    )
  }
  const good = { ...intent, d: { ...intent.d, taxBps: 500 } }
  assert.doesNotThrow(() => validateIntent(good))
  assert.match(new TextDecoder().decode(await proofMessage(good)), /Fixed token transfer tax: 5%/)
  assert.throws(
    () => validateIntent({ ...good, d: { ...good.d, protocol: 'raydium' } }),
    /only available on Meteora/,
  )
  assert.throws(() => validateIntent({ ...good, d: { ...good.d, lock: 10 } }), /low float/)
  const { engine } = launchFixture()
  const taxed = await input('meteora', '', 500)
  await assert.rejects(
    engine.begin({ ...taxed.intent, d: { ...taxed.intent.d, taxBps: 499 } }, taxed.signature),
    /authorization|approval|signature/i,
  )
})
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
  await assert.rejects(engine.quote(id), /Launch check failed/)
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

async function preparedLaunch() {
  const fixture = launchFixture()
  const { intent, signature, signers } = await input('meteora', '')
  const { id } = intent
  await fixture.engine.begin(intent, signature)
  const quote = await fixture.engine.quote(id)
  const tx = Transaction.populate(Message.from(Buffer.from(quote.message, 'base64')))
  tx.sign(...signers)
  return { ...fixture, id, quote, wire: tx.serialize().toString('base64') }
}

test('a dropped RPC reply after acceptance never causes a duplicate launch', async () => {
  const { engine, rpc, sent, receipts, id, wire } = await preparedLaunch()
  const accept = rpc.sendRawTransaction
  let attempts = 0
  rpc.sendRawTransaction = async (bytes) => {
    attempts++
    await accept(bytes)
    throw Error('connection lost')
  }
  const concurrent = await Promise.allSettled([engine.submit(id, wire), engine.submit(id, wire)])
  assert.equal(concurrent.filter((item) => item.status === 'fulfilled').length, 1)
  assert.equal(attempts, 1)
  assert.equal(sent.size, 1)
  await assert.rejects(engine.quote(id), /status/)
  assert.equal((await engine.status(id)).phase, 'done')
  assert.equal((await engine.status(id)).phase, 'done')
  assert.equal(receipts.length, 1)
})

test('an unobserved send stays pending through expiry, then needs a new quote', async () => {
  const { engine, rpc, receipts, id, wire, quote } = await preparedLaunch()
  rpc.sendRawTransaction = async () => {
    throw Error('timeout')
  }
  await engine.submit(id, wire)
  rpc.getBlockHeight = async () => quote.validUntil + 1
  assert.equal((await engine.status(id)).phase, 'pending')
  rpc.getBlockHeight = async () => quote.validUntil + 33
  const next = await engine.status(id)
  assert.equal(next.phase, 'ready')
  assert.match(next.error!, /expired/)
  await assert.rejects(engine.submit(id, wire), /current/)
  assert.equal(receipts.length, 0)
})

test('failed on-chain execution cannot appear in Explore', async () => {
  const { engine, rpc, receipts, id, wire } = await preparedLaunch()
  await engine.submit(id, wire)
  rpc.getSignatureStatuses = async () => ({
    context: { slot: 1 },
    value: [
      {
        slot: 1,
        confirmations: null,
        confirmationStatus: 'finalized',
        err: { InstructionError: [0, 'InvalidArgument'] },
      },
    ],
  })
  const state = await engine.status(id)
  assert.equal(state.phase, 'ready')
  assert.match(state.error!, /failed on chain/)
  assert.equal(receipts.length, 0)
})

test('wrong network and insufficient funds are rejected before profile creation', async () => {
  const { engine, rpc, jobs } = launchFixture()
  const { intent, signature } = await input('meteora', '')
  const original = rpc.getGenesisHash
  rpc.getGenesisHash = async () => 'devnet'
  await assert.rejects(engine.begin(intent, signature), /mainnet/)
  rpc.getGenesisHash = original
  let reads = 0
  rpc.getBalance = async () => {
    reads++
    return 0
  }
  await assert.rejects(engine.begin(intent, signature), /Fund your/)
  assert.equal(reads, 1)
  assert.equal(jobs.size, 0)
})

test('an allocated mint or Meteora configuration prevents publishing a profile', async () => {
  for (const allocated of ['mint', 'config'] as const) {
    const { engine, rpc, jobs } = launchFixture()
    const { intent, signature } = await input('meteora', '')
    rpc.getBalance = async (key) =>
      key.toString() === intent.creator ? 1e9 : key.toString() === intent[allocated] ? 1 : 0
    await assert.rejects(engine.begin(intent, signature), /already exists/)
    assert.equal(jobs.size, 0)
  }
})
test('the node receives slot protection, enabled preflight and a bounded forwarding budget', async () => {
  const { engine, rpc, quote, id, wire } = await preparedLaunch()
  assert.equal(quote.priority, 10000)
  assert.equal(quote.minContextSlot, 1)
  const accept = rpc.sendRawTransaction
  let options: Parameters<typeof accept>[1]
  rpc.sendRawTransaction = async (bytes, opts) => {
    options = opts
    return accept(bytes)
  }
  await engine.submit(id, wire)
  assert.deepEqual(options, {
    maxRetries: 30,
    skipPreflight: false,
    preflightCommitment: 'confirmed',
    minContextSlot: quote.minContextSlot,
  })
})
test('a definite RPC refusal returns the same mint for a fresh approval without repeating setup', async () => {
  const { engine, rpc, sent, receipts } = launchFixture()
  const { intent, signature, signers } = await input('meteora', '.1')
  const id = intent.id
  await engine.begin(intent, signature)
  async function prepare() {
    const q = await engine.quote(id)
    const t = Transaction.populate(Message.from(Buffer.from(q.message, 'base64')))
    const msg = t.compileMessage()
    const required = msg.accountKeys.slice(0, msg.header.numRequiredSignatures)
    t.sign(...signers.filter((s) => required.some((key) => key.equals(s.publicKey))))
    return t.serialize().toString('base64')
  }
  await engine.submit(id, await prepare())
  const setup = await engine.status(id)
  const accept = rpc.sendRawTransaction
  const wire = await prepare()
  rpc.sendRawTransaction = async () => {
    throw new SubmissionRejected('Preflight failed. RPC rejected transaction.')
  }
  const retry = await engine.submit(id, wire)
  assert.equal(retry.phase, 'ready')
  assert.match(retry.error!, /Preflight failed/)
  assert.equal(retry.step, 1)
  assert.equal(retry.setupSignature, setup.setupSignature)
  await assert.rejects(engine.submit(id, wire), /current/)
  assert.equal(sent.size, 1)
  rpc.sendRawTransaction = accept
  const renewed = await prepare()
  assert.notEqual(renewed, wire)
  await engine.submit(id, renewed)
  assert.equal((await engine.status(id)).phase, 'done')
  assert.equal(sent.size, 2)
  assert.equal(receipts[0].mint, intent.mint)
})
