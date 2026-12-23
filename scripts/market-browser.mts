// No RPC, wallet or market provider traffic. Exercise the same-origin client
// against fixed, synthetic launch records and intercept every network request.
import assert from 'node:assert/strict'
import bs58 from 'bs58'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { WSOL } from '../src/model'

process.env.VITE_CUSTOMORA_API = 'same-origin'
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
await server.listen()
const base = server.resolvedUrls!.local[0]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const id = (n: number, len = 32) => bs58.encode(new Uint8Array(len).fill(n))
const mint = id(14),
  pool = id(15),
  creator = id(16)
const receipt = {
  name: 'Test mint',
  symbol: 'TEST',
  protocol: 'meteora',
  mint,
  signature: id(1, 64),
  status: 'finalized',
  supply: 100,
  launchedAt: Date.now() - 7200000,
}
const profile = {
  description: 'Local test',
  creator,
  website: 'https://example.org',
  twitter: 'https://x.com/example',
  telegram: 'https://t.me/example',
  target: 80,
  lock: 40,
  shape: 'Balanced',
  sell: 80,
  bend: 0,
}
const chain = {
  launchPool: pool,
  marketPool: pool,
  target: 80,
  raised: 42,
  priceSol: 1,
  status: 'active',
  observed: Date.now(),
}
let q = 0,
  markets = 0,
  down = false,
  flagged = false
const issues: string[] = []
try {
  const p = await browser.newPage({
    permissions: ['clipboard-write', 'clipboard-read'],
    serviceWorkers: 'block',
    viewport: { width: 1320, height: 960 },
  })
  p.on('pageerror', (e) => issues.push(e.message))
  p.setDefaultTimeout(11500)
  await p.route('**/*', (r) => {
    const req = r.request(),
      url = new URL(req.url())
    const reply = (json: unknown) => r.fulfill({ json })
    if (req.method() !== 'GET') {
      issues.push('Unexpected write')
      return r.abort()
    }
    if (req.url().startsWith(base)) {
      if (url.pathname !== '/api/public/customora') return r.continue()
      const action = url.searchParams.get('action')
      if (action === 'status') return reply({ enabled: true, storage: 'cloud' })
      if (action === 'list')
        return reply({ version: 1, source: 'customora', network: 'mainnet-beta', launches: [receipt] })
      if (action === 'market')
        return reply(
          url.searchParams.get('mint') === mint
            ? { receipt, profile, chain: { ...chain, observed: Date.now() }, activity: [] }
            : { receipt: null },
        )
    }
    if (url.hostname === 'api.jup.ag' && url.pathname === '/tokens/v2/search') {
      markets++
      return reply([
        {
          id: mint,
          usdPrice: 2.2,
          mcap: 132,
          liquidity: 155,
          fdv: 220,
          holderCount: 18,
          stats24h: { buyVolume: 20, sellVolume: 70 },
          audit: { isSus: flagged },
        },
      ])
    }
    if (url.hostname === 'api.jup.ag' && url.pathname === '/swap/v2/order') {
      q++
      if (url.searchParams.has('taker')) issues.push('Unexpected wallet parameter')
      const params = Object.fromEntries(url.searchParams.entries())
      return reply({
        inputMint: params.inputMint,
        outputMint: params.outputMint,
        inAmount: params.amount,
        outAmount: '1497000',
        priceImpact: -0.14,
        swapMode: 'ExactIn',
        transaction: null,
      })
    }
    if (url.hostname === 'api.geckoterminal.com' && url.pathname.includes(pool)) {
      if (down) return r.fulfill({ status: 503, json: {} })
      if (url.pathname.endsWith('/trades'))
        return reply({
          data: [
            {
              attributes: {
                tx_hash: id(4, 64),
                tx_from_address: creator,
                block_timestamp: new Date().toISOString(),
                from_token_address: mint,
                to_token_address: WSOL,
                from_token_amount: '4.333',
                to_token_amount: '0.45',
                volume_in_usd: 34,
              },
            },
          ],
        })
      return reply({
        meta: { base: { address: mint }, quote: { address: WSOL } },
        data: {
          attributes: {
            ohlcv_list: Array.from({ length: 70 }, (_, i) => [
              Math.floor(Date.now() / 1000) - i * 60,
              2.1,
              2.3,
              1.9,
              2.2,
              100,
            ]),
          },
        },
      })
    }
    issues.push(url.hostname + url.pathname)
    return r.abort()
  })
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  const jump = async (path: string) => p.goto(base + path, { waitUntil: 'domcontentloaded' })
  await jump('token/demo')
  await btn('0.5').click()
  await btn('Sell').click()
  await p.getByLabel('Amount in EMBR').fill('5')
  assert.equal(q, 0)
  assert.equal(markets, 0)
  assert.ok(await btn('Demo · Trading disabled').isDisabled())
  await jump('token/' + id(19))
  await p.getByText('Token not listed').waitFor()
  assert.equal(markets, 0)
  await jump('explore')
  await p.locator('.token-identity a').click()
  await p.locator('.mk-ohlc').waitFor()
  assert.equal(p.url(), base + 'token/' + mint)
  await btn('Copy token page link').click()
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), p.url())
  await p.getByText('52.5%').waitFor()
  await p.getByText('38 SOL to migration').waitFor()
  await p.getByText('4.33', { exact: true }).waitFor()
  await btn('1h').click()
  await p.getByRole('slider').press('Home')
  assert.equal(await p.getByRole('slider').getAttribute('aria-valuenow'), '1')
  await btn('Curve').click()
  await p.locator('.mk-reserve').waitFor()
  await btn('Transactions').click()
  assert.ok((await p.locator('.mk-activity a').getAttribute('href'))?.endsWith(receipt.signature))
  await btn('Token info').click()
  for (const width of [1300, 1000, 871, 765, 390, 320]) {
    await p.setViewportSize({ width, height: 865 })
    await p.waitForTimeout(50)
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth), 'overflow ' + width)
  }
  await btn('0.5').click()
  const link = p.locator('a.mk-cta')
  await link.waitFor()
  assert.ok((await link.getAttribute('href'))?.startsWith('https://jup.ag/swap/' + WSOL + '-' + mint))
  await btn('Sell').click()
  await p.getByLabel('Amount in TEST').fill('101')
  await p.getByText(/within the token supply/).waitFor()
  assert.equal(await link.count(), 0)
  await p.getByLabel('Amount in TEST').fill('1.5')
  await link.waitFor()
  assert.ok((await link.getAttribute('href'))?.startsWith('https://jup.ag/swap/' + mint + '-' + WSOL))
  assert.equal(q, 2)
  await btn('Refresh quote').waitFor({ timeout: 26000 })
  assert.equal(await link.count(), 0)
  flagged = true
  down = true
  await p.reload()
  await p.getByText(/Pool samples collected/).waitFor()
  await btn('0.1').click()
  assert.ok(await btn('Trading unavailable').isDisabled())
  assert.equal(await link.count(), 0)
  assert.equal(q, 2)
  assert.deepEqual(issues, [])
  console.log('Token page checks passed. No wallet, RPC or outside requests.')
} finally {
  await browser.close()
  await server.close()
}
