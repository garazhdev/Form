import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const root = dirname(fileURLToPath(import.meta.url))
const kernel = join(root, root.endsWith('src') ? '../plugin/dist/kernel.mjs' : 'kernel.mjs')
const jobs = new Map()
export function cancel(owner) {
  const job = jobs.get(owner)
  if (job) job('Evaluation cancelled.')
  return { cancelled: !!job }
}
export function evaluate(request, owner = Symbol(), signal) {
  signal?.throwIfAborted()
  if (jobs.has(owner)) throw Error('Wait for the current evaluation to finish.')
  if (jobs.size >= 3) throw Error('All modeling workers are busy. Try again shortly.')
  const payload = JSON.stringify(request)
  if (Buffer.byteLength(payload) > 12 * 1024 * 1024) throw Error('Project exceeds 12 MiB.')
  if (!request.importMesh && !request.doc.parts.length) return { parts: [], interferences: [] }
  return new Promise((resolve, reject) => {
    const args = [
      '--permission',
      '--allow-fs-read=' + kernel,
      '--allow-fs-read=' + join(dirname(kernel), 'replicad_single.wasm'),
      '--max-old-space-size=512',
      kernel,
    ]
    const child = spawn(process.execPath, args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: dirname(kernel),
      env: { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP },
    })
    const chunks = []
    let size = 0,
      stopped
    const stop = (message) => {
      stopped = message
      child.kill()
    }
    jobs.set(owner, stop)
    const abort = () => stop('Evaluation cancelled.')
    signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(
      () => stop('Model evaluation exceeded 45 seconds. Simplify the features or reduce the part count.'),
      45000,
    )
    child.on('error', (e) => {
      stopped = e.message
    })
    child.stdout.on('data', (buf) => {
      size += buf.length
      if (size > 60 * 1024 * 1024) stop('Mesh output exceeds 60 MiB. Simplify the design.')
      else chunks.push(buf)
    })
    child.stderr.resume()
    child.stdin.on('error', () => {})
    child.on('close', () => {
      signal?.removeEventListener('abort', abort)
      clearTimeout(timer)
      jobs.delete(owner)
      try {
        if (stopped) throw Error(stopped)
        let value
        try {
          value = JSON.parse(Buffer.concat(chunks))
        } catch {
          throw Error('Solid worker failed. Check the installed WASM bundle and model complexity.')
        }
        if (value.error) throw Error(String(value.error).slice(0, 900))
        resolve(value)
      } catch (e) {
        reject(e)
      }
    })
    child.stdin.end(payload)
  })
}
