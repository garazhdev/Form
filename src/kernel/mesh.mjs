import { unzipSync, strFromU8 } from 'fflate'
import { SaxesParser } from 'saxes'
import { numbers } from './numbers.mjs'
import { Euler, Matrix4, Vector3 } from 'three'

const requireValue = (ok, message) => {
  if (!ok) throw Error(message)
}
const maxTriangles = 85000
function packed(points) {
  requireValue(
    points.length > 0 && points.length % 9 === 0 && points.length <= 9 * maxTriangles,
    'Expected a triangular mesh with at most 85,000 triangles.',
  )
  const bytes = Buffer.alloc(points.length * 4)
  for (let i = 0; i < points.length; i++) {
    requireValue(Number.isFinite(points[i]) && Math.abs(points[i]) <= 1e6, 'Mesh coordinate out of range.')
    bytes.writeFloatLE(points[i], i * 4)
  }
  return { op: 'mesh', base64: bytes.toString('base64') }
}
function readStl(data) {
  const points = []
  const n = data.length >= 84 ? data.readUInt32LE(80) : 0
  if (data.length === 84 + 50 * n) {
    requireValue(n <= maxTriangles, 'Simplify STL to at most 85,000 triangles.')
    for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) points.push(data.readFloatLE(96 + 50 * i + 4 * j))
  } else {
    const text = data.toString()
    requireValue(/^\s*solid\b/i.test(text), 'Expected binary or ASCII STL.')
    for (const m of text.matchAll(/^\s*vertex\s+(\S+)\s+(\S+)\s+(\S+)/gim)) {
      points.push(+m[1], +m[2], +m[3])
      requireValue(points.length <= maxTriangles * 9, 'Too many triangles.')
    }
  }
  return points
}
function readObj(data) {
  const points = [],
    vertices = []
  for (const row of data.toString().split(/\r?\n/)) {
    const [type, ...fields] = row.split('#')[0].trim().split(/\s+/)
    if (type === 'v') vertices.push(fields.slice(0, 3).map(Number))
    if (type !== 'f') continue
    requireValue(fields.length === 3, 'Triangulate OBJ faces before import.')
    for (const token of fields) {
      const i = Number(token.split('/')[0]),
        v = vertices[i < 0 ? vertices.length + i : i - 1]
      requireValue(v?.length === 3, 'Unknown OBJ vertex.')
      points.push(...v)
    }
    requireValue(points.length <= maxTriangles * 9, 'Too many OBJ triangles.')
  }
  return points
}
function read3mf(data) {
  let found = false
  const entries = unzipSync(data, {
    filter: (entry) => {
      if (!/^3D\/3dmodel\.model$/i.test(entry.name)) return false
      requireValue(!found, 'Expected only one 3MF model entry.')
      found = true
      requireValue(entry.originalSize <= 16 * 1024 * 1024, '3MF model XML exceeds 16 MiB.')
      return true
    },
  })
  const model = Object.values(entries)[0]
  requireValue(model, 'Expected a 3D/3dmodel.model entry.')
  const objects = new Map(),
    build = [],
    colors = new Map()
  let current,
    bases,
    scale = 1,
    total = 0,
    vertices = 0
  const parser = new SaxesParser({ xmlns: false })
  parser.on('doctype', () => {
    throw Error('Document types are not supported.')
  })
  parser.on('opentag', ({ name, attributes: a }) => {
    if (name === 'model') {
      scale = { millimeter: 1, centimeter: 10, meter: 1000, inch: 25.4, foot: 304.8, micron: 0.001 }[
        a.unit || 'millimeter'
      ]
      requireValue(Number.isFinite(scale), 'Unknown 3MF units.')
    }
    if (name === 'basematerials') {
      bases = []
      colors.set(a.id, bases)
    }
    if (name === 'base' && bases) bases.push(a.displaycolor?.slice(0, 7))
    if (name === 'object') {
      requireValue(objects.size < 256 && !objects.has(a.id), 'Invalid number of objects or duplicate ID.')
      current = { ...a, points: [], triangles: [] }
      objects.set(a.id, current)
    }
    if (name === 'component')
      throw Error('Flatten 3MF component references to individual mesh objects first.')
    if (name === 'vertex') {
      requireValue(++vertices < 300000, '3MF vertex limit exceeded.')
      current.points.push([+a.x, +a.y, +a.z])
    }
    if (name === 'triangle') {
      requireValue(++total <= maxTriangles, 'Too many 3MF triangles.')
      current.triangles.push(+a.v1, +a.v2, +a.v3)
    }
    if (name === 'item') {
      requireValue(build.length < 64, 'Expected at most 64 print items.')
      build.push(a)
    }
  })
  parser.write(strFromU8(model)).close()
  requireValue(build.length > 0 && build.length <= 64, 'Expected 1 to 64 print items.')
  total = 0
  return build.map((item) => {
    const obj = objects.get(item.objectid)
    requireValue(obj, 'Missing 3MF mesh.')
    total += obj.triangles.length / 3
    requireValue(total <= maxTriangles, 'Too many instanced triangles.')
    const t = item.transform?.trim().split(/\s+/).map(Number) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
    requireValue(t.length === 12 && t.every(Number.isFinite), 'Invalid 3MF item transform.')
    const points = []
    for (const idx of obj.triangles) {
      const v = obj.points[idx]
      requireValue(v, 'Missing 3MF mesh vertex.')
      for (let k = 0; k < 3; k++)
        points.push(scale * (v[0] * t[k] + v[1] * t[k + 3] + v[2] * t[k + 6] + t[k + 9]))
    }
    return { name: obj.name, color: colors.get(obj.pid)?.[obj.pindex], shape: packed(points) }
  })
}
export function importMesh({ name, type, base64 }) {
  const data = Buffer.from(base64, 'base64')
  requireValue(data.length <= 8 * 1024 * 1024, 'Mesh file exceeds 8 MiB.')
  requireValue(['stl', 'obj', '3mf'].includes(type), 'Unsupported mesh format.')
  const items =
    type === '3mf' ? read3mf(data) : [{ name, shape: packed(type === 'obj' ? readObj(data) : readStl(data)) }]
  return {
    name,
    version: 1,
    params: {},
    parts: items.map((item, i) => ({
      id: 'mesh_' + (i + 1),
      name: item.name || 'Print part ' + (i + 1),
      color: /^#[0-9A-F]{6}$/i.test(item.color) ? item.color : '#5589aa',
      shape: item.shape,
    })),
  }
}
export function transformMesh(part, params) {
  const num = numbers(params)
  const tuple = (arr) => {
    requireValue(Array.isArray(arr) && arr.length === 3, 'Expected 3 coordinates.')
    return arr.map(num)
  }
  const r = tuple(part.rotate ?? [0, 0, 0]).map((x) => (x * Math.PI) / 180)
  const matrix = new Matrix4()
    .makeRotationFromEuler(new Euler(...r, 'ZYX'))
    .setPosition(...tuple(part.move ?? [0, 0, 0]))
  const data = Buffer.from(part.shape.base64, 'base64')
  requireValue(
    data.length && data.length % 36 === 0 && data.length <= 36 * maxTriangles,
    'Invalid mesh data.',
  )
  const positions = [],
    indices = [],
    normals = [],
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  let volume = 0,
    area = 0
  const read = (i) => new Vector3(...[0, 4, 8].map((k) => data.readFloatLE(i + k))).applyMatrix4(matrix)
  for (let i = 0; i < data.length; i += 36) {
    const a = read(i),
      b = read(i + 12),
      c = read(i + 24)
    const n = b.clone().sub(a).cross(c.clone().sub(a)),
      len = n.length()
    requireValue(Number.isFinite(len) && len > 1e-12, 'Invalid or degenerate mesh triangle.')
    area += len / 2
    volume += a.dot(n) / 6
    n.divideScalar(len)
    for (const v of [a, b, c]) {
      const pt = v.toArray()
      for (let k = 0; k < 3; k++) {
        requireValue(Math.abs(pt[k]) <= 2e6, 'Mesh coordinate out of range.')
        lo[k] = Math.min(lo[k], pt[k])
        hi[k] = Math.max(hi[k], pt[k])
      }
      positions.push(...pt)
      normals.push(...n.toArray())
      indices.push(indices.length)
    }
  }
  requireValue(volume > 0, 'Mesh winding must be outward with positive volume.')
  return {
    id: part.id,
    meshOnly: true,
    positions,
    indices,
    normals,
    area,
    volume,
    bounds: [lo, hi],
    surfaces: [],
    edges: [],
  }
}
