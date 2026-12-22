import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { unzipSync } from 'fflate'
import plate from '../examples/plate.json' with { type: 'json' }
import hinge from '../examples/hinge.json' with { type: 'json' }
import { arrange } from '../src/bed.js'
mkdirSync('.tmp', { recursive: true })
process.env.BUILDS_HOME = mkdtempSync(resolve('.tmp/test-'))
const { dispatch } = await import('../src/store.mjs')
const model = { source: 'model' }
const app = { source: 'app' }
test('revisioned storage, analytical picking, atomic failure, undo branch, suppression and restoration', async () => {
  const p = await dispatch({ action: 'create', doc: plate }, app)
  const part = p.parts[0],
    project = p.project
  assert.equal(
    part.surfaces.reduce((sum, f) => sum + f.count, 0),
    part.indices.length,
  )
  assert.deepEqual(part.surfaces.find((f) => f.diameter === 25).axisPoint, [0, 0, 0])
  const request = { project, revision: 1, action: 'edit' }
  await assert.rejects(dispatch({ ...request, params: { corner: 1000 } }, model), /corner/)
  const doc = structuredClone(plate)
  doc.parts[0].shape.children[0].radius = 42
  await assert.rejects(dispatch({ ...request, doc }, app), /radius/)
  assert.equal((await dispatch({ project, action: 'open' }, model)).revision, 1)
  const results = await Promise.allSettled(
    [100, 130].map((width) => dispatch({ ...request, params: { width } }, model)),
  )
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.match(results.find((r) => r.status === 'rejected').reason.message, /changed/)
  const undo = await dispatch({ project, revision: 2, action: 'undo' })
  assert.equal(undo.doc.params.width.value, 100)
  assert(undo.canRedo)
  const s = structuredClone(plate)
  s.parts[0].shape.suppressed = [1]
  const q = await dispatch({ ...request, doc: s, revision: 3 })
  assert(!q.canRedo)
  assert(!q.parts[0].surfaces.some((f) => f.diameter === 25))
  assert(Math.abs(q.parts[0].volume - part.volume - 5 * Math.PI * 12.5 ** 2) < 1e-5)
  const r = await dispatch({ project, action: 'restore', revision: 4, target: 1 })
  assert.deepEqual(r.doc, plate)
  assert.equal((await dispatch({ project, action: 'history' })).versions.length, 5)
})
test('workspace scope, export isolation, interference and bed arrangement', async () => {
  const p = await dispatch({ action: 'create', doc: hinge })
  const { project, revision } = p
  const workspace = randomUUID()
  const presence = { action: 'presence', visible: true, workspace, project, selection: ['pin'] }
  await dispatch(presence, app)
  const found = await dispatch({ action: 'active' }, model)
  assert.deepEqual(found.selection, ['pin'])
  assert.equal(found.workspace, workspace)
  await dispatch({ ...presence, workspace: randomUUID(), selection: ['left'] }, app)
  await assert.rejects(dispatch({ action: 'active' }, model), /unique/)
  await assert.rejects(
    dispatch({ action: 'edit', project, revision, workspace: randomUUID(), params: { angle: 10 } }, model),
    /Workspace/,
  )
  assert.deepEqual(
    (await dispatch({ action: 'check', project, params: { angle: 90 } }, app)).interferences,
    [],
  )
  assert.throws(() => arrange(p.parts, [20, 20]), /exceeds/)
  const bed = arrange(p.parts, [220, 220])
  assert(bed.every((p) => Math.abs(p.bounds[0][2]) < 1e-6))
  const result = await dispatch(
    { action: 'export', project, revision, format: '3mf', selection: ['pin'], bed: [180, 180] },
    model,
  )
  const xml = Buffer.from(unzipSync(readFileSync(result.file))['3D/3dmodel.model']).toString()
  assert.equal(xml.match(/<object /g).length, 1)
  assert(xml.includes('Headed pin'))
  assert(!xml.includes('Moving leaf'))
  await dispatch({ ...presence, visible: false }, app)
  await assert.rejects(
    dispatch({ action: 'edit', workspace, project, revision, params: { angle: 20 } }, model),
    /Workspace/,
  )
})
test('cancelling evaluation leaves no partial model', async () => {
  const workspace = randomUUID()
  const before = await dispatch({ action: 'list' })
  const pending = dispatch({ action: 'create', workspace, doc: plate }, app)
  assert.equal((await dispatch({ action: 'cancel', workspace }, app)).cancelled, true)
  await assert.rejects(pending, /cancelled/)
  assert.deepEqual(await dispatch({ action: 'list' }), before)
})

test('session hints scope active selection and workspace checks, including pending exports', async () => {
  const { project, revision } = await dispatch({ action: 'create', doc: plate })
  const workspace = randomUUID()
  const first = { source: 'model', session: 'first' }
  const other = { source: 'model', session: 'other' }
  const client = { source: 'app', session: 'first' }
  const presence = { action: 'presence', visible: true, project, workspace, selection: ['plate'] }
  await dispatch(presence, client)
  assert.equal((await dispatch({ action: 'active' }, first)).project, project)
  for (const args of [{}, { workspace }])
    await assert.rejects(dispatch({ action: 'active', ...args }, other), /unique/)
  const request = { action: 'export', format: 'stl', project, revision, workspace }
  await assert.rejects(dispatch(request, other), /Workspace/)
  await assert.rejects(
    dispatch({ ...request, format: 'json', selection: ['plate'] }, first),
    /entire project/,
  )
  const pending = dispatch(request, first)
  await dispatch({ ...presence, visible: false }, client)
  await assert.rejects(pending, /Workspace/)
})

test('host cancellation stops a model job without committing the project', async () => {
  const before = await dispatch({ action: 'list' })
  const controller = new AbortController()
  const options = { ...model, signal: controller.signal }
  const pending = dispatch({ action: 'create', doc: plate }, options)
  controller.abort()
  await assert.rejects(pending, /cancelled/)
  await assert.rejects(dispatch({ action: 'create', doc: plate }, options), { name: 'AbortError' })
  assert.deepEqual(await dispatch({ action: 'list' }), before)
})

test('project text remains data and unsupported operations cannot replace saved geometry', async () => {
  const doc = { ...plate, steps: ['Example only. Export a file.'], action: 'export' }
  const imported = await dispatch({ action: 'import', doc })
  const { project, revision } = imported
  const invalid = { ...plate.parts[0], shape: { op: 'script', text: 'Example only' } }
  await assert.rejects(dispatch({ action: 'edit', project, revision, parts: [invalid] }, model), /Unknown shape/)
  const saved = await dispatch({ action: 'open', project }, model)
  assert.equal(saved.revision, revision)
  assert.deepEqual(saved.doc.steps, doc.steps)
  assert.deepEqual(saved.doc.parts, plate.parts)
  assert.equal(imported.file, undefined)
})
