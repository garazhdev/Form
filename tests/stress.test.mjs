import assert from 'node:assert/strict'
import test from 'node:test'
import { estimate, response, section } from '../src/stress/beam.js'

const part = {
  id: 'plank',
  shape: { op: 'box', size: ['length', 50, 20] },
  solids: 1,
  bounds: [
    [-510, 60, 410],
    [510, 110, 430],
  ],
  volume: 1020000,
}
const view = { type: 'load', part: 'plank', span: 1000, load: 100, modulus: 100000 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} vs ${b}`)

test('center load with a known rectangular section, in N, mm and MPa', () => {
  // I = 33333.33 mm^4. M = 25000 N mm. Section modulus = 3333.33 mm^3.
  const result = estimate(part, view)
  near(result.stress, 7.5)
  near(result.deflection, 0.625)
  assert.ok(!Object.hasOwn(result, 'factor'))
  near(estimate(part, { ...view, strength: 30 }).factor, 4)
  near(estimate(part, { ...view, span: 500 }).deflection, 0.625 / 8)
  near(estimate(part, { ...view, modulus: 50000 }).deflection, 1.25)
  near(estimate(part, { ...view, modulus: 50000 }).stress, 7.5)
  near(estimate(part, { ...view, load: 200 }).stress, 15)
  assert.deepEqual(section(part).center, [0, 85, 420])
  assert.deepEqual(
    estimate(
      {
        ...part,
        bounds: [
          [60, -510, 410],
          [110, 510, 430],
        ],
        rotate: [0, 0, 90],
      },
      view,
    ),
    result,
  )
})
test('unsupported sections and invalid or missing input never give a result', () => {
  for (const patch of [
    { meshOnly: true },
    { solids: 2 },
    { volume: 2 },
    { rotate: [0, 0, 45] },
    { bounds: null },
    {
      bounds: [
        [0, 0, 0],
        [0, 50, 20],
      ],
    },
    {
      bounds: [
        [0, 0, 0],
        [5, 10, 100],
      ],
    },
    { shape: { op: 'box', radius: 1 } },
    { shape: { op: 'cut' } },
    { shape: { op: 'step' } },
    { shape: { op: 'box', rotate: [10, 0, 0] } },
  ])
    assert.equal(estimate({ ...part, ...patch }, view), null)
  for (const patch of [
    { part: 'other' },
    { span: 1021 },
    { strength: 0 },
    { strength: '10' },
    { strength: NaN },
    { type: 'other' },
  ])
    assert.equal(estimate(part, { ...view, ...patch }), null)
  for (const k of ['span', 'modulus', 'load'])
    for (const value of [-1, 0, NaN, Infinity, undefined, null, '1', true])
      assert.equal(estimate(part, { ...view, [k]: value }), null)
  assert.equal(estimate(null, view), null)
  assert.equal(estimate(part, null), null)
})
test('symmetry, zero bending at both supports, and the midspan peak', () => {
  assert.deepEqual(response(-500, 1000), { moment: 0, displacement: 0 })
  assert.deepEqual(response(500, 1000), { moment: 0, displacement: 0 })
  assert.deepEqual(response(0, 1000), { moment: 1, displacement: 1 })
  assert.deepEqual(response(-250, 1000), response(250, 1000))
  assert.deepEqual(response(250, 1000), { moment: 0.5, displacement: 0.6875 })
  near(response(510, 1000).displacement, -0.03)
  near(response(510, 1000).moment, 0)
})
