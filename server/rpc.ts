import { Connection } from '@solana/web3.js'
import { mainnetGenesis } from './launches'

const nodes = ['https://api.mainnet.solana.com', 'https://solana-rpc.publicnode.com']
export class RpcUnavailable extends Error {}

// Only a positive refusal can release a pending signature before expiry.
// Transport failures, 5xx and unexpected replies always require reconciliation.
export class SubmissionRejected extends Error {}

export function chainReason(value: unknown) {
  if (value === 'BlockhashNotFound') return 'The Solana blockhash expired. Request a fresh approval.'
  if (
    value === 'InsufficientFundsForFee' ||
    value === 'AccountNotFound' ||
    (value && typeof value === 'object' && 'InsufficientFundsForRent' in value)
  )
    return 'Add SOL for fees, account rent and any creator buy.'
  if (value === 'AccountInUse') return 'A Solana account is busy. Wait a moment and retry.'
  if (value && typeof value === 'object' && 'InstructionError' in value) {
    const failure = value.InstructionError
    if (Array.isArray(failure) && Number.isSafeInteger(failure[0])) {
      const reason = failure[1]
      if (reason === 'InsufficientFunds') return 'Add SOL for fees, account rent and any creator buy.'
      const code = Number.isSafeInteger(reason?.Custom) ? ' (program code ' + reason.Custom + ')' : ''
      return 'Solana rejected instruction ' + (failure[0] + 1) + code + '.'
    }
  }
  return 'Check the launch settings and available SOL.'
}

// The public endpoints have fixed network identities. Cache only a successful
// genesis check briefly inside one server isolate. Balances and quotes stay live.
const publicGenesis = new Map<string, number>()
const publicCooldown = new Map<string, number>()

// Each launch request starts with getGenesisHash. A secondary public node must
// independently pass the same check before receiving any other chain requests.
// A configured dedicated endpoint is exclusive. Never retry a signed submission.
export function mainnetConnection(dedicated?: string, request: typeof fetch = fetch) {
  const endpoints = dedicated ? [dedicated] : nodes
  let index = 0
  let verified = false
  async function send(node: string, body: string) {
    const cached = request === fetch && !dedicated
    const query = JSON.parse(body)
    if (cached && (publicCooldown.get(node) ?? 0) > Date.now()) throw Error('429')
    if (cached && query.method === 'getGenesisHash' && (publicGenesis.get(node) ?? 0) > Date.now()) {
      return { jsonrpc: '2.0', id: query.id, result: mainnetGenesis }
    }
    const response = await request(node, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(dedicated ? 10000 : 6500),
    })
    if (!response.ok) {
      if (cached && response.status === 429) {
        const retry = Number(response.headers.get('Retry-After'))
        publicCooldown.set(node, Date.now() + 1000 * (Number.isFinite(retry) && retry > 0 ? retry : 12))
      }
      await response.body?.cancel()
      if (query.method === 'sendTransaction' && [401, 403, 429].includes(response.status))
        throw new SubmissionRejected(
          response.status === 429
            ? 'Solana RPC rate limit reached. Wait a minute before retrying.'
            : 'The RPC refused submission (HTTP ' +
                response.status +
                '). The site owner should check the RPC key and access restrictions.',
        )
      throw Error(String(response.status))
    }
    const json = await response.json()
    if (query.method === 'sendTransaction' && json?.jsonrpc === '2.0' && json.id === query.id) {
      const code = json.error?.code
      if (code === -32002 && json.error?.data?.err && json.error.data.err !== 'AlreadyProcessed')
        throw new SubmissionRejected('Preflight failed. ' + chainReason(json.error.data.err))
      if (code === -32003 || code === -32602 || code === -32601)
        throw new SubmissionRejected(
          'The RPC rejected this transaction (code ' + code + '). Check the wallet and RPC configuration.',
        )
      if (code === -32016)
        throw new SubmissionRejected('The RPC is behind the requested slot. Wait a moment and retry.')
    }
    if (json?.jsonrpc !== '2.0' || json.error || !Object.hasOwn(json, 'result')) throw Error('rpc')
    if (
      cached &&
      query.method === 'getGenesisHash' &&
      json.result === mainnetGenesis &&
      json.id === query.id
    )
      publicGenesis.set(node, Date.now() + 60000)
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
          if (e instanceof SubmissionRejected) throw e
          const code = e instanceof Error ? e.message : ''
          refusal = /^(?:[45]\d\d|network|response|rpc)$/.test(code) ? code : 'unavailable'
        }
      }
      if (refusal === '429')
        throw new RpcUnavailable(
          'Solana RPC rate limit reached during ' + method + '. Wait a minute before retrying.',
        )
      // Method names are produced by the SDK. Do not echo provider bodies or URLs.
      throw new RpcUnavailable(
        'Solana RPC ' + method + ' failed (' + refusal + '). Check status and try again.',
      )
    },
  })
}
