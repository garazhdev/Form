import * as T from 'three'
import { V, paint, mount, mesh, turned, disk, block } from './workshop.js'

// A through bore must have matching rings at both faces and no interior cap.
function findBores(geo, width, depth, height) {
  if (height > 0.35 * Math.min(width, depth)) return null
  const p = geo.attributes.position
  const rings = [[], []]
  let nearest = Infinity
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    nearest = Math.min(nearest, Math.hypot(x, y))
    if (Math.abs(z) < 0.001) rings[0].push([x, y])
    if (Math.abs(z - height) < 0.001) rings[1].push([x, y])
  }
  function circular(x, y, r) {
    return rings.every((points) => {
      const sectors = new Set()
      for (const [px, py] of points)
        if (Math.abs(Math.hypot(px - x, py - y) - r) < 0.01)
          sectors.add(Math.floor(Math.atan2(py - y, px - x) * 6))
      return sectors.size >= 30
    })
  }
  if (nearest < 3 || nearest > 0.31 * Math.min(width, depth) || !circular(0, 0, nearest)) return null
  const ray = new T.Raycaster(V(0, 0, height + 1), V(0, 0, -1))
  const probe = new T.Mesh(geo, new T.MeshBasicMaterial({ side: T.DoubleSide }))
  const capped = ray.intersectObject(probe).length
  probe.material.dispose()
  if (capped) return null
  const holes = []
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const corner = rings[1].filter(
        ([x, y]) =>
          sx * x > 0.17 * width &&
          sy * y > 0.15 * depth &&
          sx * x < width / 2 - 0.04 &&
          sy * y < depth / 2 - 0.04,
      )
      if (corner.length < 10) continue
      const xs = corner.map((v) => v[0]).sort((a, b) => a - b),
        ys = corner.map((v) => v[1]).sort((a, b) => a - b)
      const x = xs[Math.floor(xs.length / 2)],
        y = ys[Math.floor(ys.length / 2)]
      // Use three successive vertices on a rim to recover its circumcenter.
      for (let i = 0; i + 2 < corner.length; i++) {
        const [a, b] = corner[i],
          [c, d] = corner[i + 1],
          [e, f] = corner[i + 2]
        const u = c - a,
          v = d - b,
          s = e - a,
          t = f - b,
          j = 2 * (u * t - v * s)
        if (Math.abs(j) < 1e-8) continue
        const cx = a + ((u * u + v * v) * t - (s * s + t * t) * v) / j,
          cy = b + (u * (s * s + t * t) - s * (u * u + v * v)) / j
        const r = Math.hypot(cx - a, cy - b)
        if (
          r > 0.5 &&
          r < nearest * 0.6 &&
          Math.abs(x - cx) < 2 * r &&
          Math.abs(y - cy) < 2 * r &&
          circular(cx, cy, r)
        ) {
          holes.push([cx, cy, r])
          break
        }
      }
    }
  return { radius: nearest, holes }
}

function grip(parent) {
  // Continuous palm web and tapered fingers, with their tips just outside the flange.
  const skin = paint(0xe9a782, 0, 0.7)
  const group = mount(parent, new T.Group())
  const curve = new T.CatmullRomCurve3([
    V(-0.96, 0, 0.025),
    V(-1.22, 0.03, 1),
    V(-1.25, 0.14, 2.65),
    V(-0.5, 0.25, 3.48),
    V(0.67, 0.23, 3.44),
    V(1.26, 0.06, 2.24),
    V(1.22, -0.06, 0.81),
    V(0.96, -0.04, 0.03),
  ])
  const geo = new T.TubeGeometry(curve, 80, 1, 20, false)
  const p = geo.attributes.position
  for (let i = 0; i <= 80; i++) {
    const s = i / 80,
      center = curve.getPointAt(s)
    const radius =
      (0.345 + 0.57 * Math.exp(-((s - 0.5) ** 2) / 0.024)) * Math.sqrt(Math.min(1, 30 * s, 30 * (1 - s)))
    for (let j = 0; j <= 20; j++) {
      const index = i * 21 + j
      const point = V().fromBufferAttribute(p, index).sub(center).multiplyScalar(radius).add(center)
      p.setXYZ(index, point.x, point.y, point.z)
    }
  }
  geo.computeVertexNormals()
  mesh(group, geo, skin)
  const palm = turned(group, skin, [
    [0, 2.98],
    [0.85, 3.2],
    [1.52, 3.52],
    [1.67, 4.12],
    [1.6, 5.32],
    [1.46, 7.5],
    [0, 7.5],
  ])
  palm.scale.y = 0.62
  palm.position.y = 0.28
  const nail = paint(0xf2b59d, 0, 0.48)
  for (const sign of [-1, 1]) {
    const n = mesh(group, new T.SphereGeometry(1, 18, 12), nail, sign * 1.15, -0.32, 0.6)
    n.scale.set(0.216, 0.061, 0.35)
    n.rotation.y = 0.15 * sign
  }
  return group
}

function fixture(scene, kit, dims, bores) {
  const { radius: r, holes } = bores
  const { x: w, y: d, z: h } = dims
  const plank = Math.min(0.36 * d, d / 2 - r - 1)
  const stand = Math.max(55, h * 2 + 25)
  const top = stand + h
  for (const sign of [-1, 1]) {
    const y = sign * (d / 2 - plank / 2 + 2)
    block(scene, kit.maple, 0, y, stand / 2, w + 26, plank + 4, stand, 1.7)
    kit.shade(scene, 0, y, 0, w * 1.7, plank * 2.9, 0.62)
    kit.shade(scene, 0, y, stand, w * 1.67, plank * 1.75, 0.4)
  }
  const bolt = paint(0x55585e, 0.76, 0.25),
    socket = paint(0x191a20, 0.43, 0.52)
  for (const [x, y, radius] of holes) {
    const base = mount(scene, new T.Group(), x, y, top)
    base.scale.setScalar(radius)
    turned(
      base,
      bolt,
      [
        [0, -0.1],
        [1.53, 0],
        [1.68, 0.14],
        [1.68, 1.42],
        [1.59, 1.57],
        [1.47, 1.61],
        [0, 1.61],
      ],
      0,
      0,
      0,
      32,
    )
    disk(base, socket, 0, 0, 1.62, 0.89, 0.04, 6)
    disk(base, bolt, 0, 0, -h / radius / 2, 0.95, h / radius)
    kit.shade(scene, x, y, top, 5 * radius, 5 * radius, 0.45)
  }
  const length = Math.min(stand - 4, Math.max(r * 2.78, h + 12)),
    flange = Math.min(1.54 * r, d * 0.39)
  const pin = mount(scene, new T.Group(), 0, 0, top)
  const brass = paint(0xcfaa54, 0.9, 0.23)
  const shaft = 0.938 * r
  turned(pin, brass, [
    [0, -length],
    [shaft - 0.6, -length],
    [shaft, -length + 0.6],
    [shaft, -0.4],
    [shaft + 0.45, 0],
    [flange - 0.5, 0],
    [flange, 0.45],
    [flange, 4.14],
    [flange - 0.48, 4.6],
    [0.65 * r, 4.6],
    [0.65 * r, 5.7],
    [0.61 * r, 6.05],
    [0, 6.05],
  ])
  const halo = mesh(
    pin,
    new T.TorusGeometry(flange + 0.72, 0.51, 8, 80),
    new T.MeshBasicMaterial({ color: 0x4494eb }),
    0,
    0,
    3.7,
  )
  halo.castShadow = false
  const hand = grip(scene)
  hand.visible = false
  hand.scale.setScalar(flange)
  const shadow = kit.shade(scene, 0, 0, top, flange * 2.8, flange * 2.8, 0.38)
  return { pin, hand, halo, shadow, top, length, flange, r, w, d, stand }
}

export function model(scene, kit, parts) {
  const bounds = new T.Box3()
  for (const p of parts) bounds.union(new T.Box3(V(...p.bounds[0]), V(...p.bounds[1])))
  const center = bounds.getCenter(V())
  center.z = bounds.min.z
  const dims = bounds.getSize(V()),
    scale = 130 / Math.max(dims.x, dims.y, dims.z, 0.001)
  dims.multiplyScalar(scale)
  let test
  const items = parts.map((p) => {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(p.positions, 3))
    geo.setIndex(Array.from(p.indices))
    if (p.normals?.length === p.positions.length)
      geo.setAttribute('normal', new T.Float32BufferAttribute(p.normals, 3))
    else geo.computeVertexNormals()
    geo.translate(-center.x, -center.y, -center.z).scale(scale, scale, scale)
    const bores = parts.length === 1 && findBores(geo, dims.x, dims.y, dims.z)
    if (bores) test = fixture(scene, kit, dims, bores)
    const metal = /metal|alumin|steel|brass/i.test(p.material)
    const material = bores
      ? paint(0xa5aab1, 0.62, 0.34)
      : paint(p.color || 0x9cb4c3, metal ? 0.48 : 0.08, metal ? 0.33 : 0.53)
    const object = mesh(scene, geo, material, 0, 0, test?.stand || 0)
    if (bores) {
      const edges = new T.LineSegments(
        new T.EdgesGeometry(geo, 35),
        new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.52 }),
      )
      object.add(edges)
    } else {
      const lo = V(...p.bounds[0])
          .sub(center)
          .multiplyScalar(scale),
        hi = V(...p.bounds[1])
          .sub(center)
          .multiplyScalar(scale)
      if (lo.z < 5)
        kit.shade(
          scene,
          (lo.x + hi.x) / 2,
          (lo.y + hi.y) / 2,
          0,
          (hi.x - lo.x) * 1.7,
          (hi.y - lo.y) * 1.7,
          0.52,
        )
    }
    return { id: p.id, object }
  })
  const lift = items.find((i) => /(?:^|[-_ ])(?:lid|cover|pin)(?:$|[-_ ])/i.test(i.id))
  return { dims, test, lift, items, scale, center }
}
