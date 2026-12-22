import * as T from 'three'
import { add, box, group } from './machine.js'
import { finish } from './materials.js'

const tau = 2 * Math.PI
export const clip = (t) => Math.min(1, Math.max(0, t))
export const ease = (t) => clip(t) ** 2 * (3 - 2 * clip(t))

// Trace unpaired triangle edges on the upper plane. Work from the evaluated
// mesh so expressions, placement and imported plates all use their real sizes.
function outlines(p, indices, z) {
  const edges = new Map(),
    coords = new Map()
  const key = (i) => {
    const v = new T.Vector2(p[i * 3], p[i * 3 + 1])
    const k = v.x.toFixed(4) + ',' + v.y.toFixed(4)
    coords.set(k, v)
    return k
  }
  for (let j = 0; j < indices.length; j += 3) {
    const a = indices[j],
      b = indices[j + 1],
      c = indices[j + 2]
    if ([a, b, c].some((i) => Math.abs(p[i * 3 + 2] - z) > 0.002)) continue
    const ids = [key(a), key(b), key(c)]
    for (let i = 0; i < 3; i++) {
      const u = ids[i],
        v = ids[(i + 1) % 3],
        k = u < v ? u + ' ' + v : v + ' ' + u
      if (!edges.delete(k)) edges.set(k, [u, v])
    }
  }
  const next = new Map(edges.values()),
    loops = []
  while (next.size) {
    const start = next.keys().next().value,
      loop = []
    let id = start
    while (next.has(id)) {
      loop.push(coords.get(id))
      const prev = id
      id = next.get(id)
      next.delete(prev)
    }
    if (id === start && loop.length > 2) loops.push(loop)
  }
  return loops.sort((a, b) => Math.abs(T.ShapeUtils.area(b)) - Math.abs(T.ShapeUtils.area(a)))
}

export function stock(world, m, part) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(part.positions, 3))
  g.setIndex(Array.from(part.indices))
  if (part.normals?.length === part.positions.length)
    g.setAttribute('normal', new T.Float32BufferAttribute(part.normals, 3))
  else g.computeVertexNormals()
  g.center()
  const dim = g.boundingBox.getSize(new T.Vector3())
  const scale = 120 / Math.max(dim.x, dim.y * 1.48, 0.001)
  const [W, D, H] = dim.multiplyScalar(scale).toArray()
  g.scale(scale, scale, scale)
  const [outer, ...inner] = outlines(g.attributes.position.array, part.indices, H / 2)
  const holder = group(world),
    plate = add(holder, g, m.alloy)
  m.alloy.uniforms.halfHeight.value = H / 2
  const ringMat = finish(0xaeb0b4, 'brush', 0.48, 'edge')
  const rawMat = finish(0x999ba1, 'brush', 0.42, 'surface')
  const face = box(holder, rawMat, W + 4, D + 3, 1.4, 0, 0, H / 2 + 0.7)
  const stockShape = new T.Shape(
    outer ??
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([x, y]) => new T.Vector2((x * W) / 2, (y * D) / 2)),
  )
  for (const loop of inner) stockShape.holes.push(new T.Path(loop))
  const reverseMat = finish(0x999ba1, 'brush', 0.42, 'surface')
  const reverse = add(
    plate,
    new T.ExtrudeGeometry(stockShape, { depth: 1.1, bevelEnabled: false }),
    reverseMat,
    0,
    0,
    -H / 2 - 1.1,
  )
  let rim
  if (outer) {
    const sq = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => new T.Vector2(x * (W / 2 + 2), y * (D / 2 + 1.5)))
    const ring = new T.Shape(sq)
    ring.holes.push(new T.Path(outer))
    rim = add(holder, new T.ExtrudeGeometry(ring, { depth: H, bevelEnabled: false }), ringMat, 0, 0, -H / 2)
  }
  const plugs = inner
    .slice(0, 32)
    .map((loop) => {
      const center = new T.Box2().setFromPoints(loop).getCenter(new T.Vector2())
      const r = loop.reduce((sum, p) => sum + p.distanceTo(center), 0) / loop.length
      const shape = new T.Shape(loop)
      const plug = add(
        holder,
        new T.ExtrudeGeometry(shape, { depth: H, bevelEnabled: false }),
        m.alloy,
        0,
        0,
        -H / 2,
      )
      return { center, r, plug }
    })
    .sort((a, b) => b.r - a.r)
  // Clockwise profile travel along the long sides and around the four corners.
  const a = W / 2 + 5.6,
    b = D / 2 + 5.6
  const path = new T.CurvePath()
  const v = (x, y) => new T.Vector2(x, y)
  const r = Math.min(10, a * 0.35, b * 0.35)
  const start = Math.atan2(b, a - r)
  const corners = [
    [a, b],
    [a, -b],
    [-a, -b],
    [-a, b],
  ]
  for (let i = 0; i < 4; i++) {
    const [x, y] = corners[i],
      [nx, ny] = corners[(i + 1) % 4]
    const here = v(x, y),
      there = v(nx, ny),
      forward = there.clone().sub(here).normalize().multiplyScalar(r)
    const back = here
      .clone()
      .sub(v(...corners[(i + 3) % 4]))
      .normalize()
      .multiplyScalar(r)
    path.add(new T.QuadraticBezierCurve(here.clone().sub(back), here, here.clone().add(forward)))
    path.add(new T.LineCurve(here.clone().add(forward), there.clone().sub(forward)))
  }
  const rows = Math.ceil((D + 4) / 23),
    pitch = (D + 4) / rows
  function pose(t) {
    const out = { x: 0, y: 0, z: H / 2, cut: false, tool: 0 }
    if (t < 0.22 || t >= 0.67) {
      const local = t < 0.22 ? t / 0.22 : (t - 0.67) / 0.19
      const u = clip((local - 0.07) / 0.855) * rows,
        i = Math.min(rows - 1, Math.floor(u)),
        reverse = i % 2 !== 0
      const step = u - i,
        run = clip(step / 0.91)
      out.x = (W / 2 + 17) * (1 - run * 2) * (reverse ? -1 : 1)
      out.y = (D + 4) / 2 - pitch * (i + 0.5 + (i < rows - 1 ? ease((step - 0.91) / 0.09) : 0))
      out.row = i
      out.reverse = reverse
      out.z += (t < 0.22 ? 6 : 68) * (1 - ease(local / 0.07)) + 50 * ease((local - 0.91) / 0.075)
      out.cut = local < 0.92 && local > 0.065 && Math.abs(out.x) < W / 2 + 14
      if (t < 0.22) {
        const move = ease((local - 0.932) / 0.068)
        out.x += (a - r - out.x) * move
        out.y += (b - out.y) * move
      }
    } else if (t < 0.41) {
      const u = (t - 0.22) / 0.19,
        f = clip((u - 0.08) / 0.84)
      const p = path.getPoint(f)
      out.x = p.x
      out.y = p.y
      out.tool = 6.35
      out.z = -H / 2 + (H + 50) * (1 - ease(u / 0.08) + ease((u - 0.92) / 0.07))
      if (u > 0.92) {
        const next = plugs[0]?.center ?? v(0, 0),
          move = ease((u - 0.921) / 0.079)
        out.x += (next.x - out.x) * move
        out.y += (next.y - out.y) * move
      }
      out.cut = u > 0.06 && u < 0.94
      out.phase = f === 1 ? tau : f === 0 ? 0 : (start - Math.atan2(p.y, p.x) + tau) % tau
    } else if (plugs.length && t < 0.635) {
      const u = ((t - 0.41) / 0.225) * plugs.length,
        i = Math.min(plugs.length - 1, Math.floor(u))
      const { center, r } = plugs[i],
        f = u - i
      out.tool = Math.min(r, 4.4)
      const angle = clip((f - 0.24) / 0.51) * tau
      const travel = (r - out.tool) * clip((f - 0.1) / 0.19)
      out.x = center.x + Math.cos(angle) * travel
      out.y = center.y + Math.sin(angle) * travel
      out.cut = f > 0.15 && f < 0.78
      out.index = i
      out.drill = clip((f - 0.18) / 0.52)
      out.z = -H / 2 + (H + 7) * (1 - ease(f / 0.3) + ease((f - 0.73) / 0.16))
      if (i === 0) out.z += 43 * (1 - ease(f / 0.18))
      if (i === plugs.length - 1) out.z += 61 * ease((f - 0.79) / 0.21)
      if (i < plugs.length - 1) {
        const jump = ease((f - 0.84) / 0.16)
        out.x += (plugs[i + 1].center.x - out.x) * jump
        out.y += (plugs[i + 1].center.y - out.y) * jump
      }
    } else {
      const last = plugs.at(-1),
        move = ease((t - 0.635) / 0.027)
      out.x = T.MathUtils.lerp(last?.center.x ?? 0, W / 2 + 17, move)
      out.y = T.MathUtils.lerp(last?.center.y ?? 0, (D + 4 - pitch) / 2, move)
      out.z += 68
      out.tool = last && t < 0.647 ? Math.min(last.r, 4.4) : 0
    }
    return out
  }
  function update(t, p) {
    face.visible = t < 0.204
    reverse.visible = t < 0.847
    rawMat.uniforms.sweep.value.set(p.x, p.y, p.row ? pitch - 16 : 1e4, p.reverse ? -1 : 1)
    if (t >= 0.67)
      reverseMat.uniforms.sweep.value.set(p.x, -p.y, p.row ? pitch - 16 : 1e4, p.reverse ? -2 : 2)
    else reverseMat.uniforms.sweep.value.set(1e4, 1e4, 1e4, 1)
    const pressure = 1 - ease((p.z - H / 2) / 18)
    rawMat.uniforms.contact.value.set(p.x, p.y, pressure, 0)
    reverseMat.uniforms.contact.value.set(p.x, -p.y, pressure, 0)
    m.alloy.uniforms.contact.value.set(p.x, p.y * (t >= 0.67 ? -1 : 1), pressure, ease((t - 0.87) / 0.1))
    if (rim) {
      rim.visible = t < 0.41
      ringMat.uniforms.sweep.value.set(p.phase || 0, start, t < 0.22 ? 1e4 : p.x, p.y)
    }
    for (const [i, { plug }] of plugs.entries()) {
      const level = t < 0.41 ? 0 : t >= 0.635 ? 1 : clip(p.index - i + p.drill)
      plug.visible = level < 1
      plug.scale.z = Math.max(0.001, 1 - level)
    }
    plate.rotation.x = Math.PI * (ease((t - 0.638) / 0.032) - ease((t - 0.89) / 0.055))
    plate.position.z = Math.abs(Math.sin(plate.rotation.x)) * D * 0.53
  }
  return { holder, W, D, H, pose, update }
}
