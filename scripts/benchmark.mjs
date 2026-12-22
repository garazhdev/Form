import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'
import { unzipSync, strFromU8 } from 'fflate'
import { evaluate } from '../src/evaluate.mjs'
import { arrange } from '../src/bed.js'
import { threeMF } from '../src/print.mjs'
import {
  near,
  dimensions,
  readSTL,
  ringError,
  plateVolume,
  checkPlate,
  checkHinge,
  checkEnclosure,
} from './metrology.mjs'

const out = '.tmp/benchmarks'
mkdirSync(out, { recursive: true })
const read = (name) => JSON.parse(readFileSync('examples/' + name + '.json', 'utf8'))
const summary = {}
const steps = []
const layouts = []
const withOcp = process.argv.includes('--ocp')

async function run(label, name, params = {}) {
  const doc = read(name)
  for (const [key, value] of Object.entries(params)) doc.params[key].value = value
  const start = performance.now()
  const { parts } = await evaluate({ doc })
  const elapsed = Math.round(performance.now() - start)
  assert.equal(parts.length, doc.parts.length)
  for (const p of parts) assert.ok(p.volume > 0 && p.area > 0)
  const row = (summary[label] = {
    parts: parts.length,
    elapsedMs: elapsed,
    triangles: parts.reduce((sum, p) => sum + p.indices.length / 3, 0),
    volume: parts.reduce((sum, p) => sum + p.volume, 0),
  })
  console.log(label, row)
  const named = parts.map((p) => ({
    ...doc.parts.find((v) => v.id === p.id),
    ...p,
  }))
  const bed = arrange(named, [600, 600])
  for (const part of bed) near(part.bounds[0][2], 0)
  const archive = threeMF(bed)
  writeFileSync(out + '/' + label + '.3mf', archive)
  layouts.push({ file: out + '/' + label + '.3mf', doc, row })
  const xml = strFromU8(unzipSync(archive)['3D/3dmodel.model'])
  assert.ok(xml.includes('unit="millimeter"'))
  assert.equal(xml.match(/<item /g)?.length, parts.length)
  for (const part of doc.parts) assert.ok(xml.includes('name="' + part.name + '"'))
  if (name === 'desk') return
  const result = await evaluate({ doc, format: 'step' })
  const step = Buffer.from(result.base64, 'base64')
  assert.ok(step.toString('ascii', 0, 16).startsWith('ISO-10303-21;'))
  assert.ok(step.includes('CYLINDRICAL_SURFACE'))
  const file = out + '/' + label + '.step'
  writeFileSync(file, step)
  steps.push({ name, params, row, file })
  if (name === 'plate') {
    const width = doc.params.width.value
    near(parts[0].volume, plateVolume(width), 0.0001)
    dimensions(parts[0].bounds).forEach((v, i) => near(v, [width, 60, 5][i]))
  } else if (name === 'vase') {
    dimensions(parts[0].bounds).forEach((v, i) => near(v, [70, 70, 160][i]))
  } else {
    const check = await evaluate({ doc, check: true })
    assert.deepEqual(check.interferences, [])
  }
  for (const p of parts) {
    const t0 = performance.now()
    const stl = Buffer.from((await evaluate({ doc, format: 'stl', selection: [p.id] })).base64, 'base64')
    writeFileSync(out + '/' + label + '-' + p.id + '.stl', stl)
    const mesh = readSTL(stl)
    const relError = Math.abs(mesh.volume / p.volume - 1)
    assert.ok(relError < 0.01, 'Volume error exceeds 1%')
    dimensions(mesh.bounds).forEach((v, i) => near(v, dimensions(p.bounds)[i], 0.1))
    row[p.id] = {
      triangles: mesh.triangles,
      stlVolume: mesh.volume,
      relError,
      exportAndReadMs: Math.round(performance.now() - t0),
    }
    if (name === 'plate') {
      const dx = doc.params.width.value / 2 - 10
      const errors = [ringError(mesh.points, 0, 0, 12.5)]
      for (const x of [-dx, dx]) for (const y of [-20, 20]) errors.push(ringError(mesh.points, x, y, 2.25))
      row.maxRingError = Math.max(...errors)
      assert.ok(row.maxRingError < 0.05)
    }
  }
}

await run('plate', 'plate')
await run('wide', 'plate', { width: 130 })
await run('hinge', 'hinge')
await run('open', 'hinge', { angle: 90 })
near(summary.open.volume, summary.hinge.volume, 0.001)
await run('enclosure', 'enclosure')
await run('taller', 'enclosure', { height: 45, portX: 12 })
near(summary.taller.lid.stlVolume, summary.enclosure.lid.stlVolume, 0.1)
await run('desk', 'desk')
await run('vase', 'vase')

const invalid = read('plate')
invalid.params.corner.max = 90
invalid.params.corner.value = 75
await assert.rejects(evaluate({ doc: invalid }))
const again = await evaluate({ doc: read('plate') })
near(again.parts[0].volume, summary.plate.volume, 1e-6)
assert.equal(again.parts[0].indices.length, summary.plate.triangles * 3)

if (withOcp) {
  const env = { ...process.env }
  if (existsSync('.tmp/bench-python')) env.PYTHONPATH = resolve('.tmp/bench-python')
  const results = JSON.parse(
    execFileSync(
      process.env.PYTHON || 'python',
      ['scripts/metrology.py', ...steps.map((s) => s.file), ...layouts.map((s) => s.file)],
      { env, windowsHide: true, timeout: 120000 },
    ),
  )
  const beds = results.splice(steps.length)
  assert.equal(beds.length, layouts.length)
  for (const [i, parts] of beds.entries()) {
    const { doc, row } = layouts[i]
    assert.equal(parts.length, row.parts)
    row.printVolume = parts.reduce((n, p) => n + p.volume, 0)
    assert.ok(Math.abs(row.printVolume / row.volume - 1) < 0.02)
    for (const [n, part] of parts.entries()) {
      assert.equal(part.name, doc.parts[n].name)
      assert.equal(part.color, doc.parts[n].color.toUpperCase())
    }
  }
  writeFileSync(out + '/step.json', JSON.stringify(results, null, 2))
  for (const [i, result] of results.entries()) {
    const { name, params, row } = steps[i]
    assert.equal(result.solids.length, row.parts)
    assert.ok(result.solids.every((s) => s.valid))
    row.stepVolume = result.solids.reduce((sum, s) => sum + s.volume, 0)
    near(row.stepVolume, row.volume, 0.001)
    for (const fit of result.fits) near(fit.overlap, 0, 0.00001)
    if (name === 'plate') checkPlate(result.solids[0], params.width || 100)
    if (name === 'hinge') checkHinge(result, params.angle || 0)
    if (name === 'enclosure') checkEnclosure(result, params.height || 30, params.portX || 0)
    if (name === 'vase') {
      const [vase] = result.solids
      const [bore] = vase.cylinders
      dimensions(vase.bounds).forEach((v, i) => near(v, [70, 70, 160][i]))
      near(bore.radius, 32.35)
      near(bore.z[0] - vase.bounds[0][2], 2)
      near(bore.z[1], vase.bounds[1][2])
    }
  }
} else console.log('Optional native STEP reimport skipped. Run with --ocp to include it.')
writeFileSync(out + '/summary.json', JSON.stringify(summary, null, 2))
console.log('Benchmark checks passed. Results in ' + out)
