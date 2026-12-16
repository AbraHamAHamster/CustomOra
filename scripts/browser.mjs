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
              'nav > *, .hero-actions a, .route-card, .demo-preview, .lesson-options button',
            ),
          ].every((el) => {
            const rect = el.getBoundingClientRect()
            return rect.x >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1
          }),
      ),
      'home overflow at ' + width,
    )
  }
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
