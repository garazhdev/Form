import test from 'node:test'
import assert from 'node:assert/strict'
import { importMesh } from '../src/kernel/mesh.mjs'
import { evaluate } from '../src/kernel/evaluate.mjs'
import { threeMF } from '../src/print.mjs'
import { zipSync, strToU8 } from 'fflate'
const obj = 'v 0 0 0\nv 2 0 0\nv 0 3 0\nv 0 0 4\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4'
const read = (type, data) =>
  importMesh({ type, name: 'Fixture', base64: Buffer.from(data).toString('base64') })
test('mesh-only OBJ, binary STL, ASCII STL, 3MF retain physical coordinates and cannot export STEP', async () => {
  const doc = read('obj', obj)
  doc.parts[0].move = [2, 5, 3]
  doc.parts[0].rotate = [0, 0, 90]
  const { parts, base64 } = await evaluate({ doc, format: 'stl' })
  const [p] = parts
  assert(Math.abs(p.volume - 4) < 1e-6)
  assert(Math.abs(p.bounds[0][0] + 1) < 1e-6)
  assert.equal(p.bounds[1][2], 7)
  await assert.rejects(evaluate({ doc, format: 'step' }), /CAD solids/)
  const data = threeMF([{ ...p, name: 'Part', color: '#123456' }])
  const ascii =
    'solid object\n' +
    p.indices.map((i) => 'vertex ' + p.positions.slice(i * 3, i * 3 + 3).join(' ')).join('\n') +
    '\nendsolid'
  for (const next of [read('stl', Buffer.from(base64, 'base64')), read('stl', ascii), read('3mf', data)]) {
    const copy = (await evaluate({ doc: next })).parts[0]
    assert(Math.abs(copy.volume - 4) < 1e-5)
  }
  assert.equal(read('3mf', data).parts[0].color, '#123456')
})
test('reject incomplete and invalid meshes', async () => {
  const model = strToU8('<model/>')
  assert.throws(
    () => read('3mf', zipSync({ '3D/3dmodel.model': model, '3d/3DMODEL.model': model })),
    /only one 3MF model/,
  )
  assert.throws(
    () => read('3mf', zipSync({ '3D/3dmodel.model': strToU8('<!DOCTYPE model><model/>') })),
    /Document types/,
  )
  assert.throws(() => read('obj', obj + '\nf 1 2 3 4'), /Triangulate/)
  await assert.rejects(evaluate({ doc: read('obj', obj.replace('f 1 3 2', '')) }), /open STL seam/)
})
