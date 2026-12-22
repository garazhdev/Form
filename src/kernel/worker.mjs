import { evaluate } from './evaluate.mjs'
import { importMesh } from './mesh.mjs'

// Keep stdout exclusively for a single protocol frame, including on kernel diagnostics.
console.log = console.warn = () => {}
try {
  process.stdin.setEncoding('utf8')
  let input = ''
  for await (const chunk of process.stdin) {
    input += chunk
    if (input.length > 16 * 1024 * 1024) throw Error('Kernel input exceeds 16 MiB')
  }
  const request = JSON.parse(input)
  process.stdout.write(
    JSON.stringify(request.importMesh ? { doc: importMesh(request.importMesh) } : await evaluate(request)),
  )
} catch (e) {
  process.stdout.write(
    JSON.stringify({
      error: (e?.message || 'Solid operation failed').slice(0, 500),
    }),
  )
}
