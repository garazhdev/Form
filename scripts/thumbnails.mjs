import { render } from '../src/preview.mjs'
import { evaluate } from '../src/evaluate.mjs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
await mkdir('src/thumbs', { recursive: true })
for (const name of ['plate', 'hinge', 'enclosure', 'desk', 'vase']) {
  const doc = JSON.parse(await readFile('examples/' + name + '.json', 'utf8'))
  if (name === 'hinge') doc.params.angle.value = 32
  const { parts } = await evaluate({ doc })
  const scene = parts.map((p, i) => ({ ...p, color: doc.parts[i].color }))
  await writeFile('src/thumbs/' + name + '.png', render(scene, 430, 310))
}
