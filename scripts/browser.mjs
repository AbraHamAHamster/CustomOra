import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 825 } })
  page.setDefaultTimeout(8000)
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const link = (name) => page.getByRole('link', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const dialog = page.getByRole('dialog')
  const close = () => button('Close').click()
  await page.goto(process.env.STUDIO_URL || 'http://localhost:3000/', { waitUntil: 'networkidle' })
  const heading = page.getByRole('heading', { name: 'Launch studio', exact: true })
  const widths = [1366, 1024, 901, 768, 716, 651, 390, 356, 320]
  await page.locator('.hero h1').waitFor()
  assert.ok(await page.locator('.token-plane img').evaluate((el) => el.naturalWidth > 0))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(
    await page.locator('.token-plane img').evaluate((el) => getComputedStyle(el).animationName),
    'none',
  )
  for (const width of widths) {
    await page.setViewportSize({ width, height: 840 })
    // The chart adapts its SVG with ResizeObserver after layout.
    await page.waitForFunction(() => {
      const chart = document.querySelector('.plot > svg')
      return (
        chart &&
        Math.abs(chart.getBoundingClientRect().width - chart.parentElement.getBoundingClientRect().width) <
          1
      )
    })
    assert.ok(
      await page.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll(
              'nav > *, .hero-actions a, .hero-actions button, .route-card, .preset-controls, .preset-controls button, .preset-tabs button, .presets, .presets tr, .presets td, .preset-name, .demo-preview, .lesson-options button',
            ),
          ].every((el) => {
            const rect = el.getBoundingClientRect()
            return rect.x >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1
          }),
      ),
      'home overflow at ' + width,
    )
  }
  // The smallest viewport uses stacked rows and a native sorting menu.
  const visiblePresets = () => page.locator('.presets tbody tr')
  const firstPreset = () => visiblePresets().first().locator('.customize').getAttribute('aria-label')
  assert.equal(await visiblePresets().count(), 8)
  const panels = page.locator('.preset-board')
  const left = panels.first(),
    right = panels.last()
  assert.deepEqual(await panels.locator('h2').allTextContents(), ['Meteora DBC', 'Raydium LaunchLab'])
  assert.equal(await left.locator('tbody tr').count(), 4)
  assert.equal(await right.locator('tbody tr').count(), 4)
  assert.ok((await left.boundingBox()).y < (await right.boundingBox()).y)
  await field('Sort presets').selectOption({ label: 'Vested · High to low' })
  assert.equal(await firstPreset(), 'Customize Low float')
  await field('Sort presets').selectOption({ label: 'Default order' })
  await button('Favorites').click()
  await page.getByText('No favorites yet').waitFor()
  await button('Show all presets').click()
  await button('Favorite 100 tokens').click()
  await page.reload({ waitUntil: 'networkidle' })
  await button('Favorites').click()
  assert.equal(await visiblePresets().count(), 1)
  assert.equal(await firstPreset(), 'Customize 100 tokens')
  await button('Favorite 100 tokens').click()
  await button('Raydium').click()
  assert.equal(await visiblePresets().count(), 4)
  await page.keyboard.press('/')
  const search = field('Search presets')
  assert.ok(await search.evaluate((el) => document.activeElement === el))
  await search.fill('gentle 60')
  assert.equal(await visiblePresets().count(), 1)
  assert.equal(await firstPreset(), 'Customize Gentle rise')
  await search.fill('two-stage')
  await page.getByText('No matching presets').waitFor()
  await button('Meteora').click()
  assert.equal(await firstPreset(), 'Customize Two-stage curve')
  await button('Clear search').click()
  assert.equal(await visiblePresets().count(), 4)
  await page.setViewportSize({ width: 1366, height: 825 })
  await button('All presets').click()
  assert.equal((await left.boundingBox()).y, (await right.boundingBox()).y)
  assert.ok((await left.boundingBox()).x < (await right.boundingBox()).x)
  const rayFirst = () => right.locator('.customize').first().getAttribute('aria-label')
  await field('Sort presets').selectOption({ label: 'Supply · Low to high' })
  assert.equal(await firstPreset(), 'Customize 100 tokens')
  await field('Sort presets').selectOption({ label: 'Migration · Low to high' })
  assert.equal(await firstPreset(), 'Customize Standard')
  assert.equal(await rayFirst(), 'Customize Gentle rise')
  await field('Sort presets').selectOption({ label: 'Migration · High to low' })
  assert.equal(await firstPreset(), 'Customize Two-stage curve')
  assert.equal(await rayFirst(), 'Customize Steep rise')
  await field('Sort presets').selectOption({ label: 'Default order' })
  assert.equal(await firstPreset(), 'Customize Standard')
  assert.equal(await rayFirst(), 'Customize LaunchLab standard')
  await button('Customize Gradual unlock').click()
  assert.equal(await button('Raydium LaunchLab').getAttribute('aria-pressed'), 'true')
  assert.equal(await field('Vested percentage').inputValue(), '40')
  await button('Reset').click()
  await button('Reset settings').click()
  await link('Home').click()
  await button('Customize Two-stage curve').click()
  assert.equal(await field('Early pricing').inputValue(), '-30')
  assert.equal(await field('Migration threshold').inputValue(), '120')
  await field('Token name').fill('Solstice')
  await field('Creator buy').fill('0.5')
  await link('Home').click()
  page.once('dialog', (dialog) => dialog.dismiss())
  await button('Customize Low float').click()
  await page.locator('.preset-boards').waitFor()
  page.once('dialog', (dialog) => dialog.accept())
  await button('Customize Low float').click()
  assert.equal(await field('Vested percentage').inputValue(), '40')
  assert.equal(await field('Creator buy').inputValue(), '0.5')
  assert.equal(await field('Token name').inputValue(), 'Solstice')
  await button('Reset').click()
  await button('Reset settings').click()
  await link('Home').click()
  await button('Customize Gentle rise').click()
  assert.equal(await button('Raydium LaunchLab').getAttribute('aria-pressed'), 'true')
  assert.equal(await button('Gentle').getAttribute('aria-pressed'), 'true')
  assert.equal(await field('Migration threshold').inputValue(), '60')
  await button('Reset').click()
  await button('Reset settings').click()
  await link('Home').click()
  await page.setViewportSize({ width: 320, height: 840 })
  assert.equal(await page.locator('video').count(), 0)
  await button('Watch demo').click()
  const movie = dialog.locator('video')
  await movie.waitFor()
  // Some test browsers ship without an H.264 decoder.
  if (await movie.evaluate((video) => video.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'))) {
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
    assert.equal(await movie.evaluate((video) => video.videoWidth), 1280)
    assert.ok(await movie.evaluate((video) => Math.abs(video.duration - 105.6) < 0.2))
    await movie.evaluate((video) => {
      video.textTracks[0].mode = 'hidden'
    })
    await page.waitForFunction(() =>
      Array.from(document.querySelector('video').textTracks).some((t) => t.cues?.length >= 30),
    )
    await dialog.getByRole('button', { name: 'Migration', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('video').currentTime > 50)
    assert.ok(await movie.evaluate((video) => video.currentTime < 59))
  }
  assert.ok(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    'demo is wider than dialog',
  )
  for (const protocol of ['Meteora', 'Raydium']) {
    const download = page.waitForEvent('download')
    await link(protocol + ' JSON').click()
    const plan = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    assert.equal(plan.mode, 'simulation')
    assert.equal(plan.launch.protocol, protocol.toLowerCase())
    assert.equal(plan.launch.supply, protocol === 'Meteora' ? 100 : 1e9)
  }
  await button('Try the controls').click()
  assert.equal(await page.locator('video').count(), 0)
  await page.locator('#how-title').waitFor()
  await page.getByRole('button', { name: /^Compare/ }).click()
  await dialog.getByRole('link', { name: 'Use Raydium' }).click()
  await heading.waitFor()
  assert.equal(new URL(page.url()).searchParams.get('platform'), 'raydium')
  await link('Launchpad').click()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await heading.waitFor()
  assert.equal(await button('Raydium LaunchLab').getAttribute('aria-pressed'), 'true')
  await field('Token name').fill('Orbit')
  await link('Home').click()
  await link('Open launchpad').click()
  assert.equal(await field('Token name').inputValue(), 'Orbit')
  assert.equal(await button('Raydium LaunchLab').getAttribute('aria-pressed'), 'true')
  await page.goBack()
  await link('Open Raydium LaunchLab').waitFor()
  await page.goForward()
  await heading.waitFor()
  await link('Customora home').click()
  await link('Open Meteora DBC').click()
  assert.equal(await button('Meteora DBC').getAttribute('aria-pressed'), 'true')
  await link('Home').click()
  await link('How it works').click()
  assert.equal(await field('Chart metric').inputValue(), 'price')
  await button('1B').click()
  await button('100').click()
  await button('Gentle').click()
  await field('Example migration target').press('ArrowRight')
  await button('Use these settings in Launchpad').click()
  await heading.waitFor()
  assert.equal(await field('Token name').inputValue(), 'Orbit')
  assert.equal(await field('Total supply').inputValue(), '100')
  assert.equal(await field('Migration threshold').inputValue(), '81')
  assert.equal(await button('Gentle').getAttribute('aria-pressed'), 'true')
  await button('Reset').click()
  await button('Reset settings').click()
  await page.setViewportSize({ width: 1366, height: 825 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await button('100').click()
  await field('Token name').fill('Orbit')
  await field('Symbol').fill('orb')
  await field('Creator buy').fill('1')
  await button('Review launch').click()
  await page.getByText('Meteora SDK configuration checked').waitFor()
  const download = page.waitForEvent('download')
  await button('Export plan').click()
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.equal(exported.creatorBuyLamports, '1000000000')
  assert.equal(exported.launch.supply, 100)
  assert.equal(exported.launch.symbol, 'ORB')
  if (process.env.CHECK_VANITY) {
    await button('Generate sample').click()
    await dialog.locator('code').waitFor({ timeout: 150000 })
    assert.ok((await dialog.locator('code').innerText()).endsWith('ora'))
    console.log('Vanity sample matched.')
  }
  await close()
  await button('Custom').click()
  await field('Early pricing').press('ArrowRight')
  await field('Low float mode').click()
  await button('Max').click()
  await button('Review launch').click()
  await page.getByText('Meteora SDK configuration checked').waitFor()
  await close()
  await button('Use standard').click()
  await field('Creator buy').fill('0.5')
  await button('Save draft').click()
  await link('Home').click()
  await page.reload({ waitUntil: 'networkidle' })
  await button('My drafts 1').click()
  await page.getByText('Orbit · $ORB').click()
  assert.equal(await field('Total supply').inputValue(), '100')
  await button('Raydium LaunchLab').click()
  await page.getByText(/Raydium requires at least/).waitFor()
  await button('1B').click()
  await button('Review launch').click()
  await page.getByText('Raydium SDK reserves calculated').waitFor()
  await close()
  await field('Creator buy').fill('20')
  await page.getByText(/Creator buy exceeds/).waitFor()
  await button('Review launch').click()
  assert.equal(await button('Export plan').isEnabled(), false)
  await close()
  for (const width of widths) {
    await page.setViewportSize({ width, height: 840 })
    // The chart adapts its SVG with ResizeObserver after layout.
    await page.waitForFunction(() => {
      const chart = document.querySelector('.plot > svg')
      return (
        chart &&
        Math.abs(chart.getBoundingClientRect().width - chart.parentElement.getBoundingClientRect().width) <
          1
      )
    })
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'overflow at ' + width)
  }
  await button('Reset').click()
  await button('Reset settings').click()
  await button('Expand chart').click()
  await dialog.getByLabel('Chart metric').selectOption('price')
  await close()
  await button('Connect wallet').click()
  await button('Continue without a wallet').click()
  await page.goto(new URL('/launchpad', page.url()).href)
  await heading.waitFor()
  assert.equal(await button('Meteora DBC').getAttribute('aria-pressed'), 'true')
  await link('Home').click()
  await link('Open Raydium LaunchLab').click()
  assert.equal(await button('Raydium LaunchLab').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(failures, [])
  console.log('Browser checks passed.')
} finally {
  await browser.close()
}
