import assert from 'node:assert/strict'
import test from 'node:test'
import { entryBench } from '../scripts/bench-fixture.mjs'
import { evaluate } from '../src/kernel/evaluate.mjs'
import { woodPlan } from '../src/wood/plan.js'
import { benchFit } from '../src/bench/fit.js'
import { suggestedProcess } from '../src/processes.js'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

mkdirSync('.tmp', { recursive: true })
process.env.BUILDS_HOME = mkdtempSync(resolve('.tmp/wood-'))
const { dispatch } = await import('../src/store.mjs')

test('furniture preview groups actual board sizes and fits the room without mixing shop props into the solid', async () => {
  const doc = entryBench()
  const model = await evaluate({ doc })
  const parts = model.parts.map((p, i) => ({ ...doc.parts[i], ...p }))
  assert.equal(suggestedProcess(doc, parts), 'wood')
  const fit = benchFit(doc, parts)
  assert.equal(fit.seatZ, 455)
  assert.equal(fit.shelfZ, 166)
  const plan = woodPlan(doc, parts)
  assert.equal(plan.automatic, true)
  assert.equal(plan.bundles[0].ids.length, 3)
  assert.equal(plan.bundles.find((g) => g.name.toLowerCase() === 'shelf slat').ids.length, 4)
  assert.deepEqual(new Set(plan.assembly.flatMap((s) => s.ids)), new Set(parts.map((p) => p.id)))
  assert.equal(plan.stages.at(-1).end, 1)
  assert(plan.stages.every((s, i) => s.end > s.t && (i === 0 ? s.t === 0 : plan.stages[i - 1].end === s.t)))
  assert.equal(doc.parts.length, 15)
  const custom = {
    groups: [
      { name: 'Seat', ids: ['seat0'], steps: [{ operation: 'measure', title: 'Check the template' }] },
    ],
    assembly: [{ ids: [], operation: 'finish', title: 'Inspect' }],
  }
  assert.equal(woodPlan({ ...doc, workshop: custom }, parts).automatic, false)
  assert.equal(woodPlan({ ...doc, workshop: custom, reviewNeeded: true }, parts).automatic, true)
  assert.equal(
    woodPlan(
      {
        ...doc,
        workshop: { ...custom, assembly: [{ ids: ['missing'], operation: 'place', title: 'Missing part' }] },
      },
      parts,
    ).changed,
    true,
  )
})
test('named views persist independently, undo works, stale instructions are marked after model changes', async () => {
  const doc = entryBench()
  doc.steps = ['Review the dimensions']
  let p = await dispatch({ action: 'create', doc })
  const views = [
    { id: 'load1', name: 'Test case', part: 'seat0', type: 'load', span: 800, load: 100, modulus: 10000 },
  ]
  const change = (a) => dispatch({ action: 'edit', project: p.project, revision: p.revision, ...a })
  await assert.rejects(change({ views: [...views, ...views] }), /unique/)
  p = await change({ views })
  assert.deepEqual(p.doc.views, views)
  assert(!p.doc.reviewNeeded)
  p = await change({ params: { width: 1070 } })
  assert.equal(p.doc.reviewNeeded, true)
  p = await change({ doc: { ...p.doc, steps: ['Updated build notes'] } })
  assert(!p.doc.reviewNeeded)
  const before = await change({ action: 'undo' })
  assert(before.doc.reviewNeeded)
  assert.deepEqual(before.doc.views, views)
})
