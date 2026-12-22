import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate } from '../src/kernel/evaluate.mjs'
import { numbers } from '../src/kernel/numbers.mjs'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const part = (shape, id = 'solid') => ({
  id,
  name: id,
  color: '#2876a1',
  shape,
})
const box = { op: 'box', size: [10, 10, 10] }
const doc = (...shapes) => ({
  version: 1,
  name: 'Fixture',
  params: {},
  parts: shapes.map((s, i) => part(s, 'p' + i)),
})
function near(a, b, epsilon = 1e-6) {
  assert.ok(Math.abs(a - b) < epsilon, 'Measured ' + a + ' vs ' + b)
}

test('expressions accept only bounded scalar arithmetic', () => {
  const n = numbers({ w: { value: 50, min: 1, max: 100 } })
  assert.equal(n('-(w/2 - 1.5) * 2'), -47)
  assert.equal(n('2*(1e-1+1)/.5'), 4.4)
  assert.equal(n('pi * 2 / 2'), Math.PI)
  for (const bad of [
    'w/0',
    '1e10',
    '1;exit()',
    'w.value',
    'Date.now()',
    '2**3',
    '1 2',
    'constructor',
    '(1',
    'pi()',
    '-'.repeat(160) + '1',
    null,
    true,
    Infinity,
  ])
    assert.throws(() => n(bad))
  assert.throws(() => numbers({ w: { value: 1, min: 2 } }), /outside/)
})

test('solid validation and expression errors are attributed to their part', async () => {
  for (const [shape, error] of [
    [{ ...box, radius: 5.1 }, /p0: Corner radius/],
    [{ ...box, size: [2, 0, 2] }, /Box side/],
    [{ op: 'sphere', diameter: 'invalid' }, /Invalid expression/],
    [{ op: 'cut', children: [box, box] }, /no solid/],
    [{ op: 'step', base64: 'junk' }, /STEP Part 21/],
    [{ op: 'constructor' }, /Unknown shape/],
    [{ ...box, move: [0, 1, 0] }, /Unknown box field move/],
    [{ op: 'chamfer', axis: 'XYZ', children: [box], radius: 1 }, /Axis/],
    [
      {
        op: 'extrude',
        points: [
          [0, 0],
          [1, 0],
          [0, 1],
        ],
        height: 3,
        twist: 900,
      },
      /Maximum twist/,
    ],
  ])
    await assert.rejects(evaluate({ doc: doc(shape) }), error)
  const deep = Array.from({ length: 34 }).reduce((s) => ({ op: 'cut', children: [s, box] }), box)
  await assert.rejects(evaluate({ doc: doc(deep) }), /depth/)
})

test('linear and circular arrays expand their seed about local axes. Mirror preserves the seed translation', async () => {
  const drill = { op: 'cylinder', diameter: 2, height: 12, at: [8, 0, 0] }
  const circular = {
    op: 'array',
    axis: 'Z',
    angle: '360/n',
    count: 'n',
    children: [drill],
  }
  const linear = {
    op: 'array',
    step: [3, 0, 0],
    count: 3,
    children: [{ ...drill, at: [-3, 0, 0] }],
  }
  const model = doc(
    {
      op: 'cut',
      label: 'Two patterns',
      children: [{ op: 'box', size: [20, 20, 10] }, circular, linear],
    },
    { op: 'mirror', plane: 'YZ', children: [drill] },
  )
  model.params.n = { value: 4 }
  const { parts } = await evaluate({ doc: model, format: 'stl' })
  near(parts[0].volume, 4000 - 7 * 10 * Math.PI)
  near(parts[1].bounds[0][0], -9)
  near(parts[1].bounds[1][0], -7)
  const nested = { ...linear, count: 64, children: [{ ...linear, count: 5 }] }
  await assert.rejects(evaluate({ doc: doc(nested) }), /320 nodes/)
  await assert.rejects(evaluate({ doc: doc({ ...linear, count: 1.5 }) }), /integer/)
})

test('profiles, revolutions, tapered bodies, slots and edge treatments', async () => {
  const points = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ]
  const { parts } = await evaluate({
    doc: doc(
      { op: 'extrude', points, height: 5 },
      { op: 'revolve', points },
      { op: 'cone', diameter: 10, topDiameter: 4, height: 12 },
      { op: 'fillet', radius: 1, axis: 'Z', children: [box] },
      { op: 'chamfer', radius: 1, axis: 'Y', children: [box] },
      { ...box, radius: 5 },
      { ...box, size: [10, 20, 10], radius: 5 },
      { op: 'sphere', diameter: 10 },
      {
        op: 'extrude',
        height: 10,
        points: [
          [-5, -5],
          [5, -5],
          [5, 5],
          [-5, 5],
        ],
        twist: 60,
      },
    ),
    format: 'stl',
  })
  ;[
    500,
    1000 * Math.PI,
    (12 * Math.PI * (25 + 10 + 4)) / 3,
    1000 - 10 * (4 - Math.PI),
    980,
    250 * Math.PI,
    1000 + 250 * Math.PI,
    (500 * Math.PI) / 3,
    1000,
  ].forEach((v, i) => {
    near(parts[i].volume, v, i === 8 ? 0.01 : 1e-5)
    assert.equal(parts[i].positions.length, parts[i].normals.length)
    assert.equal(parts[i].indices.length % 3, 0)
    assert.equal(parts[i].edges.length % 6, 0)
    assert.equal(parts[i].solids, 1)
  })
})

test('assembly overlap excludes tangency and handles selection', async () => {
  const assembly = doc(box, { ...box, at: [9, 0, 0] }, { ...box, at: [-10, 0, 0] })
  const { interferences: hits } = await evaluate({
    doc: assembly,
    check: true,
  })
  assert.equal(hits.length, 1)
  assert.equal(hits[0].a, 'p0')
  assert.equal(hits[0].b, 'p1')
  near(hits[0].volume, 100)
  const selected = await evaluate({
    doc: assembly,
    check: true,
    selection: ['p0', 'p2'],
  })
  assert.deepEqual(selected.interferences, [])
  await assert.rejects(evaluate({ doc: assembly, selection: ['lost'] }), /selection/)
})

test('STEP export/solid import round trip with analytic holes and rotations', async () => {
  const plate = JSON.parse(readFileSync(new URL('../examples/plate.json', import.meta.url)))
  const expected = (100 * 60 - 64 * (4 - Math.PI) - Math.PI * (4 * 2.25 ** 2 + 12.5 ** 2)) * 5
  const exported = await evaluate({ doc: plate, format: 'step' })
  near(exported.parts[0].volume, expected)
  const step = Buffer.from(exported.base64, 'base64').toString()
  assert.match(step, /^ISO-10303-21;/)
  assert.match(step, /CYLINDRICAL_SURFACE/)
  assert.match(step, /MILLI.,.METRE./)
  const {
    parts: [result],
  } = await evaluate({
    doc: doc({
      op: 'step',
      base64: exported.base64,
      rotate: [0, 90, 0],
      at: [5, 0, 0],
    }),
  })
  near(result.volume, expected)
  near(result.bounds[0][0], 2.5)
  near(result.bounds[1][2], 50)
})

test('worker consumes one JSON request and emits one response even on failure', () => {
  const path = fileURLToPath(new URL('../plugin/dist/kernel.mjs', import.meta.url))
  for (const input of ['{', JSON.stringify({ doc: doc(box), format: 'step' })]) {
    const result = spawnSync(process.execPath, [path], {
      input,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
    })
    assert.equal(result.status, 0, result.stderr)
    const output = JSON.parse(result.stdout)
    if (input === '{') assert.ok(output.error)
    else assert.ok(output.base64)
  }
})
