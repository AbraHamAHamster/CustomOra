import assert from 'node:assert/strict'
import bs58 from 'bs58'
import { chromium } from 'playwright'

// Intercept market data only. These fixtures never ship in the app.
const address = (id) => bs58.encode(new Uint8Array(32).fill(id))
const launched = Date.now() - 3000
const recent = (id, symbol, price, age) => ({
  id: address(id),
  symbol,
  name: symbol + ' Token',
  usdPrice: price,
  firstPool: { createdAt: new Date(launched - age).toISOString() },
  liquidity: 50_000,
  fdv: 120_225,
  stats5m: { priceChange: -10.24, numBuys: 12, numSells: 11 },
})
const pearl = { ...recent(1, 'PEARL', 0.0000001234, 0), audit: { isSus: true } }
const sunrise = recent(2, 'SUN', 2.5, 60000)
const ray = {
  success: true,
  data: {
    rows: [{ mint: address(3), symbol: 'NOVA', name: 'Nova', supply: 100, createAt: launched - 30000 }],
  },
}
const dbc = {
  data: [
    {
      relationships: {
        dex: { data: { id: 'meteora-dbc' } },
        base_token: { data: { id: 'solana_' + address(4) } },
      },
      attributes: {
        pool_created_at: new Date(launched - 15000).toISOString(),
        base_token_price_usd: '0.03',
        reserve_in_usd: '1500',
      },
    },
  ],
  included: [{ attributes: { address: address(4), symbol: 'TIDE', name: 'Tide' } }],
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 850 },
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const link = (name) => page.getByRole('link', { name, exact: true })
  const search = page.getByLabel('Search tokens', { exact: true })
  const rows = page.locator('.token-table tbody tr')
  const dialog = page.getByRole('dialog')
  const symbols = () => rows.locator('button bdi').allTextContents()
  let down = false,
    missing = false,
    initial = true,
    unavailable = false,
    quoteIds = []
  const jupiterRequests = []
  page.on('request', (request) => {
    if (request.url().startsWith('https://api.jup.ag/')) jupiterRequests.push(request)
  })
  const respond = (route, json, fail = false) =>
    route.fulfill(down || fail ? { status: 503, json: {} } : { json })
  await page.route('https://api.jup.ag/tokens/v2/recent*', (route) =>
    respond(route, initial ? [pearl, sunrise] : [sunrise]),
  )
  await page.route('https://launch-mint-v1.raydium.io/get/list*', (route) => respond(route, ray, missing))
  await page.route('https://api.geckoterminal.com/**', (route) => respond(route, dbc))
  await page.route('https://api.jup.ag/tokens/v2/search?*', (route) => {
    quoteIds = new URL(route.request().url()).searchParams.get('query').split(',')
    return respond(route, !unavailable && quoteIds.includes(pearl.id) ? [pearl] : [])
  })
  const explore = new URL('/explore', process.env.STUDIO_URL || 'http://localhost:3000/')
  await page.goto(explore.href)
  await rows.first().waitFor()
  await btn('Pause automatic updates').click()
  assert.deepEqual(await symbols(), ['PEARL', 'TIDE', 'NOVA', 'SUN'])
  assert.deepEqual(quoteIds, [address(3), address(4)])
  assert.equal(jupiterRequests.length, 2)
  await page.reload()
  await rows.first().waitFor()
  await btn('Pause automatic updates').click()
  assert.equal(jupiterRequests.length, 4)
  const starts = jupiterRequests.map((r) => r.timing().startTime)
  // Allow for timing differences between the JS clock and the browser network process.
  for (let i = 1; i < starts.length; i++)
    assert.ok(
      starts[i] - starts[i - 1] >= 1800,
      'Jupiter requests should be spaced across reloads: ' + starts,
    )
  await btn('Watch PEARL').click()
  await btn('Price').click()
  assert.deepEqual(await symbols(), ['SUN', 'TIDE', 'PEARL', 'NOVA'])
  await btn('Price').click()
  assert.deepEqual(await symbols(), ['PEARL', 'TIDE', 'SUN', 'NOVA'])
  for (const width of [1440, 1280, 1160, 1080, 1024, 901, 891, 855, 760, 716, 715, 430, 390, 356, 320]) {
    await page.setViewportSize({ width, height: 850 })
    assert.ok(
      await page.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll(
              'nav,nav>*,.token-table,.token-table th,.token-table td,.preset-tabs,.feed-controls,.preset-bar,.token-head',
            ),
          ].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
      'Explore overflow at ' + width,
    )
  }
  await page.getByLabel('Sort tokens').selectOption('firstPool1')
  assert.deepEqual(await symbols(), ['PEARL', 'TIDE', 'NOVA', 'SUN'])
  await btn('Meteora').click()
  assert.deepEqual(await symbols(), ['TIDE'])
  await btn('Raydium').click()
  assert.deepEqual(await symbols(), ['NOVA'])
  await btn('All tokens').click()
  await page.keyboard.press('/')
  assert.ok(await search.evaluate((el) => el === document.activeElement))
  await search.fill('peArl')
  assert.deepEqual(await symbols(), ['PEARL'])
  await search.fill(address(4))
  assert.deepEqual(await symbols(), ['TIDE'])
  await search.fill('never listed')
  await page.getByText('No matches in this feed').waitFor()
  await search.press('Escape')
  await btn('Details for ' + pearl.id).click()
  assert.match(await dialog.innerText(), /flagged this token/)
  assert.equal(
    await dialog.getByRole('link', { name: 'Solscan' }).getAttribute('href'),
    'https://solscan.io/token/' + pearl.id,
  )
  await dialog.getByLabel('Copy mint address ' + pearl.id).click()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), pearl.id)
  await btn('Close').click()
  await btn('My drafts').click()
  assert.equal(await page.locator('main.explore').count(), 1)
  await dialog.getByText('Open launchpad').click()
  await page.getByLabel('Token name', { exact: true }).fill('In progress')
  await btn('Preview launch curve').click()
  await dialog.locator('.plot').waitFor()
  await btn('Close').click()
  await link('Explore tokens').click()
  await rows.first().waitFor()
  await page.goBack()
  assert.equal(await page.getByLabel('Token name', { exact: true }).inputValue(), 'In progress')
  await page.goForward()
  await rows.first().waitFor()
  initial = false
  await page.reload()
  await rows.first().waitFor()
  assert.ok(quoteIds.includes(pearl.id))
  assert.deepEqual(await symbols(), ['TIDE', 'NOVA', 'SUN'])
  await btn('Watchlist').click()
  assert.deepEqual(await symbols(), ['PEARL'])
  await btn('Pause automatic updates').click()
  unavailable = true
  await btn('Refresh tokens').click()
  await page.getByText('No current data').waitFor()
  await btn('Unwatch ' + pearl.id).click()
  await page.getByText('No watched tokens yet').waitFor()
  await btn('Show all tokens').click()
  missing = true
  await btn('Refresh tokens').click()
  await page.getByText(/Unavailable on this update.*LaunchLab/).waitFor()
  assert.deepEqual(await symbols(), ['TIDE', 'SUN'])
  down = true
  await btn('Refresh tokens').click()
  await page.getByText(/Refresh failed/).waitFor()
  assert.deepEqual(await symbols(), ['TIDE', 'SUN'])
  await page.reload()
  await page.getByText(/Couldn’t load/).waitFor()
  assert.equal(await rows.count(), 0)
  down = false
  missing = false
  await btn('Retry').click()
  await rows.first().waitFor()
  assert.deepEqual(await symbols(), ['TIDE', 'NOVA', 'SUN'])
  assert.equal(await page.locator('.feed-mode').innerText(), 'Live')
  assert.deepEqual(errors, [])
  console.log('Explore browser checks passed.')
} finally {
  await browser.close()
}
