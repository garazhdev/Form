import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { deflateSync, inflateSync } from 'node:zlib'
import { cancel, evaluate } from './evaluate.mjs'
import { arrange } from './bed.js'
import { threeMF } from './print.mjs'

const home = process.env.BUILDS_HOME || join(homedir(), '.codex-3d-builds')
mkdirSync(home, { recursive: true, mode: 0o700 })
const db = new DatabaseSync(join(home, 'projects.sqlite'))
db.exec(`
PRAGMA busy_timeout=5000;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS projects(
 project TEXT PRIMARY KEY, revision INTEGER, name TEXT, doc TEXT, stats TEXT, mesh BLOB, undo TEXT, redo TEXT, modified INTEGER
);
CREATE TABLE IF NOT EXISTS versions(
 project TEXT, revision INTEGER, doc TEXT, description TEXT, modified INTEGER, PRIMARY KEY(project,revision)
);
CREATE TABLE IF NOT EXISTS presence(
 workspace TEXT PRIMARY KEY, session TEXT, project TEXT, selection TEXT, seen INTEGER
);
CREATE TABLE IF NOT EXISTS recent(mode TEXT PRIMARY KEY, project TEXT);
`)
const one = (sql, ...a) => db.prepare(sql).get(...a)
const all = (sql, ...a) => db.prepare(sql).all(...a)
const run = (sql, ...a) => db.prepare(sql).run(...a)
const json = JSON.stringify,
  parse = JSON.parse
const ttl = 30000
function atomic(fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
const assert = (test, msg) => {
  if (!test) throw Error(msg)
}
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9][\w-]{0,79}$/.test(id)
const okName = (s) => typeof s === 'string' && s.trim() && s.length <= 120 && !/[\x00-\x1f]/.test(s)
function validate(doc) {
  assert(doc?.version === 1, 'Expected a version 1 project.')
  assert(okName(doc.name), 'Choose a project name (1–120 characters).')
  assert(Array.isArray(doc.parts) && doc.parts.length <= 64, 'A project supports up to 64 parts.')
  if (doc.views !== undefined) {
    assert(Array.isArray(doc.views) && doc.views.length <= 20, 'Use at most 20 named views.')
    const seen = new Set(['design', 'check', 'build'])
    for (const view of doc.views) {
      assert(
        validId(view?.id) && !seen.has(view.id) && okName(view.name),
        'Expected a named view with a unique ID.',
      )
      seen.add(view.id)
      assert(['load', 'exploded', 'scene'].includes(view.type), 'Unsupported view type.')
      if (view.part !== undefined) assert(validId(view.part), 'Invalid view member.')
      for (const key of ['load', 'span', 'modulus', 'strength']) {
        if (view[key] !== undefined)
          assert(Number.isFinite(view[key]) && view[key] > 0, 'Check ' + key + ' in ' + view.name)
      }
    }
  }
  assert(
    doc.params && typeof doc.params === 'object' && !Array.isArray(doc.params),
    'Provide an object of parameters.',
  )
  assert(
    !doc.steps ||
      (Array.isArray(doc.steps) &&
        doc.steps.length <= 100 &&
        doc.steps.every((s) => typeof s === 'string' && s.length <= 1000)),
    'Expected a list of build instructions.',
  )
  assert(Object.keys(doc.params).length <= 200, 'Too many parameters.')
  for (const [id, p] of Object.entries(doc.params)) {
    assert(
      /^[a-zA-Z_]\w{0,63}$/.test(id) &&
        p &&
        Number.isFinite(p.value) &&
        (!p.unit || ['deg', 'mm', 'count', '°', ''].includes(p.unit)),
      'Invalid parameter ' + id + '. Use mm, deg, or count.',
    )
    assert(p.label === undefined || okName(p.label), 'Invalid parameter label.')
    assert(
      (p.min == null || (Number.isFinite(p.min) && p.value >= p.min)) &&
        (p.max == null || (Number.isFinite(p.max) && p.value <= p.max)),
      id + ' must be between ' + (p.min ?? '−∞') + ' and ' + (p.max ?? '∞') + '.',
    )
  }
  const ids = new Set()
  for (const p of doc.parts) {
    assert(
      validId(p?.id) && !ids.has(p.id),
      'Use unique part IDs with letters, digits, hyphens or underscores.',
    )
    ids.add(p.id)
    assert(okName(p.name) && p.shape?.op, 'A part needs a name and a shape.')
    p.color ??= '#5083a4'
    assert(
      typeof p.color === 'string' && /^#[a-f0-9]{6}$/i.test(p.color),
      'Provide a six-digit hex part color.',
    )
    if (p.finish !== undefined) assert(['metal', 'satin', 'matte'].includes(p.finish), 'Unknown finish.')
    if (p.density !== undefined)
      assert(Number.isFinite(p.density) && p.density > 0, 'Density must be positive.')
    if (p.material !== undefined) assert(okName(p.material), 'Use a material name.')
  }
  assert(json(doc).length < 11500000, 'This project is too large.')
}
function recent(mode, project) {
  run('INSERT OR REPLACE INTO recent VALUES(?,?)', mode, project)
}
function current(mode) {
  return one('SELECT project FROM recent WHERE mode=?', mode)?.project ?? null
}
function list() {
  return all('SELECT project,name,revision,modified FROM projects ORDER BY modified DESC')
}
function rowFor(id, mesh = false) {
  const p = one(
    'SELECT project,revision,name,doc,stats,undo,redo' +
      (mesh ? ',mesh' : '') +
      ' FROM projects WHERE project=?',
    id ?? '',
  )
  assert(p, 'Project not found. Use builds_read list.')
  return p
}
function snapshot(p, rev) {
  const data = one('SELECT doc FROM versions WHERE project=? AND revision=?', p, rev)
  assert(data, 'Revision not found.')
  return parse(data.doc)
}
function who(a, session) {
  const since = Date.now() - ttl
  if (a.workspace)
    return one('SELECT * FROM presence WHERE workspace=? AND session IS ? AND seen>?', a.workspace, session ?? null, since)
  const set = all('SELECT * FROM presence WHERE session IS ? AND seen>? ORDER BY seen DESC', session ?? null, since)
  if (new Set(set.map((r) => r.project + r.selection)).size === 1) return set[0]
}
const summarize = (parts) =>
  parts.map(({ id, bounds, area, volume, indices, meshOnly }) => ({
    id,
    bounds,
    area,
    volume,
    representation: meshOnly ? 'mesh' : 'solid',
    triangles: indices.length / 3,
  }))
const unpack = (p) => parse(inflateSync(p.mesh).toString())
const stale = 'Project changed. Reload the current revision and retry.'
function patch(doc, a) {
  if (a.doc) return structuredClone(a.doc)
  if (a.views !== undefined) doc.views = structuredClone(a.views)
  if (a.name !== undefined) doc.name = a.name
  for (const [id, v] of Object.entries(a.params ?? {})) {
    assert(Object.hasOwn(doc.params, id), 'Unknown parameter ' + id)
    doc.params[id].value = v
  }
  for (const id of a.remove ?? []) {
    assert(
      doc.parts.some((p) => p.id === id),
      'Part no longer exists.',
    )
    doc.parts = doc.parts.filter((p) => p.id !== id)
  }
  for (const p of a.parts ?? []) {
    const i = doc.parts.findIndex((q) => p.id === q.id)
    if (i < 0) doc.parts.push(p)
    else doc.parts[i] = p
  }
  return doc
}
function selected(all, ids) {
  if (!ids?.length) return all
  const found = all.filter((p) => ids.includes(p.id))
  assert(found.length === new Set(ids).size, 'Check selection. Some parts are missing.')
  return found
}
function exportFile(doc, format, data, model) {
  const name = (doc.name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 64) || 'model') + '.' + format
  assert(data?.length, 'Empty export.')
  if (!model) return { name, base64: data.toString('base64') }
  const path = join(home, 'exports')
  mkdirSync(path, { recursive: true })
  const file = join(path, randomUUID().slice(0, 8) + '-' + name)
  writeFileSync(file, data, { flag: 'wx' })
  return { file, format, bytes: data.length }
}
export async function dispatch(a, { source = 'app', session, signal } = {}) {
  signal?.throwIfAborted()
  const model = source === 'model',
    mode = source === 'standalone' ? 'standalone' : 'desktop'
  const { action, workspace, selection = [] } = a
  if (action === 'ping' && !model) return { ok: true }
  if (workspace) assert(validId(workspace), 'Invalid workspace.')
  const owner = !model && workspace ? workspace : Symbol()
  const compute = (request) => evaluate(request, owner, signal)
  if (action === 'cancel') return cancel(owner)
  if (action === 'list') return { projects: list(), active: current(mode) }
  const active = who(a, session)
  let id = a.project
  if (action === 'active') {
    assert(
      active,
      'No unique active 3D workspace. Specify a project from builds_read list or open Form.',
    )
    id = active.project
  }
  if (action === 'presence') {
    assert(!model && workspace, 'Workspace required.')
    if (source === 'app') {
      if (!a.visible || !id) run('DELETE FROM presence WHERE workspace=?', workspace)
      else {
        run('DELETE FROM presence WHERE seen<?', Date.now() - ttl)
        run(
          'INSERT OR REPLACE INTO presence VALUES(?,?,?,?,?)',
          workspace,
          session ?? null,
          id,
          json({
            ids: selection,
            surface: a.surface ?? null,
            feature: a.feature ?? null,
            revision: a.revision,
          }),
          Date.now(),
        )
      }
    }
    return { ok: true }
  }
  const creating = action === 'create' || action === 'import'
  if (creating) id = randomUUID()
  if (action === 'status') {
    const target = source === 'app' && active?.project ? active.project : (id ?? current(mode))
    return {
      project: target,
      revision: target ? one('SELECT revision FROM projects WHERE project=?', target)?.revision : null,
      latest: current(mode),
    }
  }
  if (action === 'view' && !id) {
    id = current(mode)
    if (!id) return { project: null, projects: list(), selection: [], parts: [] }
  }
  function guard() {
    signal?.throwIfAborted()
    if (!creating) {
      assert(one('SELECT revision FROM projects WHERE project=?', id)?.revision === a.revision, stale)
      if (model && workspace)
        assert(
          who(a, session)?.project === id,
          'Workspace expired or changed. Read the current workspace first.',
        )
    }
  }
  const p = creating ? null : rowFor(id, ['view', 'layout', 'export', 'preview'].includes(action))
  const context = active?.project === id ? parse(active.selection) : []
  const sel = Array.isArray(context) ? context : context.ids
  const picked =
    context.revision === p?.revision ? { surface: context.surface, feature: context.feature } : {}
  const info = (r) => ({
    project: id,
    workspace: active?.project === id ? active.workspace : undefined,
    name: r.name,
    revision: r.revision,
    selection: sel,
    stats: parse(r.stats),
    canUndo: parse(r.undo).length > 0,
    canRedo: parse(r.redo).length > 0,
  })
  if (action === 'preview') {
    const doc = parse(p.doc)
    return {
      parts: selected(unpack(p), selection).map((m) => ({
        ...doc.parts.find((part) => part.id === m.id),
        ...m,
      })),
    }
  }
  if (['open', 'active', 'inspect', 'view'].includes(action)) {
    const doc = parse(p.doc)
    if (action === 'view') {
      if (a.project) recent(mode, id)
      let parts = unpack(p)
      // Display cache migration only. Preserve source and revision.
      if (parts.some((m) => !m.surfaces)) {
        parts = (await compute({ doc })).parts
        run(
          'UPDATE projects SET mesh=? WHERE project=? AND revision=?',
          deflateSync(json(parts), { level: 2 }),
          id,
          p.revision,
        )
      }
      return { ...info(p), doc, parts, projects: list() }
    }
    if (model)
      for (const part of doc.parts)
        part.shape = JSON.parse(
          JSON.stringify(part.shape, (key, val) => (key === 'base64' ? '[omitted]' : val)),
        )
    return { ...info(p), ...picked, doc }
  }
  if (action === 'history')
    return {
      versions: all(
        'SELECT revision,description,modified FROM versions WHERE project=? ORDER BY revision DESC LIMIT 100',
        id,
      ),
    }
  if (action === 'check') {
    const doc = parse(p.doc)
    if (!model && a.params) {
      patch(doc, { params: a.params })
      validate(doc)
    }
    const parts = selected(doc.parts, selection)
    if (parts.length < 2) return { revision: p.revision, stats: parse(p.stats), interferences: [] }
    const out = await compute({ doc: { ...doc, parts }, check: true })
    return { revision: p.revision, interferences: out.interferences, stats: parse(p.stats) }
  }
  if (action === 'layout') return { parts: arrange(selected(unpack(p), selection), a.bed) }
  if (action === 'export') {
    guard()
    const doc = parse(p.doc),
      format = a.format
    if (format === 'json') {
      assert(Array.isArray(selection) && !selection.length, 'JSON includes the entire project. Clear the selection to export it.')
      return exportFile(doc, 'json', Buffer.from(JSON.stringify(doc, null, 2)), model)
    }
    assert(doc.parts.length, 'Add a part before exporting.')
    assert(['step', 'stl', '3mf'].includes(format), 'Choose STEP, STL, 3MF or JSON.')
    let data
    if (format === '3mf') {
      const parts = selected(unpack(p), selection).map((m) => ({
        ...doc.parts.find((p) => p.id === m.id),
        ...m,
      }))
      data = threeMF(a.bed ? arrange(parts, a.bed) : parts)
    } else {
      const out = await compute({ doc, format, selection })
      data = Buffer.from(out.base64, 'base64')
    }
    guard()
    return exportFile(doc, format, data, model)
  }
  assert(creating || ['edit', 'restore', 'undo', 'redo'].includes(action), 'Unknown operation.')
  guard()
  const undo = p ? parse(p.undo) : [],
    redo = p ? parse(p.redo) : [],
    revision = (p?.revision ?? 0) + 1
  let doc, description
  if (creating) {
    doc =
      a.action === 'import' && a.importMesh
        ? (await compute({ importMesh: a.importMesh })).doc
        : structuredClone(a.doc)
    description = action === 'import' ? 'Imported' : 'Created'
  } else if (action === 'undo' || action === 'redo') {
    const stack = action === 'undo' ? undo : redo
    assert(stack.length, 'No further ' + action + ' available.')
    const from = stack.pop()
    doc = snapshot(id, from)
    ;(action === 'undo' ? redo : undo).push(p.revision)
    description = (action === 'undo' ? 'Undo to v' : 'Redo to v') + from
  } else {
    undo.push(p.revision)
    redo.length = 0
    doc = action === 'restore' ? snapshot(id, a.target) : patch(parse(p.doc), a)
    const names = Object.keys(a.params ?? {}).join(', ')
    description =
      action === 'restore'
        ? 'Restored v' + a.target
        : names
          ? 'Edited ' + names
          : a.name
            ? 'Renamed'
            : 'Edited parts'
  }
  if (model && p && Array.isArray(doc?.parts)) {
    const originals = parse(p.doc).parts
    for (const part of doc.parts) {
      if (part?.shape?.base64 === '[omitted]') {
        const original = originals.find((o) => o.id === part.id)
        assert(
          original?.shape?.op === part.shape.op && original.shape.base64,
          'Keep the original imported part ID.',
        )
        part.shape.base64 = original.shape.base64
      }
    }
  }
  validate(doc)
  // Analysis tabs and their inputs are independent of the solid document.
  // Reuse the last validated mesh only for an identical set of geometry inputs.
  const previous = p && parse(p.doc)
  if (action === 'edit' && previous && (doc.workshop || doc.steps?.length)) {
    const changed = json(previous.parts) !== json(doc.parts) || json(previous.params) !== json(doc.params)
    if (changed && json(doc.workshop) === json(previous.workshop) && json(doc.steps) === json(previous.steps))
      doc.reviewNeeded = true
    else if (json(doc.workshop) !== json(previous.workshop) || json(doc.steps) !== json(previous.steps))
      delete doc.reviewNeeded
  }
  const unchanged =
    previous &&
    a.views !== undefined &&
    json(previous.parts) === json(doc.parts) &&
    json(previous.params) === json(doc.params)
  let cached
  if (unchanged) {
    cached = one('SELECT mesh FROM projects WHERE project=? AND revision=?', id, p.revision)
    assert(cached, stale)
    description = 'Updated views'
  }
  const parts = cached ? unpack(cached) : (await compute({ doc })).parts
  assert(
    parts?.length === doc.parts.length &&
      parts.every((m, i) => m.id === doc.parts[i].id && m.volume > 0 && m.indices?.length),
    'Worker did not return all requested solids.',
  )
  const stats = summarize(parts),
    mesh = cached?.mesh ?? deflateSync(json(parts), { level: 2 }),
    now = Date.now()
  return atomic(() => {
    guard()
    run(
      'INSERT OR REPLACE INTO projects VALUES(?,?,?,?,?,?,?,?,?)',
      id,
      revision,
      doc.name,
      json(doc),
      json(stats),
      mesh,
      json(undo),
      json(redo),
      now,
    )
    run('INSERT INTO versions VALUES(?,?,?,?,?)', id, revision, json(doc), description, now)
    if (creating) {
      recent(mode, id)
      if (model) {
        const target = who(a, session)
        if (target)
          run("UPDATE presence SET project=?,selection='[]' WHERE workspace=?", id, target.workspace)
      }
    }
    const response = {
      project: id,
      revision,
      name: doc.name,
      selection: sel.filter((key) => doc.parts.some((p) => p.id === key)),
      stats,
      canUndo: !!undo.length,
      canRedo: !!redo.length,
    }
    return model ? response : { ...response, doc, parts, projects: list() }
  })
}
