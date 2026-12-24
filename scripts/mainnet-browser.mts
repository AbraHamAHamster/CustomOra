// Offline end-to-end test. Every launch request ends in a local in-memory ledger.
// The browser can only visit the ephemeral loopback server. No funded keys.
import { generateKeyPairSync, sign } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import bs58 from 'bs58'
import { lookupMarket } from '../server/market'
import { launchFixture } from '../tests/launchFixture'

process.env.VITE_CUSTOMORA_API = 'same-origin'
const vite = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
await vite.listen()
const url = vite.resolvedUrls!.local[0]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  for (const mode of ['meteora', 'raydium', 'tax']) {
    const taxed = mode === 'tax'
    const route = taxed ? 'meteora' : mode
    const split = route === 'meteora'
    const { engine, sent, receipts, jobs, rpc } = launchFixture()
    const { publicKey, privateKey } = generateKeyPairSync('ed25519')
    const pub = Array.from(publicKey.export({ type: 'spki', format: 'der' }).subarray(-32))
    const page = await browser.newPage({
      viewport: split ? { width: 390, height: 844 } : { width: 1366, height: 850 },
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(16000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e.stack).slice(0, 300)))
    await page.exposeFunction('testSign', (bytes: number[]) =>
      Array.from(sign(null, Buffer.from(bytes), privateKey)),
    )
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
    let refusedId = ''
    await page.route('**/*', async (r) => {
      const req = r.request()
      if (!req.url().startsWith(url)) return r.abort()
      if (!req.url().startsWith(url + 'api/public/customora')) return r.continue()
      const body = req.postDataJSON() ?? {}
      const action = body.action || new URL(req.url()).searchParams.get('action')
      // A transient refusal before a reservation must not strand recovery keys.
      if (action === 'begin' && !refusedId) {
        refusedId = body.intent.id
        return r.fulfill({ status: 503, json: { unstarted: true, error: 'RPC temporarily unavailable.' } })
      }
      if (action === 'check' && body.id === refusedId)
        return r.fulfill({ status: 400, json: { error: 'No pending launch found.' } })
      const response = async () => {
        switch (action) {
          case 'status':
            return { enabled: true, storage: 'cloud' }
          case 'market': {
            const mint = new URL(req.url()).searchParams.get('mint')!
            const row = [...jobs.values()].find((j) => j.body.receipt?.mint === mint)
            return (
              (await lookupMarket('https://offline.invalid', 'test', mint, rpc, async () =>
                Response.json(row ? [row.body] : []),
              )) ?? { receipt: null }
            )
          }
          case 'list':
            return { version: 1, source: 'customora', network: 'mainnet-beta', launches: receipts }
          case 'begin':
            return engine.begin(body.intent, body.signature)
          case 'quote':
            return engine.quote(body.id)
          case 'submit':
            return engine.submit(body.id, body.wire)
          case 'check':
            return engine.status(body.id)
          default:
            throw Error('Unexpected request')
        }
      }
      try {
        await r.fulfill({ json: await response() })
      } catch (e) {
        errors.push(String(e))
        await r.fulfill({ status: 400, json: { error: String(e) } })
      }
    })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const field = (name: string) => page.getByLabel(name, { exact: true })
    const dialog = page.getByRole('dialog')
    try {
      await page.goto(url + 'launchpad?platform=' + route)
      const tax = page.getByRole('slider', { name: 'Transfer tax' })
      assert.equal(await tax.inputValue(), '0')
      assert.equal(await tax.isEnabled(), split)
      const preset = page.getByRole('combobox', { name: 'Transfer tax preset' })
      assert.equal(await preset.count(), split ? 1 : 0)
      if (taxed) {
        assert.equal(await preset.inputValue(), '0')
        await preset.selectOption({ label: '3%' })
        assert.equal(await tax.inputValue(), '3')
        await tax.press('ArrowLeft')
        assert.equal(await preset.inputValue(), '299')
        assert.equal(await preset.locator('option:checked').innerText(), '2.99%')
        await tax.press('End')
        assert.equal(await preset.inputValue(), '500')
        assert.equal(await tax.inputValue(), '5')
        assert.ok(await page.getByRole('switch', { name: 'Low float mode' }).isDisabled())
        await button('Use standard').click()
        assert.equal(await tax.inputValue(), '0')
        assert.equal(await preset.inputValue(), '0')
        const low = page.getByRole('switch', { name: 'Low float mode' })
        await low.click()
        assert.ok(await tax.isDisabled())
        assert.ok(await preset.isDisabled())
        await low.click()
        await preset.selectOption({ label: '3%' })
        await page.getByText('97 received', { exact: true }).waitFor()
        if (process.env.SHOTS)
          await page.locator('.transfer-tax').screenshot({ path: process.env.SHOTS + '/tax.png' })
      }
      await field('Token name').fill('Orbit')
      await field('Symbol').fill('ORB')
      await button('Description & links').click()
      await field('X profile').fill('https://x.com/example')
      await field('Telegram').fill('https://t.me/example')
      await field('Creator buy').fill('0.1')
      await page.locator('input[type=file]').setInputFiles('public/customora-token.webp')
      await button('Advanced settings').click()
      await field('Vanity address ending').click()
      await button('Review launch').click()
      if (taxed) await dialog.getByText(/3% · fixed/).waitFor()
      await button('Connect to launch').click()
      await button('Local Test').click()
      await button('Approve public upload').click()
      await dialog.getByText('RPC temporarily unavailable.').waitFor()
      assert.equal(sent.size, 0)
      await button('Approve public upload').click()
      if (split) {
        await button('Approve setup').waitFor()
        assert.equal(await dialog.getByText(/Simulate transaction/i).count(), 0)
        assert.equal(sent.size, 0)
        if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/setup.png' })
        await button('Approve setup').click()
        await dialog.getByText('Waiting for Solana finalization.', { exact: false }).waitFor()
        await dialog.getByText('Confirmed setup').waitFor()
        await button('Launch token').waitFor()
        assert.equal(sent.size, 1)
        assert.equal(receipts.length, 0)
        // Recreate a legacy job from before per-venue recovery. A Raydium
        // launch must never resume or clear the saved Meteora setup.
        await page.evaluate(async () => {
          await new Promise<void>((resolve, reject) => {
            const open = indexedDB.open('customora.pending', 1)
            open.onsuccess = () => {
              const db = open.result,
                tx = db.transaction('launch', 'readwrite')
              const store = tx.objectStore('launch')
              const read = store.openCursor()
              read.onsuccess = () => {
                const row = read.result!
                row.delete()
                store.add(row.value, row.value.spec.creator)
              }
              tx.oncomplete = () => {
                db.close()
                resolve()
              }
              tx.onabort = () => reject(tx.error)
            }
          })
        })
        await page.goto(url + 'launchpad?platform=raydium')
        await button('Connect wallet').click()
        await button('Local Test').click()
        await field('Token name').fill('Ray test')
        await field('Symbol').fill('RAYTEST')
        await page.locator('input[type=file]').setInputFiles('public/customora-token.webp')
        await button('Review launch').click()
        await button('Prepare launch').click()
        await button('Approve public upload').waitFor()
        assert.equal(await dialog.getByText('Confirmed setup').count(), 0)
        await page.goto(url + 'launchpad?platform=meteora')
        await button('Connect wallet').click()
        await button('Local Test').click()
        await button('Resume Meteora DBC launch').click()
        await dialog.getByText('Confirmed setup').waitFor()
      }
      await button('Launch token').waitFor()
      await dialog.getByText('0.00001 SOL', { exact: true }).waitFor()
      assert.equal(await dialog.getByText(/Simulate transaction|Refresh simulation/i).count(), 0)
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + route + '.png' })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await button('Launch token').click()
      await dialog.getByText('Waiting for Solana finalization.', { exact: false }).waitFor()
      await dialog.getByText('Launch finalized and added to Explore.').waitFor()
      assert.equal(sent.size, split ? 2 : 1)
      assert.equal(receipts.length, 1)
      assert.equal(receipts[0].supply, 1e9)
      assert.equal(receipts[0].taxBps ?? 0, taxed ? 300 : 0)
      await dialog.getByRole('link', { name: 'View token page' }).click()
      await page.getByRole('heading', { name: 'Orbit', exact: true }).waitFor()
      assert.equal(new URL(page.url()).pathname, '/token/' + receipts[0].mint)
      assert.equal(await page.locator('.mk-tools a').count(), 2)
      if (taxed) await page.getByText(/Fixed 3% tax/).waitFor()
      await page.locator('.mk-breadcrumb a').click()
      await page.getByText('ORB', { exact: true }).first().waitFor()
      assert.deepEqual(errors, [])
      if (taxed) await page.getByText('3% tax', { exact: true }).first().waitFor()
      console.log(mode, sent.size, 'wallet approvals, one verified Explore listing')
    } catch (e) {
      console.error(errors, (await page.locator('body').innerText()).slice(-1050))
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await vite.close()
}
