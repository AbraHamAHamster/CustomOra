import assert from 'node:assert/strict'
import bs58 from 'bs58'
import { chromium } from 'playwright'

// Use a same-origin fixture for launch records and an intentionally over-inclusive
// response for public quotes. Neither set of example addresses ships in the app.
const address = (id) => bs58.encode(new Uint8Array(32).fill(id))
const now = Date.now() - 3000
const launch = (id, symbol, protocol, age) => ({
  mint: address(id),
  symbol,
  name: symbol + ' Token',
  protocol,
  launchedAt: now - age,
  status: 'finalized',
  supply: 100,
  signature: bs58.encode(new Uint8Array(64).fill(id)),
})
const pearl = launch(1, 'PEARL', 'meteora', 0)
const launches = [
  pearl,
  launch(2, 'SUN', 'raydium', 60000),
  launch(3, 'NOVA', 'raydium', 30000),
  launch(4, 'TIDE', 'meteora', 15000),
]
const outside = address(9).slice(0, -3) + 'ora'
const quotes = [
  { id: outside, name: pearl.name, symbol: pearl.symbol, launchpad: 'met-dbc', usdPrice: 999 },
  {
    id: pearl.mint,
    name: 'Different',
    symbol: 'FAKE',
    launchpad: 'pump.fun',
    usdPrice: 0.0000001234,
    audit: { isSus: true },
    liquidity: 50_000,
    fdv: 120_225,
    stats5m: { priceChange: -10.24, numBuys: 12, numSells: 11 },
  },
  { id: address(2), usdPrice: 2.5 },
  { id: address(4), usdPrice: 0.03 },
]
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
  const symbols = () => rows.locator('.token-identity a bdi').allTextContents()
  let down = false,
    quotesDown = false,
    records = []
  const requests = []
  const unexpected = []
  page.on('request', (r) => {
    if (r.url().startsWith('https://api.jup.ag/tokens/v2/search?')) requests.push(r)
    else if (/api.jup.ag|launch-mint-v1.raydium.io|api.geckoterminal.com/.test(r.url()))
      unexpected.push(r.url())
  })
  await page.route(
    /\/(customora-launches\.json|(?:functions\/v1|api\/public)\/customora\?action=list)$/,
    (r) =>
      r.fulfill(
        down
          ? { status: 503, json: {} }
          : { json: { source: 'customora', version: 1, network: 'mainnet-beta', launches: records } },
      ),
  )
  await page.route('https://api.jup.ag/tokens/v2/search?*', (r) =>
    r.fulfill(quotesDown ? { status: 503, json: {} } : { json: quotes }),
  )
  const explore = new URL('/explore', process.env.STUDIO_URL || 'http://localhost:3000/')
  await page.addInitScript((id) => {
    localStorage.setItem('customora.watch.v1', JSON.stringify([id]))
    if (!localStorage.getItem('customora.launch-watch.v1'))
      localStorage.setItem('customora.launch-watch.v1', JSON.stringify([id]))
  }, outside)
  await page.goto(explore.href)
  await page.getByText('No Customora launches yet').waitFor()
  assert.equal(await rows.count(), 0)
  assert.equal(requests.length, 0)
  await link('Open launchpad').click()
  await page.getByLabel('Token name', { exact: true }).fill('Private draft')
  await btn('Save draft').click()
  await link('Explore tokens').click()
  await page.getByText('No Customora launches yet').waitFor()
  assert.equal(await page.getByText('Private draft').count(), 0)
  assert.deepEqual(unexpected, [])
  assert.equal(requests.length, 0)
  records = launches
  await btn('Refresh tokens').click()
  await rows.first().waitFor()
  await btn('Pause automatic updates').click()
  assert.deepEqual(await symbols(), ['PEARL', 'TIDE', 'NOVA', 'SUN'])
  assert.equal(requests.length, 1)
  assert.deepEqual(new URL(requests[0].url()).searchParams.get('query').split(','), [
    address(1),
    address(4),
    address(3),
    address(2),
  ])
  await btn('Watchlist').click()
  await page.getByText('No watched tokens yet').waitFor()
  await btn('Show all launches').click()
  await page.reload()
  await rows.first().waitFor()
  await btn('Pause automatic updates').click()
  assert.equal(requests.length, 2)
  assert.ok(requests[1].timing().startTime - requests[0].timing().startTime >= 1800)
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
  await page.getByLabel('Sort tokens').selectOption('launchedAt1')
  assert.deepEqual(await symbols(), ['PEARL', 'TIDE', 'NOVA', 'SUN'])
  await btn('Meteora').click()
  assert.deepEqual(await symbols(), ['PEARL', 'TIDE'])
  await btn('Raydium').click()
  assert.deepEqual(await symbols(), ['NOVA', 'SUN'])
  await btn('All tokens').click()
  await page.keyboard.press('/')
  assert.ok(await search.evaluate((el) => el === document.activeElement))
  await search.fill('peArl')
  assert.deepEqual(await symbols(), ['PEARL'])
  await search.fill(address(4))
  assert.deepEqual(await symbols(), ['TIDE'])
  await search.fill(outside)
  await page.getByText('No matches in this feed').waitFor()
  await search.press('Escape')
  await btn('Details for ' + pearl.mint).click()
  assert.match(await dialog.innerText(), /flagged this token/)
  assert.equal(
    await dialog.getByRole('link', { name: 'Solscan', exact: true }).getAttribute('href'),
    'https://solscan.io/token/' + pearl.mint,
  )
  assert.equal(
    await dialog.getByRole('link', { name: 'View on Solscan' }).getAttribute('href'),
    'https://solscan.io/tx/' + pearl.signature,
  )
  await dialog.getByLabel('Copy mint address ' + pearl.mint).click()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), pearl.mint)
  await btn('Close').click()
  await btn('My drafts 1').click()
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
  await page.reload()
  await rows.first().waitFor()
  await btn('Pause automatic updates').click()
  await btn('Watchlist').click()
  assert.deepEqual(await symbols(), ['PEARL'])
  quotesDown = true
  await btn('Refresh tokens').click()
  await page.getByText(/Unavailable on this update.*Jupiter/).waitFor()
  assert.deepEqual(await symbols(), ['PEARL'])
  assert.equal(await rows.first().locator('[data-label="Price"]').innerText(), '—')
  quotesDown = false
  records = launches.slice(1)
  await btn('Refresh tokens').click()
  await page.getByText('No watched tokens yet').waitFor()
  assert.ok(!requests.at(-1).url().includes(pearl.mint))
  await btn('Show all launches').click()
  assert.deepEqual(await symbols(), ['TIDE', 'NOVA', 'SUN'])
  down = true
  await btn('Refresh tokens').click()
  await page.getByText(/Couldn’t load Customora launches/).waitFor()
  assert.equal(await rows.count(), 0)
  down = false
  records = []
  const before = requests.length
  await btn('Retry').click()
  await page.getByText('No Customora launches yet').waitFor()
  assert.equal(requests.length, before)
  assert.ok(requests.every((r) => !r.url().includes(outside)))
  assert.deepEqual(unexpected, [])
  assert.deepEqual(errors, [])
  console.log('Explore browser checks passed.')
} finally {
  await browser.close()
}
