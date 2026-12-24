export type Protocol = 'meteora' | 'raydium'
export const presets = { Gentle: 65, Balanced: 80, Steep: 85 } as const
export type Shape = keyof typeof presets | 'Custom'
export interface Launch {
  protocol: Protocol
  name: string
  symbol: string
  description: string
  website: string
  twitter?: string
  telegram?: string
  image: string
  supply: number
  shape: Shape
  sell: number // percent of non-vested supply
  bend: number // Meteora early price adjustment
  target: number // net quote reserve in SOL
  lock: number // percent of full supply
  buy: string // SOL text, parsed to integer lamports
  suffix: 'ora' | ''
  taxBps?: number // optional for existing signed recovery records and saved drafts
  hook: string
}
export const initial: Launch = {
  protocol: 'meteora',
  name: '',
  symbol: '',
  description: '',
  website: '',
  image: '',
  supply: 1_000_000_000,
  shape: 'Balanced',
  sell: 80,
  bend: 0,
  target: 80,
  lock: 0,
  taxBps: 0,
  hook: '',
  buy: '',
  suffix: 'ora',
}
export const standard = {
  shape: initial.shape,
  sell: initial.sell,
  bend: 0,
  target: 80,
  lock: 0,
  taxBps: 0,
  hook: '',
}
export const isStandard = (d: Launch) =>
  d.shape === 'Balanced' && d.sell === 80 && !d.lock && d.target === 80 && !d.bend && !d.hook && !d.taxBps
export const protocols = { meteora: 'Meteora DBC', raydium: 'Raydium LaunchLab' }
export const destinations = { meteora: 'DAMM v2', raydium: 'Raydium CPMM' }
export const decimals = 6
export const maxSupply = 1_000_000_000_000
export const WSOL = 'So11111111111111111111111111111111111111112'
export const configId = '6s1xP3hpbAfFoNtUNF8mfHsjr2Bd97JxFJRWLbL6aHuX'
export const configsUrl = 'https://launch-mint-v1.raydium.io/main/configs'
export type Limits = {
  fee: number
  raise: number
  supply: number
  maxLock: number
  minSale: number
  minPool: number
}
export const snapshot: Limits = {
  fee: 0,
  raise: 24,
  supply: 10_000_000,
  maxLock: 80,
  minSale: 20,
  minPool: 15,
}

export function parseLimits(body: unknown): Limits {
  type RecordData = Record<string, unknown>
  const rows = (body as { data?: { data?: { key: RecordData }[] } })?.data?.data
  const entry = rows?.find(
    ({ key }) => key.pubKey === configId && key.curveType === 0 && key.mintB === WSOL,
  )?.key
  if (!entry) throw Error('SOL config unavailable')
  const number = (key: string, scale = 1) => {
    const n = Number(entry[key])
    if (!/^\d+$/.test(String(entry[key])) || !Number.isSafeInteger(n))
      throw Error('Invalid Raydium limits')
    return n / scale
  }
  return {
    fee: number('migrateFee', 1e9),
    raise: number('minFundRaisingB', 1e9),
    supply: number('minSupplyA'),
    maxLock: number('maxLockRate', 1e4),
    minSale: number('minSellRateA', 1e4),
    minPool: number('minMigrateRateA', 1e4),
  }
}

// Six decimals make every whole-percent split exact. Use integers in all SDK inputs.
export function amounts(d: Launch) {
  const total = BigInt(d.supply) * 10n ** BigInt(decimals)
  const locked = (total * BigInt(d.lock)) / 100n
  const sale = ((total - locked) * BigInt(d.sell)) / 100n
  const quote = BigInt(d.target) * 1_000_000_000n
  return { total, locked, sale, pool: total - locked - sale, quote }
}
export const allocation = (d: Launch) => ({
  sale: ((100 - d.lock) * d.sell) / 100,
  pool: ((100 - d.lock) * (100 - d.sell)) / 100,
  locked: d.lock,
})

// For a constant product range, q(s)=y*s/(x-s). The end spot must equal
// (quote - migration fee)/pool. Solve both boundary conditions for x,y.
export function curve(d: Launch, limits: Limits = snapshot) {
  const { sale, pool } = allocation(d)
  const quote = d.target
  const net = quote - (d.protocol === 'raydium' ? limits.fee : 0)
  const denom = (net * sale) / pool - quote
  if (denom <= 0 || !Number.isFinite(denom) || !d.supply) return null
  // In a range, the reciprocal square root of price is linear in tokens
  // sold. The average price equals the geometric mean of endpoint prices.
  // Split at half the sale and solve for the middle price to keep the raise.
  if (d.protocol === 'meteora' && d.shape === 'Custom' && d.bend) {
    const ratio = sale / pool
    const hi = (Math.sqrt(ratio ** 2 + 8 * ratio) - ratio) / 2
    const lo = Math.max(0.3, 2 - ratio)
    const factor = 1 + (d.bend / 100) * 0.9 * (d.bend > 0 ? hi - 1 : 1 - lo)
    const z2 = Math.sqrt((100 * quote) / pool)
    const z0 = (z2 / ratio) * factor
    const z1 = (2 * 100 * quote) / sale / (z0 + z2)
    const half = sale / 2
    const point = (s: number, a: number, b: number) => 1 / ((1 - s / half) / a + s / half / b)
    const root = (s: number) => (s <= half ? point(s, z0, z1) : point(s - half, z1, z2))
    const fdv = (s: number) => root(s) ** 2
    const reserve = (s: number) =>
      s <= half ? (s * z0 * root(s)) / 100 : (half * z0 * z1 + (s - half) * z1 * root(s)) / 100
    return { fdv, reserve, start: z0 ** 2, end: z2 ** 2, net, ...allocation(d) }
  }
  const x = (net * sale * sale) / pool / denom
  const y = (quote * quote) / denom
  const fdv = (soldPct: number) => (100 * x * y) / (x - soldPct) ** 2
  const reserve = (soldPct: number) => (y * soldPct) / (x - soldPct)
  return { fdv, reserve, start: fdv(0), end: fdv(sale), net, ...allocation(d) }
}
export type Model = NonNullable<ReturnType<typeof curve>>
export const MAX_TAX_BPS = 500
export function transferTax(amount: bigint, bps: number = 0) {
  if (amount < 0n || !Number.isInteger(bps) || bps < 0 || bps > MAX_TAX_BPS)
    throw Error('Invalid transfer tax.')
  return (amount * BigInt(bps) + 9999n) / 10000n
}
const integer = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
export function issues(d: Launch, limits: Limits = snapshot): string[] {
  const errors: string[] = []
  if (d.taxBps !== undefined && !integer(d.taxBps, 0, MAX_TAX_BPS))
    errors.push('Transfer tax must be between 0% and 5% in whole basis points.')
  if (d.taxBps && d.protocol !== 'meteora') errors.push('Transfer tax is only available on Meteora.')
  if (d.taxBps && d.hook) errors.push('Turn off the transfer hook to use transfer tax.')
  if (d.taxBps && d.protocol === 'meteora' && d.lock)
    errors.push('Meteora requires low float to be off for transfer tax.')
  if (!integer(d.supply, 100, maxSupply)) errors.push('Enter a whole supply between 100 and 1 trillion.')
  if (!integer(d.target, 30, 250)) errors.push('Set the migration threshold between 30 and 250 SOL.')
  if (!integer(d.lock, 0, 70) || !integer(d.sell, 60, 85)) errors.push('Select a valid supply split.')
  if (!integer(d.bend, -50, 50) || (d.bend && (d.protocol !== 'meteora' || d.shape !== 'Custom')))
    errors.push('Select a valid curve adjustment.')
  if (!['raydium', 'meteora'].includes(d.protocol)) errors.push('Choose a launchpad.')
  if (d.hook && (d.protocol !== 'meteora' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(d.hook)))
    errors.push('Use a Solana program address for the Meteora hook.')
  if (d.protocol === 'raydium') {
    const { sale, pool } = allocation(d)
    if (d.supply < limits.supply)
      errors.push('Raydium requires at least ' + format(limits.supply) + ' tokens in this configuration.')
    if (d.target < limits.raise)
      errors.push('Raydium requires a raise of at least ' + format(limits.raise) + ' SOL.')
    if (d.lock > limits.maxLock) errors.push('Raydium allows up to ' + limits.maxLock + '% locked.')
    if (sale < limits.minSale) errors.push('Raydium requires at least ' + limits.minSale + '% for sale.')
    if (pool < limits.minPool)
      errors.push(
        'Reserve at least ' +
          limits.minPool +
          '% for Raydium liquidity. Reduce the sale or lock percentage.',
      )
  }
  if (!(d.shape === 'Custom' || (Object.hasOwn(presets, d.shape) && presets[d.shape] === d.sell)))
    errors.push('Select a valid curve preset.')
  if (!['', 'ora'].includes(d.suffix)) errors.push('Unsupported address ending.')
  const m = curve(d, limits)
  if (m && !errors.length) {
    if (m.end / m.start > 50.0001)
      errors.push(
        'This curve exceeds the 50× price range. Increase early pricing or reduce the sale share.',
      )
    const buy = buyQuote(d, m)
    if (buy.input === null)
      errors.push('Enter a positive SOL amount with up to 9 decimal places, or leave it blank.')
    else if (buy.input > buy.cap)
      errors.push(
        'Creator buy exceeds the concentration or price impact limit. Maximum ' + sol(buy.cap) + ' SOL.',
      )
    else if (d.taxBps && buy.input > 0n && buy.tokens * 1e6 < 3)
      errors.push('Increase the creator buy to cover tax and rounding.')
    else if (buy.input > 0n && buy.tokens * 1e6 < 1) errors.push('This buy is below one token base unit.')
  }
  if (!errors.length && !m) errors.push('The migration fee leaves too little SOL for this curve.')
  return errors
}
export function metadataIssues(d: Launch) {
  const errors: string[] = []
  if (!d.name.trim() || new TextEncoder().encode(d.name.trim()).length > 32)
    errors.push('Use a token name of 1–32 UTF-8 bytes.')
  if (!/^[A-Z0-9]{1,10}$/.test(d.symbol)) errors.push('Use a symbol of 1–10 letters or digits.')
  if (d.website && !validWebsite(d.website)) errors.push('Use an HTTPS website address.')
  if (d.twitter && !/^https:\/\/(?:x|twitter)\.com\/[a-zA-Z0-9_]{1,15}\/?$/.test(d.twitter))
    errors.push('Enter an X profile such as https://x.com/username.')
  if (d.telegram && !/^https:\/\/t\.me\/[a-zA-Z0-9_]{5,32}\/?$/.test(d.telegram))
    errors.push('Enter a public channel such as https://t.me/groupname.')
  return errors
}
function validWebsite(s: string) {
  try {
    const url = new URL(s)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}
export function parseSol(value: string): bigint | null {
  if (value === '') return 0n
  if (typeof value !== 'string' || !/^(?:[0-9]{1,4}(?:[.][0-9]{0,9})?|[.][0-9]{1,9})$/.test(value))
    return null
  const [integer, fraction = ''] = value.split('.')
  return BigInt(integer || '0') * 1_000_000_000n + BigInt(fraction.padEnd(9, '0'))
}
export function sol(lamports: bigint) {
  return String(lamports / 1_000_000_000n) + '.' + String(lamports % 1_000_000_000n).padStart(9, '0')
}
function solve(high: number, allowed: (n: number) => boolean) {
  let low = 0
  for (let i = 0; i < 64; i++) {
    const mid = (low + high) / 2
    if (allowed(mid)) low = mid
    else high = mid
  }
  return low
}
// Treat the entire buy as entering reserves. Fees reduce the real output.
// Limit both ownership and spot-price movement on the modeled first trade.
export function buyQuote(d: Launch, m: Model) {
  const input = parseSol(d.buy)
  const maxPct = solve((100 - d.lock) * 0.05, (p) => m.fdv(p) <= 1.2 * m.start)
  const cap = BigInt(Math.floor(m.reserve(maxPct) * 1e9))
  const pct = solve(m.sale, (p) => m.reserve(p) <= Number(input ?? 0n) / 1e9)
  return { cap, input, pct, tokens: (d.supply * pct) / 100, impact: 100 * (m.fdv(pct) / m.start - 1) }
}
export function plan(d: Launch, limits: Limits = snapshot) {
  const errors = issues(d, limits)
  if (errors.length) throw Error(errors[0])
  const quote = buyQuote(d, curve(d, limits)!)

  return {
    schema: 'customora/1',
    mode: 'simulation',
    launch: d,
    decimals,
    quoteMint: WSOL,
    ...(d.protocol === 'raydium' ? { configId, limits } : {}),
    creatorBuyLamports: String(quote.input),
    maxCreatorBuyLamports: String(quote.cap),
    estimatedBeforeFees: true,
    requiresHookReview: !!d.hook,
    amounts: Object.fromEntries(Object.entries(amounts(d)).map(([k, v]) => [k, String(v)])),
    vesting: d.lock
      ? { cliffDays: 30, durationDays: 360, periods: d.protocol === 'meteora' ? 12 : 'linear' }
      : null,
  }
}
export function format(n: number, precision = 2) {
  return n.toLocaleString('en-US', { maximumFractionDigits: precision })
}
export function small(n: number) {
  return n > 0 && n < 0.0001
    ? n.toExponential(3)
    : n.toLocaleString('en-US', { maximumSignificantDigits: 5 })
}
export const compact = (n: number) =>
  n >= 1e9
    ? format(n / 1e9) + 'B'
    : n >= 1e6
      ? format(n / 1e6) + 'M'
      : n >= 1e3
        ? format(n / 1e3) + 'K'
        : format(n, 4)

// Keep migration costs out of curve pricing. DBC removes its liquidity fee
// proportionally, then scales the SOL side to the tokens DAMM v2 receives.
// Mirror the SDK constant here to avoid loading the SDK on the main thread.
export const DBC_MIGRATION_FEE_BPS = 20
export function pairedSol(d: Launch, model: Model) {
  if (d.protocol === 'raydium') return model.net
  return model.net * (1 - DBC_MIGRATION_FEE_BPS / 10000) * (1 - (d.taxBps ?? 0) / 10000)
}
