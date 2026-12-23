import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mainnetConnection } from '../server/rpc'
import { mainnetGenesis } from '../server/launches'
function fakeRpc(respond: (host: string, method: string) => unknown, dedicated?: string) {
  const calls: string[] = []
  const connection = mainnetConnection(dedicated, async (url, init) => {
    const { method, id } = JSON.parse(String(init?.body))
    const host = new URL(String(url)).host
    calls.push(host + ' ' + method)
    const result = respond(host, method)
    if (result instanceof Response) return result
    return Response.json({ id, jsonrpc: '2.0', result })
  })
  return { connection, calls }
}
test('public RPC fallback checks mainnet before sending any account request', async () => {
  const { connection, calls } = fakeRpc((host, method) => {
    if (method === 'getGenesisHash') return mainnetGenesis
    if (host === 'api.mainnet-beta.solana.com') return new Response('overloaded', { status: 429 })
    return 104
  })
  await connection.getGenesisHash()
  assert.equal(await connection.getBlockHeight(), 104)
  assert.deepEqual(calls, [
    'api.mainnet-beta.solana.com getGenesisHash',
    'api.mainnet-beta.solana.com getBlockHeight',
    'solana-rpc.publicnode.com getGenesisHash',
    'solana-rpc.publicnode.com getBlockHeight',
  ])
})
test('a dedicated RPC never leaks requests or provider messages to public fallbacks', async () => {
  const { connection, calls } = fakeRpc(
    () => new Response('sensitive response', { status: 503 }),
    'https://private.invalid/secret',
  )
  await assert.rejects(
    connection.getGenesisHash(),
    (e) => e instanceof Error && e.message.includes('503') && !/secret|private|sensitive/.test(e.message),
  )
  assert.deepEqual(calls, ['private.invalid getGenesisHash'])
})
test('a secondary RPC on a different network is never used', async () => {
  const { connection, calls } = fakeRpc((host) =>
    host.startsWith('api.') ? new Response('', { status: 503 }) : 'other-network',
  )
  await assert.rejects(connection.getGenesisHash(), /network/)
  assert.equal(calls.length, 2)
})
test('a lost send response is not broadcast a second time', async () => {
  const { connection, calls } = fakeRpc((host, method) => {
    if (method === 'getGenesisHash') return mainnetGenesis
    throw Error('unexpected transport failure')
  })
  await connection.getGenesisHash()
  await assert.rejects(connection.sendRawTransaction(Buffer.from('offline placeholder')), /unavailable/)
  assert.deepEqual(calls, [
    'api.mainnet-beta.solana.com getGenesisHash',
    'api.mainnet-beta.solana.com sendTransaction',
  ])
})
