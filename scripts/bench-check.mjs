import { entryBench } from './bench-fixture.mjs'
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
mkdirSync('.tmp/screens', { recursive: true })
const home = mkdtempSync(resolve('.tmp/bench-test-'))
const port = 5300 + Math.floor(Math.random() * 300)
const server = spawn(process.execPath, ['plugin/dist/server.mjs', '--dev'], {
  windowsHide: true,
  env: { ...process.env, BUILDS_HOME: home, BUILDS_PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser, page
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Dev server startup failed')
    }),
  ])
  browser = await chromium.launch({ channel: process.env.BUILDS_BROWSER || 'chrome' })
  page = await browser.newPage({
    viewport: { width: 1330, height: 1038 },
    colorScheme: 'dark',
    deviceScaleFactor: process.env.GITHUB_ACTIONS ? 0.5 : 1,
  })
  page.setDefaultTimeout(process.env.GITHUB_ACTIONS ? 60000 : 12000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 370))
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const shot = async (name) => {
    await page.waitForTimeout(320)
    await page.screenshot({ path: '.tmp/screens/entry-' + name + '.png' })
  }
  await page.goto('http://127.0.0.1:' + port)
  await page.locator('.library').waitFor()
  const doc = entryBench()
  const data = JSON.stringify(doc, null, 2)
  writeFileSync('.tmp/screens/shoe-bench.json', data)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'shoe.json', mimeType: 'application/json', buffer: Buffer.from(data) })
  await page.locator('.vp-top').waitFor()
  await shot('model')
  await click('Try it')
  await page.locator('.entryway .try-canvas').waitFor()
  await page.waitForTimeout(6000)
  await shot('home')
  await click('Tuck the shoes away')
  await page.locator('canvas[data-packed=true]').waitFor()
  await page.waitForTimeout(810)
  await shot('tucked')
  await click('Sit at the end')
  assert.equal(await page.locator('canvas[data-packed=false]').count(), 1)
  await click('Pause')
  await click('Play')
  await click('Restart')
  await click('Seat under load')
  const field = (label) => page.locator('input[aria-label="' + label + '"]')
  const params = { 'Center load': '250', 'Support span': '800', 'Young’s modulus': '11000', Strength: '28' }
  for (const [key, val] of Object.entries(params)) await field(key).fill(val)
  await click('Save view')
  await page.locator('.wait').waitFor({ state: 'hidden' })
  await shot('load')
  await page.reload()
  await click('Seat under load')
  await click('Edit force')
  for (const [key, val] of Object.entries(params)) assert.equal(await field(key).inputValue(), val)
  await click('Stepping on shelf')
  assert.equal(await field('Center load').inputValue(), '')
  await click('New view')
  await click('Exploded view')
  await page.getByLabel('View name', { exact: true }).fill('Frame assembly')
  await click('Create view')
  await page.getByRole('button', { name: 'Frame assembly', exact: true }).waitFor()
  await shot('expanded')
  await click('View actions')
  await click('Remove view')
  await click('Remove')
  await page.getByRole('button', { name: 'Frame assembly', exact: true }).waitFor({ state: 'hidden' })
  await click('Build it')
  await page.locator('.wood-fabrication canvas').waitFor()
  await click('Pause')
  for (const t of [12, 40, 77, 116, 204, 237, 681, 709, 746, 858, 930, 1000]) {
    await page.getByLabel('Build progress').fill(String(t))
    await page.waitForTimeout(200)
    await shot('wood-' + t)
    console.log(t, await page.locator('.movie-title strong').textContent())
  }
  assert.equal(await page.locator('.movie-title strong').textContent(), 'Built')
  await page.locator('.wood-plan .plan-name').first().click()
  await page.locator('.wood-fabrication canvas').waitFor()
  await click('Pause')
  await click('Parts')
  assert.equal(await page.locator('.print-row').count(), doc.parts.length)
  assert.deepEqual(errors, [])
  console.log('Bench scene, shoe storage, named view editing and reload passed.')
} catch (err) {
  await page?.screenshot({ path: '.tmp/screens/entry-failure.png', timeout: 5000 }).catch(() => {})
  throw err
} finally {
  await browser?.close()
  server.kill()
}
