import assert from 'node:assert/strict'
import test from 'node:test'
import { featureFaces } from '../src/features.js'
import { evaluate } from '../src/kernel/evaluate.mjs'
import { outlineSvg } from '../src/profile.js'
import { suggestedProcess } from '../src/processes.js'
import plate from '../examples/plate.json' with { type: 'json' }

test('plate rows select only their own surfaces after edits and rigid transforms', async () => {
  const doc = structuredClone(plate)
  doc.params.width.value = 130
  doc.params.bore.value = 27
  const part = doc.parts[0]
  part.move = [7, 15, 13]
  part.rotate = [90, 0, 90]
  const shape = { ...part, ...(await evaluate({ doc })).parts[0] }
  const corner = featureFaces(
    shape,
    [2, 3, 4, 5].map((i) => '/children/' + i),
    doc.params,
  )
  assert.equal(corner.length, 4)
  assert(corner.every((f) => f.diameter === 4.5))
  const central = featureFaces(shape, ['/children/1'], doc.params)
  assert.equal(central.length, 1)
  assert.equal(central[0].diameter, 27)
  assert.equal(featureFaces(shape, [], doc.params).length, 0)
})
test('a flat plate has a correctly scaled midplane outline with five internal contours', async () => {
  const p = { ...plate.parts[0], ...(await evaluate({ doc: plate })).parts[0] }
  assert.equal(suggestedProcess(plate, [p]), 'mill')
  assert.equal(suggestedProcess({ ...plate, process: 'laser' }, [p]), 'laser')
  assert.equal(suggestedProcess({ ...plate, process: 'resin' }, [p]), 'resin')
  assert.equal(suggestedProcess(plate, [p, p]), 'print')
  const svg = outlineSvg(p)
  assert.match(svg, /width="100mm" height="60mm"/)
  assert.equal(svg.match(/Z/g).length, 6)
})
