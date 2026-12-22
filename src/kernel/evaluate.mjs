import * as cad from 'replicad'
import init from 'replicad-opencascadejs'
import { compiler } from './shapes.mjs'
import { transformMesh } from './mesh.mjs'

let ready

// Use adaptive integration on the analytic surfaces, never the display mesh.
function measure(oc, shape, kind) {
  const props = new oc.GProp_GProps()
  try {
    if (kind === 'volume') oc.BRepGProp.VolumeProperties(shape.wrapped, props, 1e-8, true, false)
    else oc.BRepGProp.SurfaceProperties(shape.wrapped, props, 1e-8, false)
    return props.Mass()
  } finally {
    props.delete()
  }
}
function validate(oc, shape) {
  const analyzer = new oc.BRepCheck_Analyzer(shape.wrapped, true, false, false)
  try {
    if (!analyzer.IsValid())
      throw Error('Open Cascade rejected the solid. Check touching faces, radius and dimensions.')
  } finally {
    analyzer.delete()
  }
}

// Translate transient OCCT face handles into stable data for this revision's
// triangle ranges. The axis point is the point nearest the world origin.
function surface(oc, face) {
  const type = face.geomType
  if (type !== 'CYLINDRE') return { type: type.toLowerCase() }
  const adapter = new oc.BRepAdaptor_Surface(face.wrapped, true)
  const cylinder = adapter.Cylinder(),
    axis = cylinder.Axis()
  const direction = axis.Direction(),
    loc = axis.Location()
  const vector = (p) => [p.X(), p.Y(), p.Z()]
  try {
    const d = vector(direction),
      p = vector(loc)
    const t = p.reduce((s, x, i) => s + x * d[i], 0)
    return {
      type: 'cylinder',
      diameter: cylinder.Radius() * 2,
      axis: d,
      axisPoint: p.map((x, i) => x - t * d[i]),
    }
  } finally {
    for (const x of [loc, direction, axis, cylinder, adapter]) x.delete()
  }
}
function analyze(oc, shape, id, options) {
  validate(oc, shape)
  const bounds = shape.boundingBox.bounds
  const volume = measure(oc, shape, 'volume'),
    area = measure(oc, shape, 'area')
  if (!(volume > 0 && area > 0) || ![volume, area, ...bounds.flat()].every(Number.isFinite))
    throw Error('Solid has invalid extent, area or volume')
  const { vertices: positions, normals, triangles, faceGroups } = shape.mesh(options)
  const { lines: edges } = shape.meshEdges(options)
  if (
    positions.length !== normals.length ||
    !triangles.length ||
    ![positions, normals, edges].every((a) => a.every(Number.isFinite))
  )
    throw Error('Invalid surface triangulation')

  // Coincident vertices at face seams and poles can differ by floating-point noise.
  for (let i = 0; i < positions.length; i++) positions[i] = Math.fround(Math.round(positions[i] * 1e7) / 1e7)
  const indices = [],
    surfaces = []
  const faceById = new Map(shape.faces.map((face) => [face.hashCode, face]))
  for (const group of faceGroups) {
    const start = indices.length
    for (let i = group.start; i < group.start + group.count; i += 3) {
      const [a, b, c] = triangles.slice(i, i + 3)
      if (normal(positions, a, b, c)) indices.push(a, b, c)
    }
    const face = faceById.get(group.faceId)
    if (face && indices.length > start)
      surfaces.push({ start, count: indices.length - start, ...surface(oc, face) })
  }
  if (!indices.length) throw Error('No printable triangles')
  return {
    id,
    volume,
    area,
    bounds,
    solids: shape.solids.length,
    positions,
    normals,
    indices,
    surfaces,
    edges,
  }
}

function normal(p, a, b, c) {
  a *= 3
  b *= 3
  c *= 3
  const x = p[b] - p[a],
    y = p[b + 1] - p[a + 1],
    z = p[b + 2] - p[a + 2]
  const u = p[c] - p[a],
    v = p[c + 1] - p[a + 1],
    w = p[c + 2] - p[a + 2]
  const n = [y * w - z * v, z * u - x * w, x * v - y * u]
  const length = Math.hypot(...n)
  return length > 1e-12 ? n.map((x) => x / length) : null
}

// Weld exactly matching float32 coordinates for the check only. Normals
// must stay split at hard corners in the original display buffer.
function validateMesh({ id, positions, indices }) {
  const vertices = new Map(),
    edges = new Set()
  const ids = []
  for (let j = 0; j < positions.length; j += 3) {
    const key = positions.slice(j, j + 3).join(',')
    if (!vertices.has(key)) vertices.set(key, vertices.size)
    ids.push(vertices.get(key))
  }
  const n = vertices.size
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = ids[indices[i + k]],
        b = ids[indices[i + ((k + 1) % 3)]]
      const key = a * n + b
      if (edges.has(key))
        throw Error(id + ' has a duplicate STL edge. Separate touching solids or export STEP.')
      edges.add(key)
    }
  }
  for (const key of edges)
    if (!edges.has((key % n) * n + Math.floor(key / n)))
      throw Error(id + ' has an open STL seam. Check small features or export STEP.')
}

function binarySTL(parts) {
  const count = parts.reduce((n, p) => n + p.indices.length / 3, 0)
  const out = Buffer.alloc(84 + 50 * count)
  out.write('Form | millimeters')
  out.writeUInt32LE(count, 80)
  let offset = 84
  for (const part of parts) {
    validateMesh(part)
    const { positions: p, indices } = part
    for (let i = 0; i < indices.length; i += 3) {
      const tri = indices.slice(i, i + 3)
      for (const n of normal(p, ...tri)) offset = out.writeFloatLE(n, offset)
      for (const index of tri) for (let j = 0; j < 3; j++) offset = out.writeFloatLE(p[index * 3 + j], offset)
      offset += 2
    }
  }
  return out
}

function overlaps(oc, items) {
  if (items.length > 12) throw Error('Select at most 12 parts for an interference check')
  const hits = []
  for (const [i, a] of items.entries()) {
    for (const b of items.slice(i + 1)) {
      const A = a.mesh.bounds,
        B = b.mesh.bounds
      if (A[0].some((x, k) => x >= B[1][k] || B[0][k] >= A[1][k])) continue
      const common = a.shape.intersect(b.shape)
      if (!common.solids.length) continue
      validate(oc, common)
      const volume = measure(oc, common, 'volume')
      if (!Number.isFinite(volume)) throw Error('Cannot measure interference')
      if (volume > 1e-7) hits.push({ a: a.id, b: b.id, volume })
    }
  }
  return hits
}

export async function evaluate({ doc, format, selection, check }) {
  if (!Array.isArray(doc?.parts) || doc.parts.length > 64) throw Error('Expected up to 64 parts')
  if (format && !['stl', 'step'].includes(format)) throw Error('Unknown export format')
  const ids = new Set(doc.parts.map((p) => p.id))
  if (ids.size !== doc.parts.length) throw Error('Duplicate part ID')
  if (selection && (!Array.isArray(selection) || selection.some((id) => !ids.has(id))))
    throw Error('Unknown part selection')
  const wanted = (p) => !selection?.length || selection.includes(p.id)
  const oc = await (ready ??= init({ print: () => {}, printErr: () => {} }))
  cad.setOC(oc)
  const make = compiler(doc.params)
  const items = []
  const options =
    format === 'stl'
      ? { tolerance: 0.01, angularTolerance: 0.12 }
      : { tolerance: 0.05, angularTolerance: 0.24 }
  let triangles = 0
  for (const part of doc.parts) {
    if (format && !wanted(part)) continue
    try {
      const meshOnly = part.shape?.op === 'mesh'
      if (meshOnly && (check || format === 'step'))
        throw Error(
          'Select only CAD solids for STEP or solid interference checks. Use STL or 3MF for imported meshes.',
        )
      const shape = meshOnly ? null : await make(part)
      const mesh = meshOnly ? transformMesh(part, doc.params) : analyze(oc, shape, part.id, options)
      if (meshOnly) validateMesh(mesh)
      triangles += mesh.indices.length / 3
      if (triangles > 250000) throw Error('Model exceeds 250,000 triangles')
      items.push({
        id: part.id,
        name: part.name,
        color: part.color,
        shape,
        mesh,
      })
    } catch (e) {
      throw Error(
        (part.name || part.id) +
          ': ' +
          (e?.message || 'Could not build this solid. Check the shape dimensions.'),
      )
    }
  }
  const parts = items.map((i) => i.mesh)
  const output = { parts }
  if (check) output.interferences = overlaps(oc, items.filter(wanted))
  if (format && !parts.length) throw Error('Nothing to export')
  if (format === 'step') {
    const file = cad.exportSTEP(items, { unit: 'MM', modelUnit: 'MM' })
    output.base64 = Buffer.from(await file.arrayBuffer()).toString('base64')
  }
  if (format === 'stl') output.base64 = binarySTL(parts).toString('base64')
  return output
}
