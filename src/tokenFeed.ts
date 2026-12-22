import { protocols as venues } from './model'
import bs58 from 'bs58'

export const feedUrls = {
  recent: 'https://api.jup.ag/tokens/v2/recent',
  launchlab: 'https://launch-mint-v1.raydium.io/get/list?sort=new&size=30',
  dbc: 'https://api.geckoterminal.com/api/v2/networks/solana/dexes/meteora-dbc/pools?include=base_token,quote_token&sort=h24_volume_usd_desc',
  quotes: 'https://api.jup.ag/tokens/v2/search?query=',
}
export const watchLimit = 20
export const interval = 20_000
export { venues }
export type Token = {
  mint: string
  name: string
  symbol: string
  platform: string
  origin: 'Jupiter' | 'Raydium' | 'GeckoTerminal'
  icon?: string
  created?: number
  firstPool?: number
  price?: number
  change?: number
  liquidity?: number
  fdv?: number
  buys?: number
  sells?: number
  supply?: number
  holders?: number
  flagged?: boolean
  watchOnly?: boolean
}

export type Listing = { rows: Token[]; missing: string[]; updated: number }

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
export function validMint(id: unknown): id is string {
  return (
    typeof id === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id) && bs58.decode(id).length === 32
  )
}
function label(value: unknown, length: number) {
  return typeof value === 'string'
    ? Array.from(
        value
          .replace(/[\p{Cc}\p{Cf}]/gu, '')
          .replace(/\s+/g, ' ')
          .trim(),
      )
        .slice(0, length)
        .join('')
    : ''
}
function numeric(value: unknown, signed = false) {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && (signed || n >= 0) ? n : undefined
}
function timestamp(value: unknown) {
  const t = typeof value === 'string' ? Date.parse(value) : numeric(value)
  return t && t >= Date.UTC(2020, 0, 1) && t < Date.now() + 60000 ? t : undefined
}

function token(
  mint: unknown,
  name: unknown,
  symbol: unknown,
  platform: string,
  origin: Token['origin'],
): Token | undefined {
  if (!validMint(mint)) return
  return {
    mint,
    name: label(name, 64) || 'Unnamed token',
    symbol: label(symbol, 20) || mint.slice(0, 6),
    platform,
    origin,
  }
}
function parseArray(data: unknown, map: (r: Record<string, unknown>) => Token | undefined) {
  if (!Array.isArray(data)) throw Error('Invalid response')
  const rows = data
    .slice(0, 100)
    .map((x) => map(record(x)))
    .filter((t): t is Token => !!t)
  if (data.length && !rows.length) throw Error('No valid listings')
  return rows
}
export function parseJupiter(data: unknown) {
  return parseArray(data, (r) => {
    const id = label(r.launchpad, 30).toLowerCase()
    // Do not give a third-party token name or unrecognised launchpad a protocol badge.
    const platform =
      id === 'met-dbc'
        ? venues.meteora
        : id === 'raydium-launchlab'
          ? venues.raydium
          : id === 'pump.fun'
            ? 'Pump.fun'
            : 'Other'
    const base = token(r.id, r.name, r.symbol, platform, 'Jupiter')
    if (!base) return
    const changes = record(r.stats5m)
    // Token creators control metadata. Load only fixed-format WebP thumbnails from Jupiter's cache.
    const icon =
      typeof r.icon === 'string' &&
      /^https:\/\/static\.datapi\.jup\.ag\/token-icons\/[a-f0-9]{64}\.webp$/.test(r.icon)
        ? r.icon
        : undefined
    return {
      ...base,
      icon,
      created: timestamp(r.createdAt),
      firstPool: timestamp(record(r.firstPool).createdAt),
      price: numeric(r.usdPrice),
      fdv: numeric(r.fdv),
      liquidity: numeric(r.liquidity),
      change: numeric(changes.priceChange, true),
      buys: numeric(changes.numBuys),
      sells: numeric(changes.numSells),
      supply: numeric(r.totalSupply),
      holders: numeric(r.holderCount),
      flagged: record(r.audit).isSus === true,
    }
  })
}
export function parseRaydium(data: unknown) {
  const root = record(data)
  if (root.success !== true) throw Error('LaunchLab unavailable')
  return parseArray(record(root.data).rows, (r) => {
    const base = token(r.mint, r.name, r.symbol, venues.raydium, 'Raydium')
    const firstPool = timestamp(r.createAt)
    if (!base || !firstPool) return
    return { ...base, firstPool, supply: numeric(r.supply) }
  })
}
export function parseMeteora(data: unknown) {
  const root = record(data)
  const assets = new Map<string, Record<string, unknown>>()
  if (Array.isArray(root.included))
    for (const item of root.included) {
      const a = record(record(item).attributes)
      if (validMint(a.address)) assets.set(a.address, a)
    }
  return parseArray(root.data, (r) => {
    const rel = record(r.relationships)
    const related = (key: string) => record(record(rel[key]).data).id
    if (related('dex') !== 'meteora-dbc') return
    const id = related('base_token')
    if (typeof id !== 'string' || !id.startsWith('solana_')) return
    const mint = id.slice(7),
      meta = assets.get(mint)
    const attrs = record(r.attributes),
      trades = record(record(attrs.transactions).m5)
    const base = token(mint, meta?.name, meta?.symbol, venues.meteora, 'GeckoTerminal')
    const firstPool = timestamp(attrs.pool_created_at)
    if (!base || !firstPool) return
    return {
      ...base,
      firstPool,
      price: numeric(attrs.base_token_price_usd),
      fdv: numeric(attrs.fdv_usd),
      liquidity: numeric(attrs.reserve_in_usd),
      change: numeric(record(attrs.price_change_percentage).m5, true),
      buys: numeric(trades.buys),
      sells: numeric(trades.sells),
    }
  })
}

export function mergeTokens(listings: Token[], quotes: Token[], watch: string[]) {
  const unique = new Map<string, Token>()
  // The launchpad lists identify the protocol. Jupiter provides cross-venue token metrics.
  for (const row of listings) if (!unique.has(row.mint)) unique.set(row.mint, row)
  for (const quote of quotes) {
    const prior = unique.get(quote.mint)
    if (!prior && !watch.includes(quote.mint)) continue
    unique.set(quote.mint, {
      ...quote,
      watchOnly: prior?.watchOnly ?? !prior,
      platform: prior?.platform ?? quote.platform,
      origin: prior?.origin ?? quote.origin,
      price: quote.price ?? prior?.price,
      change: quote.change ?? prior?.change,
      fdv: quote.fdv ?? prior?.fdv,
      liquidity: quote.liquidity ?? prior?.liquidity,
      // Keep the counts from a single data provider.
      buys: quote.buys == null && quote.sells == null ? prior?.buys : quote.buys,
      sells: quote.buys == null && quote.sells == null ? prior?.sells : quote.sells,
      supply: quote.supply ?? prior?.supply,
      flagged: quote.flagged || prior?.flagged,
      firstPool: quote.firstPool ?? prior?.firstPool,
    })
  }
  return [...unique.values()]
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

async function read(url: string, signal: AbortSignal) {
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
export async function fetchListing(watch: string[], signal: AbortSignal): Promise<Listing> {
  const missing: string[] = []
  async function source(url: string, label: string, parse: (v: unknown) => Token[]) {
    try {
      return parse(await read(url, signal))
    } catch {
      signal.throwIfAborted()
      missing.push(label)
      return []
    }
  }
  const [ray, met, recent] = await Promise.all([
    source(feedUrls.launchlab, 'LaunchLab', parseRaydium),
    source(feedUrls.dbc, 'Meteora DBC', parseMeteora),
    source(feedUrls.recent, 'Jupiter recent', parseJupiter),
  ])
  if (missing.length === 3) throw Error('All feeds unavailable')
  const ids = [
    ...new Set([
      ...watch.filter(validMint).slice(0, watchLimit),
      ...ray.map((t) => t.mint),
      ...met.map((t) => t.mint),
    ]),
  ].slice(0, 75)
  let quotes: Token[] = []
  if (ids.length) {
    // Batch all tracked mints in one call.
    quotes = await source(feedUrls.quotes + ids.join(','), 'Jupiter prices', parseJupiter)
  }
  const rows = mergeTokens([...ray, ...met, ...recent], [...recent, ...quotes], watch)
  return { rows, missing, updated: Date.now() }
}
