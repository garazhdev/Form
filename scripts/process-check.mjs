import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const star = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 ? 9 : 22,
    angle = (Math.PI * i) / 5 + Math.PI / 2
  return [r * Math.cos(angle), r * Math.sin(angle)]
})
const sign = {
  op: 'cut',
  children: [
    { op: 'box', size: [100, 70, 3], radius: 6 },
    { op: 'extrude', height: 6, points: star },
    ...[-40, 40].map((x) => ({ op: 'cylinder', height: 7, diameter: 5, at: [x, 25, 0] })),
  ],
  rotate: [90, 0, 0],
}
const pawn = {
  op: 'cut',
  children: [
    {
      op: 'fuse',
      children: [
        {
          op: 'revolve',
          points: [
            [0, 0],
            [7.5, 0],
            [7.5, 1.5],
            [6.4, 2],
            [5.1, 4],
            [5.1, 5.5],
            [4, 6],
            [3, 16.8],
            [4, 18.5],
            [5.2, 19.3],
            [5.2, 20],
            [2, 20.5],
            [2, 22],
            [0, 22],
          ],
        },
        { op: 'sphere', diameter: 9, at: [0, 0, 25.5] },
      ],
    },
    {
      op: 'array',
      count: 10,
      angle: 36,
      axis: 'Z',
      children: [{ op: 'cylinder', diameter: 1.9, height: 10, at: [3.85, 0, 12] }],
    },
  ],
}
const bracket = {
  op: 'cut',
  children: [
    {
      op: 'fuse',
      children: [
        { op: 'box', size: [40, 40, 2], radius: 2, at: [0, 0, 1] },
        { op: 'box', size: [40, 40, 2], radius: 2, rotate: [90, 0, 0], at: [0, 19, 20] },
      ],
    },
    ...[-10, 10].flatMap((x) => [
      { op: 'cylinder', diameter: 5, height: 5, at: [x, -10, 1] },
      { op: 'cylinder', diameter: 5, height: 5, rotate: [90, 0, 0], at: [x, 19, 30] },
    ]),
  ],
}
const knob = {
  op: 'revolve',
  label: 'Stepped profile',
  points: [
    [3, 0],
    [7, 0],
    [7, 6],
    [11, 6],
    [11, 10],
    [15, 10],
    [15, 18],
    [13.5, 19.5],
    [3, 19.5],
  ],
}
const enabled = process.argv.slice(2).length ? process.argv.slice(2) : ['resin', 'laser', 'bend', 'lathe']
const cases = [
  ['Resin pawn', pawn, 'resin', [15, 170, 320, 460, 700, 840, 1000]],
  ['Star desk sign', sign, 'laser', [50, 187, 335, 600, 1000]],
  ['Aluminum L bracket', bracket, 'bend', [140, 295, 460, 603, 800, 1000]],
  ['Stepped brass knob', knob, 'lathe', [110, 323, 437, 528, 645, 785, 1000]],
]
mkdirSync('.tmp/screens', { recursive: true })
const home = mkdtempSync(resolve('.tmp/processes-'))
const port = 4800 + Math.floor(Math.random() * 300)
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
      throw Error('Development server failed')
    }),
  ])
  browser = await chromium.launch({ channel: process.env.BUILDS_BROWSER || 'chrome' })
  page = await browser.newPage({
    viewport: { width: 1320, height: 1026 },
    colorScheme: 'dark',
    deviceScaleFactor: process.env.GITHUB_ACTIONS ? 0.5 : 1,
    acceptDownloads: true,
  })
  page.setDefaultTimeout(process.env.GITHUB_ACTIONS ? 60000 : 15000)
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180))
  })
  const by = (name) => page.getByRole('button', { name, exact: true })
  await page.goto('http://127.0.0.1:' + port)
  await page.locator('.library').waitFor()
  for (const [name, shape, process, frames] of cases) {
    if (!enabled.includes(process)) continue
    const doc = {
      version: 1,
      name,
      params: {},
      parts: [
        {
          id: 'part',
          name,
          color: process === 'bend' ? '#a8b0ba' : process === 'resin' ? '#eadfbf' : '#ceb083',
          shape,
        },
      ],
    }
    const material = { laser: 'Birch plywood', lathe: 'Brass', bend: 'Aluminum', resin: 'Standard resin' }
    doc.parts[0].material = material[process]
    writeFileSync('.tmp/screens/' + process + '.json', JSON.stringify({ ...doc, process }, null, 2))
    await page
      .locator('input[type=file]')
      .setInputFiles({
        name: 'test.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(doc)),
      })
    await page.locator('.project[aria-selected=true] span', { hasText: name }).waitFor()
    await by('Build it').click()
    await by('Pause').click()
    for (const t of frames) {
      const slider = page.getByLabel('Build progress')
      await slider.fill(String(t))
      await page.waitForTimeout(225)
      const active = await page.locator('.movie-title strong').textContent()
      console.log(name, t, active)
      await page.screenshot({ path: '.tmp/screens/' + process + '-' + t + '.png' })
      assert((await page.locator('.movie-scene canvas').count()) > 0)
    }
    assert.equal(await page.locator('.movie-title strong').textContent(), 'Built')
    if (process === 'laser') {
      const downloading = page.waitForEvent('download')
      await by('Download SVG').click()
      const svg = readFileSync(await (await downloading).path(), 'utf8')
      assert.equal(svg.match(/Z/g).length, 4)
      assert(svg.includes('width="100mm"'))
    }
    await page.locator('.plan-options summary').click()
    assert.equal(await page.getByLabel('Process', { exact: true }).inputValue(), process)
    await page.getByLabel('Process', { exact: true }).selectOption('print')
    await page.locator('.print-scene canvas').waitFor()
  }
  assert.deepEqual(errors, [])
  console.log('Fabrication playback and switching passed.')
} catch (e) {
  await page?.screenshot({ path: '.tmp/screens/process-failure.png', timeout: 5000 }).catch(() => {})
  throw e
} finally {
  await browser?.close()
  server.kill()
}
