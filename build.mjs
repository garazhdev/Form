import { build } from 'esbuild'
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
const out = 'plugin/dist'
await mkdir(out, { recursive: true })
const node = {
  platform: 'node',
  target: 'node22',
  format: 'esm',
  bundle: true,
  banner: {
    js: "import { createRequire as createNodeRequire } from 'node:module'; const require=createNodeRequire(import.meta.url);",
  },
  metafile: true,
  legalComments: 'eof',
}
const notices = new Map()
async function license(info) {
  for (const file of Object.keys(info.metafile.inputs)) {
    if (!file.startsWith('node_modules/')) continue
    const dir = file.match(/^node_modules\/(?:@[^/]+\/)?[^/]+/)[0]
    if (notices.has(dir)) continue
    let notice = ''
    for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE-MIT', 'License.txt', 'license']) {
      try {
        notice = await readFile(join(dir, name), 'utf8')
        break
      } catch {}
    }
    // The published cfworker tarball omits its upstream MIT notice.
    if (!notice && dir === 'node_modules/@cfworker/json-schema')
      notice = `MIT License

Copyright (c) 2020 Jeremy Danyow

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`
    if (!notice && dir === 'node_modules/saxes') notice = await readFile('licenses/saxes.txt', 'utf8')
    notices.set(dir, notice)
  }
}
if (!process.argv.includes('--ui-only')) {
  const kernel = await build({
    ...node,
    entryPoints: ['src/kernel/worker.mjs'],
    outfile: out + '/kernel.mjs',
  })
  await copyFile(
    'node_modules/replicad-opencascadejs/dist/replicad_single.wasm',
    out + '/replicad_single.wasm',
  )
  await license(kernel)
  if (process.argv.includes('--kernel')) process.exit(0)
}
const client = await build({
  entryPoints: ['src/main.jsx'],
  outdir: out,
  platform: 'browser',
  target: 'chrome120',
  jsx: 'automatic',
  loader: { '.png': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  bundle: true,
  write: false,
  minify: true,
  metafile: true,
  legalComments: 'eof',
})
await license(client)
const content = (ext) => client.outputFiles.find((f) => f.path.endsWith(ext)).text
await writeFile(
  out + '/index.html',
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="Local 3D modeling plugin for Codex"><title>Form</title><style>' +
    content('.css') +
    '</style></head><body><div id="root"></div><script>' +
    content('.js').replace(/<\\?\/script/gi, '<\\/script') +
    '</script></body></html>',
)
if (!process.argv.includes('--ui-only')) {
  const server = await build({ ...node, entryPoints: ['src/server.mjs'], outfile: out + '/server.mjs' })
  await license(server)
  await writeFile(
    out + '/LICENSES.txt',
    (await readFile('LICENSE', 'utf8')) + '\n' + [...notices]
      .sort()
      .map(([dir, txt]) => dir + '\n\n' + txt)
      .join('\n\n'),
  )
  for (const [dir, txt] of notices) if (!txt) throw Error('Check license: ' + dir)
}
console.log('Packaged Form in ' + out)
