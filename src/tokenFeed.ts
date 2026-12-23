import { configured, callLaunch } from './launchClient'
import { protocols as venues } from './model'
import { parseRegistry, validMint, type LaunchReceipt } from './launchRegistry'

export const feedUrls = {
  registry: '/customora-launches.json',
  quotes: 'https://api.jup.ag/tokens/v2/search?query=',
}
export const watchLimit = 20
export const interval = 20_000
export { venues }
type Metrics = {
  icon?: string
  marketCap?: number
  volume?: number
  price?: number
  change?: number
  liquidity?: number
  fdv?: number
  buys?: number
  sells?: number
  holders?: number
  flagged?: boolean
}
export type Token = LaunchReceipt & Metrics & { platform: string }
export type Listing = { rows: Token[]; missing: string[]; updated: number }

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
function numeric(value: unknown, signed = false) {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && (signed || n >= 0) ? n : undefined
}

// Market data can fill metrics for an exact mint. It cannot add a launch, override
// its identity or assign a launchpad, even if a provider returns extra matches.
export function applyQuotes(launches: LaunchReceipt[], data: unknown): Token[] {
  if (!Array.isArray(data)) throw Error('Invalid quote response')
  const metrics = new Map<string, Metrics>()
  for (const item of data) {
    const r = record(item)
    if (!validMint(r.id)) continue
    const changes = record(r.stats5m)
    // Token creators control metadata. Load only fixed-format WebP thumbnails from Jupiter's cache.
    const icon =
      typeof r.icon === 'string' &&
      /^https:\/\/static\.datapi\.jup\.ag\/token-icons\/[a-f0-9]{64}\.webp$/.test(r.icon)
        ? r.icon
        : undefined

    const day = record(r.stats24h)
    const buy = numeric(day.buyVolume),
      sell = numeric(day.sellVolume)
    metrics.set(r.id, {
      marketCap: numeric(r.mcap),
      volume: buy != null && sell != null ? buy + sell : undefined,
      icon,
      price: numeric(r.usdPrice),
      fdv: numeric(r.fdv),
      liquidity: numeric(r.liquidity),
      change: numeric(changes.priceChange, true),
      buys: numeric(changes.numBuys),
      sells: numeric(changes.numSells),
      holders: numeric(r.holderCount),
      flagged: record(r.audit).isSus === true,
    })
  }
  return launches.map((launch) => ({
    ...launch,
    platform: venues[launch.protocol],
    ...metrics.get(launch.mint),
  }))
}

// Jupiter allows 0.5 requests/second without a key. Remember just the time in
// this tab so back/forward navigation and a page reload share the same budget.
const timeKey = 'customora.jupiter.lastRequest'
let lastJupiter = 0
async function paceJupiter(signal: AbortSignal) {
  const now = Date.now()
  try {
    const stored = Number(sessionStorage.getItem(timeKey))
    if (stored <= now) lastJupiter = Math.max(lastJupiter, stored)
  } catch {
    // The in-memory timestamp also works when storage is blocked.
  }
  const delay = 2050 - (now - lastJupiter)
  if (delay > 0 && delay <= 2050) await new Promise((resolve) => setTimeout(resolve, delay))
  signal.throwIfAborted()
  lastJupiter = Date.now()
  try {
    sessionStorage.setItem(timeKey, String(lastJupiter))
  } catch {
    // Storage is optional.
  }
}

export async function read(url: string, signal: AbortSignal) {
  const jupiter = url.startsWith('https://api.jup.ag/')
  if (jupiter) await paceJupiter(signal)
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal.throwIfAborted()
  signal.addEventListener('abort', cancel, { once: true })
  const timeout = setTimeout(cancel, 6500)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      redirect: 'error',
      mode: jupiter ? 'cors' : 'same-origin',
      referrerPolicy: 'no-referrer',
      // Reuse Jupiter's 5–10 second cache during rapid navigation.
      cache: jupiter ? 'default' : 'no-store',
    })
    if (!response.ok) throw Error('Feed unavailable')
    return (await response.json()) as unknown
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', cancel)
  }
}
export async function fetchListing(signal: AbortSignal): Promise<Listing> {
  const launches = parseRegistry(
    configured
      ? await callLaunch('list', {}, AbortSignal.any([signal, AbortSignal.timeout(12000)]))
      : await read(feedUrls.registry, signal),
  )
  const rows: Token[] = []
  let partial = false
  // Never query a watchlist, a vanity suffix or a general Solana discovery endpoint.
  // An empty registry makes zero third-party requests.
  for (let i = 0; i < launches.length; i += 75) {
    const batch = launches.slice(i, i + 75)
    const ids = batch.map((t) => t.mint).join(',')
    try {
      rows.push(...applyQuotes(batch, await read(feedUrls.quotes + ids, signal)))
    } catch {
      signal.throwIfAborted()
      partial = true
      rows.push(...applyQuotes(batch, []))
    }
  }
  return { rows, missing: partial ? ['Jupiter market data'] : [], updated: Date.now() }
}
