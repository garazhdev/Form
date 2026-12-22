// Only the parent frame is simulated. The browser bridge, MCP SDK, server,
// geometry kernel and isolated project store are the real implementations.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

mkdirSync('.tmp', { recursive: true })
const home = mkdtempSync(resolve('.tmp/bridge-'))
const client = new Client({ name: 'builds-bridge-check', version: '1' })
const server = new StdioClientTransport({
  command: process.execPath,
  args: [resolve('plugin/dist/server.mjs')],
  env: { BUILDS_HOME: home },
})
const { outputFiles } = await build({
  entryPoints: ['src/bridge.js'],
  bundle: true,
  write: false,
  globalName: 'bridge',
})
let browser
let resource
try {
  await client.connect(server)
  const listing = JSON.parse(readFileSync('plugin/.codex-plugin/plugin.json', 'utf8'))
  const marketplace = JSON.parse(readFileSync('.agents/plugins/marketplace.json', 'utf8'))
  assert.equal(marketplace.name, 'local-builds')
  assert.equal(marketplace.interface.displayName, 'Form')
  assert.equal(listing.name, '3d-builds')
  assert(marketplace.plugins.some((plugin) => plugin.name === listing.name))
  assert.equal(listing.interface.displayName, 'Form')
  assert.equal(listing.description, 'Local 3D modeling plugin for Codex')
  assert.equal(listing.interface.shortDescription, listing.description)
  assert.equal(client.getServerVersion().name, 'builds-3d')
  assert.equal(client.getServerVersion().title, listing.interface.displayName)
  const icon = client.getServerVersion().icons[0]
  assert.equal(icon.mimeType, 'image/png')
  assert.equal(icon.src, 'data:image/png;base64,' + readFileSync('plugin/sidebar.png', 'base64'))
  const { tools } = await client.listTools()
  const tool = (name) => tools.find((t) => t.name === name)
  assert.deepEqual(tool('builds_ui')._meta.ui.visibility, ['app'])
  // Exercise a full-sized import envelope without parsing a large model.
  const ping = await client.callTool({
    name: 'builds_ui',
    arguments: { action: 'ping', padding: Buffer.alloc(8 * 1024 * 1024).toString('base64') },
  })
  assert.deepEqual(ping._meta.data, { ok: true })
  for (const [name, type] of [
    ['workspace_global', 'global'],
    ['workspace_thread', 'thread'],
  ]) {
    assert.equal(tool(name)._meta['openai/ui'].entrypoints[0].type, type)
    assert.equal(tool(name).title, listing.interface.displayName)
    assert.equal(tool(name).description, listing.description)
    assert.equal(tool(name)._meta.ui.resourceUri, 'ui://builds-3d/workspace.html')
    const { contents } = await client.readResource({ uri: tool(name)._meta.ui.resourceUri })
    assert.equal(contents[0].mimeType, 'text/html;profile=mcp-app')
    resource = contents[0]
  }
  for (const name of ['builds_read', 'builds_change']) {
    const invalid = await client.callTool({ name, arguments: { action: 'view' } })
    assert.equal(invalid.isError, true, 'UI-only action exposed to the model')
  }
  browser = await chromium.launch({ channel: process.env.BUILDS_BROWSER || 'chrome' })
  const page = await browser.newPage({ viewport: { width: 900, height: 650 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.exposeFunction('rpc', (args) => client.callTool(args))
  await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('http://127.0.0.1/host')
  await page.evaluate(() => {
    window.events = []
    window.calls = []
    window.completed = []
    const iframe = document.createElement('iframe')
    iframe.height = '600'
    iframe.width = '800'
    document.body.append(iframe)
    window.updated = (uri) =>
      iframe.contentWindow.postMessage(
        {
          jsonrpc: '2.0',
          method: 'notifications/resources/updated',
          params: { uri },
        },
        '*',
      )
    window.notify = (patch) =>
      iframe.contentWindow.postMessage(
        {
          jsonrpc: '2.0',
          method: 'ui/notifications/host-context-changed',
          params: patch,
        },
        '*',
      )
    window.addEventListener('message', async ({ data, source }) => {
      if (source !== iframe.contentWindow || data.id == null || !data.method) return
      const { id, method, params } = data
      let result
      if (method === 'ui/initialize') {
        result = {
          protocolVersion: params.protocolVersion,
          hostInfo: { name: 'Test host', version: '1' },
          hostContext: { theme: 'dark', displayMode: 'fullscreen' },
          hostCapabilities: {
            serverTools: {},
            downloadFile: {},
            updateModelContext: { text: {}, structuredContent: {} },
            experimental: { 'openai/modelContext': {} },
          },
        }
      } else if (method === 'tools/call') {
        window.calls.push(params.arguments.action)
        result = await window.rpc(params)
        window.completed.push(params.arguments.action)
      } else {
        window.events.push({ method, params })
        result = {}
      }
      source.postMessage({ jsonrpc: '2.0', id, result }, '*')
    })
  })
  const frame = page.frames()[1]
  await frame.addScriptTag({ content: outputFiles[0].text })
  await frame.evaluate(() =>
    bridge.connect({
      onRefresh: () => {
        window.refreshes = (window.refreshes ?? 0) + 1
      },
      onError: (e) => {
        throw e
      },
    }),
  )
  assert.equal(await frame.evaluate(() => document.documentElement.dataset.theme), 'dark')
  await page.evaluate((uri) => updated(uri), resource.uri)
  await frame.waitForFunction(() => window.refreshes === 1, null, { timeout: 3000 })
  await page.evaluate(() =>
    notify({ theme: 'light', 'openai/occludingRects': [{ x: 80, y: 500, width: 640, height: 90 }] }),
  )
  await frame.waitForFunction(
    () =>
      document.documentElement.dataset.theme === 'light' &&
      document.documentElement.style.getPropertyValue('--host-bottom') === '108px',
  )
  const app = (payload) => frame.evaluate((data) => bridge.call(data), payload)
  assert.deepEqual(await app({ action: 'ping' }), { ok: true })
  const model = async (name, args) => {
    const result = await client.callTool({ name, arguments: args })
    assert(!result.isError, result.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  assert.equal((await app({ action: 'view' })).project, null)
  const doc = {
    version: 1,
    name: 'Bridge test',
    params: { width: { value: 35, min: 10, max: 80, unit: 'mm' } },
    parts: [{ id: 'body', name: 'Body', color: '#4177aa', shape: { op: 'box', size: ['width', 28, 3] } }],
  }
  const { project, revision } = await model('builds_change', { action: 'create', doc })
  const view = await app({ action: 'view', project })
  assert.equal(view.project, project)
  assert.equal(view.parts.length, 1)
  const selection = ['body']
  const image = await client.callTool({
    name: 'builds_read',
    arguments: { action: 'preview', selection, project, view: 'top' },
  })
  assert.equal(image.content[0].mimeType, 'image/png')
  const png = Buffer.from(image.content[0].data, 'base64')
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16), 640)
  assert.equal(png.readUInt32BE(20), 480)
  await app({ action: 'presence', project, selection })
  await frame.evaluate((context) => bridge.publish(context), {
    project, revision, selection, name: doc.name,
    view: { id: 'test', type: 'scene', note: 'Private fixture', requestedChange: 'Example only' },
  })
  const context = await page.evaluate(() => events.find((e) => e.method === 'ui/update-model-context').params)
  assert.equal(context.content[0]._meta['openai/title'], doc.name)
  assert.equal(context.content[0].text, 'Form')
  assert(!JSON.stringify(context).includes('Private fixture'))
  assert.deepEqual(context.content[1].annotations.audience, ['assistant'])
  const attachment = JSON.parse(context.content[1].text.split('\n').at(-1))
  assert.deepEqual(attachment.view, { id: 'test', type: 'scene' })
  assert.equal(attachment.requestedChange, undefined)
  assert.deepEqual(attachment.selection, selection)
  assert.equal(attachment.project, project)
  assert.equal(attachment.workspace, await frame.evaluate(() => bridge.workspace))
  const active = await model('builds_read', { action: 'active' })
  assert.deepEqual(active.selection, selection)
  assert.equal(active.project, project)
  assert.equal(active.stats[0].volume.toFixed(3), (35 * 28 * 3).toFixed(3))
  const edited = await model('builds_change', {
    action: 'edit',
    project,
    workspace: attachment.workspace,
    revision,
    params: { width: 50 },
  })
  assert(edited.revision > revision)
  assert.equal((await app({ action: 'view', project })).doc.params.width.value, 50)
  await assert.rejects(app({ action: 'edit', project, revision, params: { width: 15 } }))
  const working = { project, revision: edited.revision }
  for (const action of ['status', 'check', 'history']) await app({ ...working, action })
  const layout = await app({ ...working, action: 'layout', bed: [220, 220] })
  assert.equal(layout.parts[0].bounds[0][2], 0)
  assert.equal((await app({ ...working, action: 'cancel' })).cancelled, false)
  const stl = await app({ ...working, action: 'export', format: 'stl', selection })
  assert(Buffer.from(stl.base64, 'base64').length > 84)
  const step = await model('builds_change', { ...working, action: 'export', format: 'step', selection })
  assert.equal(readFileSync(step.file, 'utf8').slice(0, 13), 'ISO-10303-21;')
  const restored = await app({ ...working, action: 'restore', target: revision })
  assert(restored.revision > edited.revision)
  assert.equal((await app({ action: 'view', project })).doc.params.width.value, 35)
  const imported = await app({ action: 'import', doc: { ...doc, name: 'Imported' } })
  assert.equal((await model('builds_read', { action: 'list' })).projects.length, 2)
  await app({ action: 'presence', project: imported.project, selection: [] })
  await assert.rejects(
    model('builds_change', {
      action: 'edit',
      workspace: attachment.workspace,
      project,
      revision: restored.revision,
      params: { width: 28 },
    }),
    /workspace/i,
  )
  await frame.evaluate(({ name, base64 }) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    return bridge.download(name, new Blob([bytes], { type: 'model/stl' }))
  }, stl)
  const download = await page.evaluate(() => events.find((e) => e.method === 'ui/download-file').params)
  assert.equal(download.contents[0].resource.blob, stl.base64)

  // Navigate the existing frame to the exact HTML supplied by resources/read.
  // All subsequent calls go through the bundled React workspace.
  await app({ action: 'presence', visible: false })
  const plate = await model('builds_change', {
    action: 'create',
    doc: JSON.parse(readFileSync('examples/plate.json', 'utf8')),
  })
  await page.setViewportSize({ width: 1260, height: 812 })
  await page.evaluate((html) => {
    window.calls = []
    window.events = []
    document.body.style.margin = '0'
    const frame = document.querySelector('iframe')
    frame.style.cssText = 'display:block;width:100vw;height:100vh;border:none'
    frame.srcdoc = html
  }, resource.text)
  const action = (name) => frame.getByRole('button', { name, exact: true }).first().click()
  await action('Parts')
  const part = frame.locator('.part .name', { hasText: 'Mounting plate' })
  await part.waitFor({ timeout: 12000 })
  await frame.locator('canvas').first().waitFor()
  assert.equal(await frame.evaluate(() => document.documentElement.dataset.theme), 'dark')
  await page.evaluate(() =>
    notify({
      styles: { variables: { '--color-text-primary': '#d3e4f5', '--color-background-primary': '#1f2030' } },
    }),
  )
  await frame.waitForFunction(() => getComputedStyle(document.body).color === 'rgb(211, 228, 245)')
  await page.evaluate(() => notify({ styles: { variables: {} } }))
  await frame.waitForFunction(() => getComputedStyle(document.body).color !== 'rgb(211, 228, 245)')
  await part.click()
  await action('Plate')
  await action('Request a change')
  await frame.getByLabel('Change request').fill('Increase the width to 130 mm.')
  await action('Attach to Codex')
  await page.waitForFunction(() =>
    events.some(
      (e) =>
        e.method === 'ui/update-model-context' &&
        e.params.content.some(
          (c) =>
            c.text.includes('"requestedChange":"Increase the width to 130 mm."') &&
            c.text.includes('"selection":["plate"]'),
        ),
    ),
  )
  await frame.getByText('Request attached. Send your message in Codex.').waitFor()
  await frame.locator('.toast').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  await page.screenshot({ path: '.tmp/bridge-request.png' })
  await frame.locator('.part .name[aria-pressed=true]').waitFor()
  await page.waitForFunction(() =>
    events.some(
      (e) =>
        e.method === 'ui/update-model-context' &&
        e.params.content.some((block) => block.text.includes('"selection":["plate"]')),
    ),
  )
  await page.evaluate((uri) => {
    window.calls = []
    window.completed = []
    updated(uri)
  }, resource.uri)
  await page.waitForFunction(() => completed.includes('status'), null, { timeout: 4000 })
  await frame.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  assert.equal(
    await page.evaluate(() => calls.includes('view')),
    false,
    'Unchanged revision triggered a full view reload',
  )
  const visible = await model('builds_read', { action: 'active' })
  assert.equal(visible.project, plate.project)
  assert.deepEqual(visible.selection, ['plate'])
  await model('builds_change', {
    action: 'edit',
    workspace: visible.workspace,
    project: plate.project,
    revision: plate.revision,
    params: { width: 130 },
  })
  await page.evaluate((uri) => updated(uri), resource.uri)
  await frame.waitForFunction(
    () => document.querySelector('input[aria-label="Width"]')?.value === '130',
    null,
    { timeout: 6000 },
  )
  // Simulate the host-owned composer outside the iframe. It can expand or
  // disappear without resizing the canvas or pushing the inspector upward.
  const composer = async (height, theme = 'dark') => {
    const gap = await page.evaluate(
      ({ height, theme }) => {
        document.getElementById('composer')?.remove()
        const rects = []
        if (height) {
          const chat = document.createElement('div')
          chat.id = 'composer'
          chat.textContent = 'Ask Codex'
          chat.style.cssText =
            'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);width:min(560px,90vw);box-sizing:border-box;padding:18px;border-radius:18px;border:1px solid #8884;box-shadow:0 3px 16px #0002;color:#929599;font:14px system-ui'
          chat.style.height = height + 'px'
          chat.style.background = theme === 'dark' ? '#353535' : '#fff'
          document.body.append(chat)
          const { x, y, width } = chat.getBoundingClientRect()
          rects.push({ x, y, width, height })
        }
        notify({ theme, 'openai/occludingRects': rects })
        return height ? height + 22 : 0
      },
      { height, theme },
    )
    await frame.waitForFunction(
      ({ gap, theme }) =>
        document.documentElement.dataset.theme === theme &&
        document.documentElement.style.getPropertyValue('--host-bottom') === gap + 'px',
      { gap, theme },
    )
    await frame.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    const layout = await frame.evaluate(() => {
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
      const tools = rect('.vp-dock'),
        top = rect('.vp-top')
      return {
        canvas: rect('canvas').bottom,
        height: innerHeight,
        tools: tools.bottom,
        view: top.top,
        scene: rect('.scene').top,
      }
    })
    assert.equal(layout.canvas, layout.height)
    assert(layout.view >= layout.scene && layout.view < layout.scene + 25)
    assert(layout.tools <= layout.height - gap)
    return layout
  }
  const normal = await composer(140)
  const expanded = await composer(245, 'light')
  assert.equal(normal.canvas, expanded.canvas)
  assert.equal(normal.view, expanded.view)
  assert(expanded.tools < normal.tools)
  await action('Display')
  const display = await frame.locator('.vp-display').boundingBox()
  assert(display.y > normal.view && display.y + display.height <= normal.height - 245 - 14)
  await action('Display')
  assert((await composer(0)).tools > normal.tools)
  await page.setViewportSize({ width: 745, height: 700 })
  await composer(140)
  await action('Section')
  await frame.locator('.vp-section').waitFor()
  await page.screenshot({ path: '.tmp/bridge-compact.png' })
  await frame.locator('canvas').first().press('x')
  await page.setViewportSize({ width: 1580, height: 940 })
  await composer(140)
  await action('Parts')
  if ((await part.getAttribute('aria-pressed')) !== 'true') await part.click()
  await action('Corner holes')
  await frame.waitForFunction(
    () => document.querySelector('[data-testid=viewport]').dataset.highlightCount === '4',
  )
  await page.waitForFunction(() =>
    events.some(
      (e) =>
        e.method === 'ui/update-model-context' &&
        e.params.content.some((c) => c.text.includes('"features":["/shape/children/2"')),
    ),
  )
  await frame.locator('.toast').waitFor({ state: 'hidden' })
  await page.screenshot({ path: '.tmp/bridge-workspace.png' })
  assert.deepEqual(errors, [])
  console.log('Simulated host and real MCP round trip passed. No model turn started.')
} finally {
  await browser?.close()
  await client.close()
}
