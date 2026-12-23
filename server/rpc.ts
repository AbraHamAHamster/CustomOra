import { Connection } from '@solana/web3.js'
import { mainnetGenesis } from './launches'

const nodes = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com']
export class RpcUnavailable extends Error {}

// Each launch request starts with getGenesisHash. A secondary public node must
// independently pass the same check before receiving any other chain requests.
// A configured dedicated endpoint is exclusive. Never retry a signed submission.
export function mainnetConnection(dedicated?: string, request: typeof fetch = fetch) {
  const endpoints = dedicated ? [dedicated] : nodes
  let index = 0
  let verified = false
  async function send(node: string, body: string) {
    const response = await request(node, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(dedicated ? 10000 : 6500),
    })
    if (!response.ok) throw Error(String(response.status))
    const json = await response.json()
    if (json?.jsonrpc !== '2.0' || json.error || !Object.hasOwn(json, 'result')) throw Error('rpc')
    return json
  }
  return new Connection(endpoints[0], {
    commitment: 'confirmed',
    disableRetryOnRateLimit: true,
    fetch: async (_url, init) => {
      const body = String(init?.body)
      const { method, id } = JSON.parse(body)
      const genesis = method === 'getGenesisHash'
      const broadcast = method === 'sendTransaction'
      const start = index
      let refusal = 'unavailable'
      for (let i = start; i < endpoints.length; i++) {
        if (broadcast && (i !== start || !verified)) break
        const node = endpoints[i]
        try {
          if (!genesis && (i !== index || !verified)) {
            const probe = await send(
              node,
              JSON.stringify({ jsonrpc: '2.0', id, method: 'getGenesisHash', params: [] }),
            )
            if (probe.id !== id || probe.result !== mainnetGenesis) throw Error('network')
          }
          const result = await send(node, body)
          if (result.id !== id) throw Error('response')
          if (genesis && result.result !== mainnetGenesis) throw Error('network')
          index = i
          verified = true
          return Response.json(result)
        } catch (e) {
          const code = e instanceof Error ? e.message : ''
          refusal = /^(?:[45]\d\d|network|response|rpc)$/.test(code) ? code : 'unavailable'
        }
      }
      // Method names are produced by the SDK. Do not echo provider bodies or URLs.
      throw new RpcUnavailable(
        'Solana RPC ' + method + ' failed (' + refusal + '). Check status and try again.',
      )
    },
  })
}
