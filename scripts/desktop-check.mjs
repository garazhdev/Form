// Exercise the actual app-server protocol without creating a model turn.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const args = process.argv.slice(2)
function desktopCli() {
  if (process.platform === 'win32') {
    try {
      const root = execFileSync(
        'powershell.exe',
        ['-NoProfile', '-Command', '(Get-AppxPackage OpenAI.Codex | Select-Object -First 1).InstallLocation'],
        { encoding: 'utf8', windowsHide: true },
      ).trim()
      if (root) return join(root, 'app', 'resources', 'codex.exe')
    } catch {}
  }
  return 'codex'
}
const executable = args.find((arg) => !arg.startsWith('--')) || desktopCli()
const cli = spawn(executable, ['app-server'], {
  windowsHide: true,
  stdio: ['pipe', 'pipe', 'ignore'],
})
const outstanding = new Map()
let nextId = 0
function abort(err) {
  for (const { reject } of outstanding.values()) reject(err)
  outstanding.clear()
}
cli.on('error', abort)
cli.stdin.on('error', abort)
cli.on('exit', (code) => abort(new Error('Codex app-server exited with ' + code)))
createInterface({ input: cli.stdout }).on('line', (line) => {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  const request = outstanding.get(msg.id)
  if (!request || msg.method) return
  outstanding.delete(msg.id)
  if (msg.error) request.reject(new Error(request.method + ' failed: ' + msg.error.message.slice(0, 300)))
  else request.resolve(msg.result)
})

async function request(method, params) {
  const id = ++nextId
  let timer
  try {
    return await new Promise((resolve, reject) => {
      outstanding.set(id, { method, resolve, reject })
      timer = setTimeout(() => reject(new Error('Timeout waiting for ' + method)), 60_000)
      cli.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params, id }) + '\n')
    })
  } finally {
    clearTimeout(timer)
    outstanding.delete(id)
  }
}

async function check(threadId, server) {
  const { data } = await request('mcpServerStatus/list', { threadId, serverName: server })
  const status = data.find((item) => item.name === server)
  assert(status, server + ' unavailable. Check plugin installation and enablement.')
  if (status.toolsError) throw new Error(server + ': ' + status.toolsError.slice(0, 300))
  const icon = status.serverInfo?.icons?.[0]
  console.log(server, 'sidebar icon:', icon?.mimeType, icon?.sizes)
  if (server === 'builds-3d') {
    assert.equal(
      icon?.src,
      'data:image/png;base64,' + readFileSync(new URL('../plugin/sidebar.png', import.meta.url), 'base64'),
    )
  }
  const tools = Object.values(status.tools)
  const entry = tools.find((t) => t._meta?.['openai/ui']?.entrypoints?.some((e) => e.type === 'global'))
  assert(entry, server + ' missing global entrypoint')
  assert(entry._meta.ui.visibility.includes('app'))
  const uri = entry._meta.ui.resourceUri
  const route = { threadId, server }
  const run = async (tool, params = {}) => {
    const result = await request('mcpServer/tool/call', { ...route, tool, arguments: params })
    assert(!result.isError, server + ' could not call ' + tool)
    return result
  }
  await run(entry.name)
  const page = await request('mcpServer/resource/read', { ...route, uri })
  const resource = page.contents.find((c) => c.uri === uri)
  assert.equal(resource.mimeType, 'text/html;profile=mcp-app')
  assert(resource._meta?.['openai/ui']?.availableDisplayModes?.includes('fullscreen'))
  assert(resource.text.includes('<script'))
  if (server === 'builds-3d') {
    assert.equal(entry.title, 'Form')
    const threadEntry = tools.find((t) =>
      t._meta?.['openai/ui']?.entrypoints?.some((e) => e.type === 'thread'),
    )
    assert(threadEntry, 'Form missing thread entrypoint')
    assert.equal(threadEntry._meta.ui.resourceUri, uri)
    await run(threadEntry.name)
    assert(
      resource.text === readFileSync(new URL('../plugin/dist/index.html', import.meta.url), 'utf8'),
      'Installed Form differs from local build. Update the cached plugin.',
    )
    for (const name of ['builds_read', 'builds_change', 'builds_ui']) {
      assert(
        tools.some((t) => t.name === name),
        'Missing tool ' + name,
      )
    }
    const ui = await run('builds_ui', { action: 'ping' })
    assert.deepEqual(ui._meta?.data, { ok: true }, 'App-only transport unavailable')
    assert.equal(ui.content.length, 0)
  }
  console.log(server, status.pluginId ?? 'direct', entry.name, uri, Buffer.byteLength(resource.text), 'bytes')
  return uri
}

try {
  await request('initialize', {
    clientInfo: { name: 'builds_check', version: '1.0.0' },
    capabilities: { experimentalApi: true },
  })
  cli.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized' }) + '\n')
  const { thread } = await request('thread/start', { cwd: process.cwd(), ephemeral: true })
  const builds = await check(thread.id, 'builds-3d')
  if (args.includes('--with-design')) assert.notEqual(await check(thread.id, 'codex-design'), builds)
  console.log('Sidebar metadata, launch call and full-page resource verified. No chat turn started.')
} finally {
  cli.stdin.end()
  if (cli.pid && cli.exitCode === null) {
    const stop = setTimeout(() => cli.kill(), 2500)
    await once(cli, 'exit')
    clearTimeout(stop)
  }
}
