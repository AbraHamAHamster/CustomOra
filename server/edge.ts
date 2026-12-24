import { cloudPublisher, profileUrl, uploadLaunchAssets } from './pinata'
import { validMint } from '../src/launchRegistry'
import { decode64 } from '../src/launchApi'
import { mainnetConnection, RpcUnavailable } from './rpc'
import { LaunchEngine, Refusal } from './engine'
import { cloudStore } from './store'
import { marketFor } from './market'
import { handleFees } from './fees'

type Environment = { get: (key: string) => string | undefined }
type Background = (work: Promise<void>) => void
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'apikey, authorization, content-type, x-client-info',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: cors })
async function read(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    throw new Refusal('JSON required.')
  const stream = request.body?.getReader()
  if (!stream) throw new Refusal('Missing request.')
  const bytes = new Uint8Array(360000)
  let offset = 0
  while (true) {
    const { value, done } = await stream.read()
    if (done) break
    if (value.length + offset > bytes.length) {
      await stream.cancel()
      throw new Refusal('Request too large.')
    }
    bytes.set(value, offset)
    offset += value.length
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0, offset)))
  } catch {
    throw new Refusal('Invalid request.')
  }
}
export function createHandler(env: Environment, wait: Background) {
  const base = env.get('SUPABASE_URL') || '',
    key = env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  const store = cloudStore(base, key)
  const endpoint = env.get('SOLANA_RPC_URL') || 'https://api.mainnet.solana.com'
  const pinata = env.get('PINATA_JWT') || ''
  const storage = pinata ? 'pinata' : 'cloud'
  const trialUri = (mint: string) => (pinata ? 'ipfs://' + 'b'.repeat(59) : profileUrl(mint))
  const enabled = Boolean(
    base && key && endpoint.startsWith('https://') && env.get('CUSTOMORA_PAUSED') !== 'true',
  )
  const engine = endpoint.startsWith('https://')
    ? new LaunchEngine(
        mainnetConnection(env.get('SOLANA_RPC_URL')),
        store,
        storage,
        (mint) =>
          pinata ? (d, pixels) => uploadLaunchAssets(d, pixels, pinata) : cloudPublisher(base, key, mint),
        trialUri,
      )
    : undefined
  async function reconcile(id?: string) {
    if (!engine) return
    try {
      if (!id) {
        const due = await store('due')
        if (due?.id) await engine.status(due.id)
        return
      }
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 4500))
        if ((await engine.status(id)).phase !== 'pending') return
      }
    } catch {
      /* A future status check or registry read resumes confirmation. */
    }
  }
  return async (request: Request) => {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors, status: 204 })
    try {
      if (request.method === 'GET') {
        const action = new URL(request.url).searchParams.get('action')
        if (action === 'market') {
          const mint = new URL(request.url).searchParams.get('mint')
          if (!validMint(mint)) return respond({ receipt: null })
          const market = await marketFor(base, key, mint, mainnetConnection(env.get('SOLANA_RPC_URL')))
          return respond(market ?? { receipt: null })
        }
        if (action === 'profile') {
          const asset = new URL(request.url).searchParams.get('asset') ?? ''
          const [mint, ext] = asset.split('.')
          if (!validMint(mint) || !['json', 'png'].includes(ext) || asset !== mint + '.' + ext)
            return respond({ error: 'Unknown asset.' }, 404)
          const field = ext === 'json' ? 'metadata' : 'logo_png'
          const response = await fetch(
            base + '/rest/v1/customora_profiles?select=' + field + '&mint=eq.' + mint + '&limit=1',
            {
              headers: {
                apikey: key,
                ...(key.startsWith('sb_') ? {} : { Authorization: 'Bearer ' + key }),
              },
              redirect: 'error',
            },
          )
          if (!response.ok) throw Error('Profile unavailable')
          const [row] = await response.json()
          if (!row) return respond({ error: 'Unknown mint.' }, 404)
          return new Response(ext === 'json' ? JSON.stringify(row.metadata) : decode64(row.logo_png), {
            headers: {
              ...cors,
              'content-type': ext === 'json' ? 'application/json' : 'image/png',
              'cache-control': 'public, max-age=86400',
            },
          })
        }
        if (action === 'list') {
          const launches = await store('list')
          wait(reconcile())
          return respond({ network: 'mainnet-beta', version: 1, source: 'customora', launches })
        }
        if (action === 'status') {
          return respond({
            enabled,
            storage,
            reason: enabled
              ? undefined
              : 'Mainnet launches are offline. You can still simulate and export.',
          })
        }
        return respond({ error: 'Unknown operation.' }, 404)
      }
      if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405)
      const data = await read(request)
      if (engine && data?.action === 'check') return respond(await engine.status(data.id))
      if (engine && data?.action === 'feeStatus')
        return respond(await handleFees(base, key, mainnetConnection(env.get('SOLANA_RPC_URL')), data))
      if (!engine || !enabled) return respond({ error: 'Mainnet launches are offline.' }, 503)
      switch (data?.action) {
        case 'feeTokens':
        case 'feeBalance':
        case 'feeReview':
        case 'feeSubmit':
          return respond(await handleFees(base, key, mainnetConnection(env.get('SOLANA_RPC_URL')), data))
        case 'begin':
          try {
            return respond(await engine.begin(data.intent, data.signature))
          } catch (e) {
            // RPC reads in begin all precede the database reservation and publication.
            if (e instanceof RpcUnavailable)
              return respond(
                { error: e.message + ' No upload or payment was started.', unstarted: true },
                503,
              )
            throw e
          }
        case 'quote':
          return respond(await engine.quote(data.id))
        case 'submit': {
          const result = await engine.submit(data.id, data.wire)
          wait(reconcile(data.id))
          return respond(result)
        }
        default:
          return respond({ error: 'Unknown operation.' }, 400)
      }
    } catch (e) {
      // Provider errors can include secret URLs. Keep them out of responses and logs.
      if (e instanceof RpcUnavailable) return respond({ error: e.message }, 503)
      if (e instanceof Refusal) return respond({ error: e.message }, 400)
      return respond(
        { error: 'The launch service could not complete this step. Check status before retrying.' },
        503,
      )
    }
  }
}
