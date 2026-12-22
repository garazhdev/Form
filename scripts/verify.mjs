import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { once } from 'node:events'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
mkdirSync('.tmp/screens', { recursive: true })
const location = mkdtempSync(resolve('.tmp/run-'))
const port = 4400 + Math.floor(Math.random() * 400)
const server = spawn(process.execPath, ['plugin/dist/server.mjs', '--dev'], {
  windowsHide: true,
  env: { ...process.env, BUILDS_HOME: location, BUILDS_PORT: String(port) },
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
  browser = await chromium.launch({ channel: process.env.BUILDS_BROWSER || 'chrome', headless: true })
  page = await browser.newPage({
    viewport: { width: 1320, height: 1026 },
    colorScheme: 'dark',
    deviceScaleFactor: process.env.GITHUB_ACTIONS ? 0.5 : 1,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(process.env.GITHUB_ACTIONS ? 60000 : 12000)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const shot = async (name) => {
    if (process.env.GITHUB_ACTIONS) console.log('Checking scene', name)
    await page.waitForTimeout(350)
    await page.screenshot({ path: '.tmp/screens/' + name + '.png' })
  }
  const click = async (name) => btn(name).click()
  const ready = async () => {
    await page.locator('.wait').waitFor({ state: 'hidden' })
    await page.locator('header').waitFor()
  }
  const value = (name) => page.locator('aside input[aria-label="' + name + '"]').first()
  const change = async (name, v) => {
    await value(name).fill(String(v))
    await value(name).press('Enter')
    await ready()
  }
  const open = async (name) => {
    if (await page.locator('header').count()) {
      await click('Projects')
      await click('All projects')
    }
    await page.locator('.examples button', { hasText: name }).click()
    await ready()
    await page.locator('.vp-top').waitFor()
  }
  const seeParts = async () => {
    if (!(await page.locator('aside').count())) await click('Parts')
    await page.locator('aside').waitFor()
  }
  const plate = async () => {
    await seeParts()
    const part = btn('Mounting plate')
    if ((await part.getAttribute('aria-expanded')) !== 'true') await part.click()
    if ((await btn('Plate').getAttribute('aria-expanded')) !== 'true') await click('Plate')
  }
  const seek = async (n) => {
    await page.locator('[aria-label="Build progress"]').fill(String(n))
    await page.waitForTimeout(120)
  }
  const movie = async (kind, frames) => {
    await click('Build it')
    await page.locator('.' + kind + '-scene canvas').waitFor()
    await click('Pause')
    for (const t of frames) {
      await seek(t)
      await shot(kind + t)
    }
    await seek(1000)
    await click('Replay')
    await click('Pause')
  }
  const url = 'http://127.0.0.1:' + port
  await page.goto(url)
  await page.locator('.library').waitFor()
  assert.equal(await page.title(), 'Form')
  assert.equal(await page.locator('.library h1').innerText(), 'Form')
  assert.equal(await page.locator('.library p').innerText(), 'Local 3D modeling plugin for Codex')
  const credit = page.getByRole('link', { name: 'Form by @garazhdev' })
  assert(await credit.isVisible())
  assert.equal(await credit.getAttribute('href'), 'https://github.com/garazhdev/Form')
  await shot('home')
  await open('Mounting plate')
  assert.equal(await page.locator('aside').count(), 0)
  await plate()
  assert.equal(await page.locator('aside .pi-params input').count(), 4)
  await change('Width', 130)
  assert.equal(await value('Width').inputValue(), '130')
  await change('Corner radius', 40)
  await page.getByRole('alert').waitFor()
  await shot('invalid')
  assert.equal(await value('Corner radius').inputValue(), '8')
  await click('Dismiss')
  await page.keyboard.press('Control+z')
  await ready()
  assert.equal(await value('Width').inputValue(), '100')
  await page.keyboard.press('Control+y')
  await ready()
  assert.equal(await value('Width').inputValue(), '130')
  await page.reload()
  await ready()
  await shot('plate')
  await click('Views')
  await shot('views')
  await click('Display')
  await shot('display')
  await click('Transparent')
  await shot('transparent')
  await click('Solid')
  await click('Display')
  // Pick the opening at the center of the unobstructed camera frame.
  const canvas = await page.locator('[data-testid=viewport]').boundingBox()
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + (canvas.height - 54) / 2)
  await page.locator('.vp-chip', { hasText: 'Ø 25 mm' }).waitFor()
  await shot('bore')
  await click('More actions')
  await shot('selection-menu')
  await page.keyboard.press('Escape')
  await page.locator('.vp-chip').waitFor()
  await page.keyboard.press('Escape')
  await plate()
  assert.equal(await value('Width').inputValue(), '130')
  assert.deepEqual(await page.locator('.pi-title').evaluateAll((els) => els.map((el) => el.ariaLabel)), [
    'Plate',
    'Corner holes',
    'Center hole',
  ])
  await shot('features')
  const splitter = page.getByRole('separator', { name: 'Resize parts panel' })
  const initial = (await page.locator('aside').boundingBox()).width
  await splitter.press('ArrowLeft')
  assert.equal((await page.locator('aside').boundingBox()).width, initial + 10)
  await splitter.press('ArrowRight')
  const grab = await splitter.boundingBox()
  await page.mouse.move(grab.x + 5, grab.y + 20)
  await page.mouse.down()
  await page.mouse.move(grab.x - 45, grab.y + 20)
  await page.mouse.up()
  assert((await page.locator('aside').boundingBox()).width >= initial + 49)
  await splitter.dblclick()
  assert.equal((await page.locator('aside').boundingBox()).width, initial)
  await page.getByTitle('Switch display units').click()
  await page.getByRole('menuitemradio', { name: 'Engineering' }).waitFor()
  await page.keyboard.press('Escape')
  await value('Width').fill('143')
  await value('Width').press('Escape')
  assert.equal(await value('Width').inputValue(), '130')
  await click('Corner holes')
  assert.equal(await page.locator('canvas[data-testid=viewport]').getAttribute('data-highlight-count'), '4')
  await shot('pattern')
  await click('Center hole')
  assert.equal(await page.locator('aside .pi-params input').count(), 1)
  assert.equal(await page.locator('canvas[data-testid=viewport]').getAttribute('data-highlight-count'), '1')
  await shot('center')
  await change('Center bore', 27)
  assert.equal(await value('Center bore').inputValue(), '27')
  await page.keyboard.press('Control+z')
  await ready()
  assert.equal(await value('Center bore').inputValue(), '25')
  await click('Share')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.evaluate(() => document.activeElement.innerText.trim()), 'Export')
  await page.keyboard.press('Escape')
  await click('Version history')
  await page.locator('.versions button').first().waitFor()
  await click('Close')
  for (const format of ['step', 'stl', 'json']) {
    await click('Share')
    await click('Export')
    if (format !== 'step')
      await page
        .locator('.formats button')
        .nth(format === 'stl' ? 2 : 3)
        .click()
    if (format === 'step') await shot('export')
    const downloading = page.waitForEvent('download')
    await click('Download')
    const file = await downloading
    await file.saveAs(location + '/plate.' + format)
    await ready()
    const bytes = readFileSync(location + '/plate.' + format)
    assert(bytes.length > 800)
    if (format === 'json') assert.equal(JSON.parse(bytes).params.width.value, 130)
    if (format === 'stl') {
      assert(bytes.subarray(0, 80).toString().startsWith('Form | millimeters'))
      assert.equal(bytes.readUInt32LE(80) * 50 + 84, bytes.length)
    }
    if (format === 'step') assert(bytes.toString().includes('CYLINDRICAL_SURFACE'))
  }
  await click('Try it')
  await page.locator('.try-scene canvas').waitFor()
  await shot('try')
  await movie('mill', [250, 733, 1000])
  await page.locator('input[type=file]').setInputFiles(location + '/plate.step')
  await page.locator('.project[aria-selected=true] span', { hasText: /^plate$/ }).waitFor()
  await page.locator('input[type=file]').setInputFiles(location + '/plate.stl')
  await ready()
  await seeParts()
  await page.locator('.stats', { hasText: 'Includes mesh' }).waitFor()
  await click('Share')
  await click('Export')
  assert(await page.locator('.formats button').first().isDisabled())
  await click('Close')
  await open('Lift-off hinge')
  await click('Try it')
  await click('Joint & fit')
  await page.getByLabel('Joint preview').fill('90')
  await click('Check fit')
  await ready()
  await page.locator('.success').waitFor()
  await shot('hinge')
  await click('Apply angle')
  await ready()
  await click('Editor')
  await click('Parts')
  await page.locator('summary', { hasText: 'Joints' }).click()
  assert.equal(await value('Opening angle').inputValue(), '90')
  await click('Explode')
  await page.getByLabel('Explode distance').fill('0.55')
  await shot('exploded')
  await open('Vented enclosure')
  await click('Section')
  await page.getByLabel('Section position').fill('58')
  await shot('section')
  await page.keyboard.press('x')
  await movie('print', [0, 200, 400, 607, 815, 1000])
  await click('Parts')
  await shot('bed')
  const dl = page.waitForEvent('download')
  await click('Download 3MF')
  const mf = await dl
  assert(unzipSync(readFileSync(await mf.path()))['3D/3dmodel.model'])
  await mf.saveAs(location + '/print.3mf')
  await page.setViewportSize({ width: 410, height: 710 })
  await click('Editor')
  await shot('narrow')
  await page.setViewportSize({ width: 1300, height: 800 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.locator('input[type=file]').setInputFiles(location + '/print.3mf')
  await page.locator('.project[aria-selected=true] span', { hasText: /^print$/ }).waitFor()
  await seeParts()
  assert.equal(await page.locator('.part').count(), 2)
  await open('Studio desk')
  await shot('desk')
  await open('Spiral vase')
  await shot('vase')
  await click('Projects')
  await click('New project')
  await page.getByLabel('Name', { exact: true }).fill('Bottle stop')
  await click('Create project')
  await ready()
  await page.locator('.starter').waitFor()
  await shot('blank')
  await page.locator('.starter button').first().click()
  await click('cylinder')
  await click('Apply')
  await ready()
  await seeParts()
  assert.equal(await page.locator('.part').count(), 1)
  await shot('manual')
  assert.deepEqual(errors, [])
  console.log(
    'PASS UI, project library, persistence, edits, invalid dimensions, undo/redo, import, STEP/STL/3MF/JSON, motion, interference, themes, viewport, manual creation',
  )
} catch (err) {
  await page?.screenshot({ path: '.tmp/screens/failure.png', timeout: 5000 }).catch(() => {})
  throw err
} finally {
  await browser?.close()
  server.kill()
}
