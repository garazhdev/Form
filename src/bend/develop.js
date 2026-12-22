import * as T from 'three'

const cache = new WeakMap()
const abs = Math.abs

// Group planar triangles by coordinate. The two large outside faces and
// matching inside faces identify the stock thickness and direction of bend.
function planes(part, lo, eps) {
  const groups = [new Map(), new Map(), new Map()]
  const { positions: p, indices: ix } = part
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3,
      b = ix[i + 1] * 3,
      c = ix[i + 2] * 3
    for (let n = 0; n < 3; n++) {
      const at = p[a + n]
      if (abs(at - p[b + n]) > eps || abs(at - p[c + n]) > eps) continue
      const j = (n + 1) % 3,
        k = (n + 2) % 3
      const area =
        abs((p[b + j] - p[a + j]) * (p[c + k] - p[a + k]) - (p[c + j] - p[a + j]) * (p[b + k] - p[a + k])) / 2
      if (area < eps * eps) continue
      const key = Math.round((at - lo[n]) / eps)
      let plane = groups[n].get(key)
      if (!plane) {
        plane = { axis: n, at, area: 0, faces: [] }
        groups[n].set(key, plane)
      }
      plane.area += area
      plane.faces.push(a, b, c)
      break
    }
  }
  return groups.map((g) => [...g.values()].sort((a, b) => b.area - a.area))
}

function loopsOf(faces, to2d, eps) {
  const edges = new Map(),
    points = new Map()
  const key = (i) => {
    const p = to2d(i)
    const id = Math.round(p.x / eps) + ',' + Math.round(p.y / eps)
    points.set(id, p)
    return id
  }
  for (let i = 0; i < faces.length; i += 3) {
    const ids = [key(faces[i]), key(faces[i + 1]), key(faces[i + 2])]
    for (let n = 0; n < 3; n++) {
      const a = ids[n],
        b = ids[(n + 1) % 3],
        id = a < b ? a + '|' + b : b + '|' + a
      if (a !== b && !edges.delete(id)) edges.set(id, [a, b])
    }
  }
  const next = new Map(edges.values())
  if (next.size !== edges.size || next.size > 12000) return []
  const loops = []
  while (next.size) {
    const start = next.keys().next().value
    const loop = []
    let here = start
    while (next.has(here)) {
      loop.push(points.get(here))
      const old = here
      here = next.get(here)
      next.delete(old)
    }
    if (here !== start || loop.length < 3) return []
    loops.push(loop)
  }
  return loops.sort((a, b) => abs(T.ShapeUtils.area(b)) - abs(T.ShapeUtils.area(a)))
}

// Open each outside contour at the straight bend tangent, keeping the
// original tessellation of free edges, slots, rounded corners and bores.
function flange(plane, to2d, eps, width) {
  const [outer, ...holes] = loopsOf(plane.faces, to2d, eps)
  if (!outer) return null
  const radius = Math.min(...outer.map((p) => p.x))
  const seam = (p) => abs(p.x - radius) < eps * 4
  const from = outer.findIndex((p, i) => seam(p) && !seam(outer[(i + 1) % outer.length]))
  if (from < 0) return null
  const line = [outer[from]]
  for (let k = 1; k < outer.length; k++) {
    const p = outer[(from + k) % outer.length]
    line.push(p)
    if (seam(p)) break
  }
  if (!seam(line.at(-1)) || abs(line[0].y - line.at(-1).y) < width * 0.7) return null
  if (line[0].y > line.at(-1).y) line.reverse()
  return { line, holes, radius }
}

export function extrude(outline, holes, t) {
  const shape = new T.Shape(outline)
  for (const loop of holes) shape.holes.push(new T.Path(loop))
  const geo = new T.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false })
  geo.translate(0, 0, -t / 2)
  return geo
}

function detect(part) {
  const p = part.positions
  if (!p?.length || !part.indices?.length || part.indices.length > 750000 || !part.bounds) return null
  const [lo, hi] = part.bounds
  const lengths = hi.map((x, k) => x - lo[k])
  const eps = Math.max(...lengths) * 0.00001
  if (Math.min(...lengths) <= eps) return null
  const groups = planes(part, lo, eps)
  const candidates = groups.map((list, axis) => {
    const size = lengths[(axis + 1) % 3] * lengths[(axis + 2) % 3]
    const outside = list.find((a) => abs(a.at - lo[axis]) < eps || abs(a.at - hi[axis]) < eps)
    if (!outside || outside.area < size * 0.35) return null
    const sign = abs(outside.at - lo[axis]) < eps ? 1 : -1
    const inside = list.find((a) => a !== outside && a.area > size * 0.27)
    if (!inside) return null
    const t = sign * (inside.at - outside.at)
    if (t < eps * 10 || t > Math.min(...lengths) * 0.25) return null
    return { ...outside, sign, t, along: (i) => sign * (p[i + axis] - outside.at) }
  })
  // Prefer a horizontal foot and a vertical flange when the pose allows it.
  for (const [z, y] of [
    [2, 1],
    [2, 0],
    [1, 0],
  ]) {
    const up = candidates[z],
      front = candidates[y]
    if (!up || !front || abs(up.t - front.t) > eps * 6) continue
    const x = 3 - z - y,
      W = lengths[x],
      D = lengths[y],
      H = lengths[z],
      t = (up.t + front.t) / 2
    const sign = up.sign * front.sign * ((y + 1) % 3 === z ? 1 : -1)
    const across = (i) => sign * (p[i + x] - (lo[x] + hi[x]) / 2)
    const foot = flange(up, (i) => new T.Vector2(front.along(i), across(i)), eps, W)
    const back = flange(front, (i) => new T.Vector2(up.along(i), across(i)), eps, W)
    if (!foot || !back || abs(foot.radius - back.radius) > eps * 8) continue
    const radius = Math.max(t, foot.radius, back.radius)
    if (radius > Math.min(D, H) * 0.45) continue
    // Exclude channel sections, gussets and extra bodies beyond the knee.
    let valid = true
    for (let i = 0; i < p.length; i += 3) {
      const u = front.along(i),
        v = up.along(i)
      if (Math.min(u, v) > t + eps * 4 && Math.max(u, v) > radius + eps * 4) {
        valid = false
        break
      }
    }
    if (!valid) continue
    // Nominal mid-thickness neutral line. This preview deliberately makes
    // no tooling, alloy, springback or bend-deduction assumptions.
    const arc = ((radius - t / 2) * Math.PI) / 2
    function wing(a, s) {
      const convert = (point) => new T.Vector2(s * Math.max(0, point.x - radius), point.y)
      const line = a.line.map(convert)
      // A union of two rounded boxes may have extra corner arcs where the
      // two flanges overlap. Replace only the inboard arcs at the fold.
      const reach = Math.min(W * 0.15, Math.min(H, D) * 0.18)
      const first = line.findIndex((p) => p.y <= -W / 2 + eps * 5)
      const last = line.findLastIndex((p) => p.y >= W / 2 - eps * 5)
      if (first > 0 && last > first && abs(line[first].x) < reach && abs(line[last].x) < reach) {
        line.splice(last + 1)
        line.splice(0, first)
        line[0].x = 0
        line.at(-1).x = 0
      }
      return { line, holes: a.holes.map((loop) => loop.map(convert)), s }
    }
    const wings = [wing(foot, -1), wing(back, 1)]
    if (wings.some((w) => w.holes.some((loop) => loop.some((v) => abs(v.x) < eps)))) continue
    const end = (w) => w.line.map((v) => new T.Vector2(v.x + (w.s * arc) / 2, v.y))
    const outline = [...end(wings[0]), ...end(wings[1]).reverse()]
    const holes = wings.flatMap((w) =>
      w.holes.map((loop) => loop.map((v) => new T.Vector2(v.x + (w.s * arc) / 2, v.y))),
    )
    const flat = extrude(outline, holes, t)
    flat.center()
    flat.computeBoundingBox()
    const bounds = [flat.boundingBox.min.toArray(), flat.boundingBox.max.toArray()]
    const positions = Array.from(flat.attributes.position.array),
      normals = Array.from(flat.attributes.normal.array)
    const indices = Array.from({ length: positions.length / 3 }, (_, i) => i)
    flat.dispose()
    const blank = {
      id: part.id,
      name: part.name,
      color: part.color,
      material: part.material,
      positions,
      normals,
      indices,
      bounds,
    }
    // Retain all original triangles for the post-bend inspection pose.
    const final = new Float32Array(p.length)
    for (let i = 0; i < p.length; i += 3) {
      final[i] = -across(i)
      final[i + 1] = D / 2 - front.along(i)
      final[i + 2] = up.along(i)
    }
    return { blank, W, D, H, t, radius, arc, wings, final, axis: x }
  }
  return null
}

export function prepareBend(part) {
  if (!part?.positions) return null
  if (cache.has(part.positions)) return cache.get(part.positions)
  const result = detect(part)
  cache.set(part.positions, result)
  return result
}
