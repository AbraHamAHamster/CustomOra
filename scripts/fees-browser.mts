// Offline end-to-end test. Every launch request ends in a local in-memory ledger.
// The browser can only visit the ephemeral loopback server. No funded keys.
import { generateKeyPairSync, sign } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import bs58 from 'bs58'
import { feeBalance, reviewFees, submitFees, feeStatus } from '../server/fees'
import { feeFixture } from '../tests/feeFixture'

process.env.VITE_CUSTOMORA_API = 'same-origin'
const vite = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
await vite.listen()
const url = vite.resolvedUrls!.local[0]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  for (const width of [1366, 390]) {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const pub = Array.from(publicKey.export({ type: 'spki', format: 'der' }).subarray(-32))
    const page = await browser.newPage({
      viewport: { width, height: 880 },
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(22000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e.stack).slice(0, 300)))
    const { rpc, state, receipt, token } = feeFixture(bs58.encode(Uint8Array.from(pub)))
    let signRequests = 0
    await page.exposeFunction('testSign', (bytes: number[]) => {
      signRequests++
      return Array.from(sign(null, Buffer.from(bytes), privateKey))
    })
    await page.addInitScript(
      ({ address, pub }) => {
        const chains = ['solana:mainnet']
        const account = {
          address,
          publicKey: Uint8Array.from(pub),
          chains,
          features: ['solana:signMessage', 'solana:signTransaction'],
        }
        const wallet = {
          name: 'Local Test',
          chains,
          accounts: [account],
          icon: 'data:image/svg+xml;base64,PHN2Zy8+',
          version: '1.0.0',
          features: {
            'standard:connect': {
              version: '1.0.0',
              async connect() {
                return { accounts: [account] }
              },
            },
            'solana:signMessage': {
              version: '1.0.0',
              async signMessage({ message }: { message: Uint8Array }) {
                return [
                  { signature: Uint8Array.from(await (window as any).testSign(Array.from(message))) },
                ]
              },
            },
            'solana:signTransaction': {
              version: '1.0.0',
              async signTransaction({ transaction }: { transaction: Uint8Array }) {
                const signedTransaction = transaction.slice()
                signedTransaction.set(
                  Uint8Array.from(
                    await (window as any).testSign(Array.from(transaction.slice(1 + transaction[0] * 64))),
                  ),
                  1,
                )
                return [{ signedTransaction }]
              },
            },
          },
        }
        window.addEventListener('wallet-standard:app-ready', (e) =>
          (e as CustomEvent).detail.register(wallet),
        )
      },
      { pub, address: bs58.encode(Uint8Array.from(pub)) },
    )

    let confirm = false
    let haveTokens = false
    await page.route('**/*', async (r) => {
      const req = r.request()
      if (!req.url().startsWith(url)) return r.abort()
      if (!req.url().startsWith(url + 'api/public/customora'))
        return req.method() === 'GET' ? r.continue() : r.abort()
      if (req.method() === 'GET') return r.fulfill({ json: { enabled: true, storage: 'cloud' } })
      const data = req.postDataJSON()
      try {
        assert.equal(data.creator, token.creator)
        if (data.action === 'feeTokens')
          return r.fulfill({ json: { tokens: haveTokens ? [receipt] : [] } })
        assert.equal(data.mint, token.mint)
        switch (data.action) {
          case 'feeBalance':
            return r.fulfill({ json: await feeBalance(token, rpc) })
          case 'feeReview':
            return r.fulfill({ json: await reviewFees(token, data.batch, rpc) })
          case 'feeSubmit':
            await submitFees(token, data.plan, data.wire, rpc)
            return r.abort()
          case 'feeStatus':
            if (confirm) {
              state.confirmed = true
              state.withheld = 0n
              state.mintFees = 0n
            }
            return r.fulfill({ json: await feeStatus(token, data.pending, rpc) })
          default:
            throw Error('Unexpected operation')
        }
      } catch (e) {
        errors.push(String(e))
        await r.fulfill({ status: 400, json: { error: 'Invalid mock request' } })
      }
    })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const shot = async (name: string) => {
      if (process.env.SHOTS)
        await page.screenshot({
          path: process.env.SHOTS + '/fees-' + name + '-' + width + '.png',
          fullPage: true,
        })
    }
    const connect = async () => {
      await button('Connect creator wallet').click()
      await button('Local Test').click()
    }
    const layout = async () => {
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Page overflow at ' + (await page.viewportSize()?.width),
      )
    }
    try {
      await page.goto(url + 'fees')
      await button('Connect creator wallet').waitFor()
      await page.locator('.fee-art img').evaluate((im: HTMLImageElement) => im.decode())
      await page.evaluate(() => document.fonts.ready)
      await shot('wallet')
      if (width > 500)
        for (const w of [
          1440, 1171, 1071, 1040, 1001, 1000, 980, 951, 901, 856, 800, 771, 750, 716, 715, 510, 390, 360,
          320, 1366,
        ]) {
          await page.setViewportSize({ width: w, height: 880 })
          await layout()
          const overflow = await page.evaluate(() =>
            Array.from(document.querySelectorAll('nav>*,.top>.brand,.top>.wallet')).some(
              (el) => el.scrollWidth > el.clientWidth + 2,
            ),
          )
          assert.equal(overflow, false, 'Header overflow at ' + w)
        }
      await connect()
      await page.getByText('No eligible launches').waitFor()
      await page.getByRole('link', { name: 'Launchpad', exact: true }).first().click()
      haveTokens = true
      await page.getByRole('link', { name: 'Claim fees' }).click()
      await button('Review claim').waitFor()
      await layout()
      await shot('balance')
      await button('Review claim').click()
      await button('Approve in wallet').waitFor()
      assert.equal(signRequests, 0)
      await shot('review')
      await layout()
      await button('Approve in wallet').click()
      await page.getByText('Confirming on Solana').waitFor()
      assert.equal(state.sent, 1)
      await page.reload()
      confirm = true
      await connect()
      await page.getByText(/32 ORB claimed/).waitFor()
      await page.getByText(/No transfer fees are waiting/).waitFor()
      assert.equal(signRequests, 1)
      assert.equal(state.sent, 1)
      await shot('success')
      assert.deepEqual(errors, [])
      console.log('OK', width, 'empty, review, signed withdrawal, lost response, reload and confirmation')
    } catch (e) {
      console.error(errors, (await page.locator('body').innerText()).slice(-680))
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await vite.close()
}
