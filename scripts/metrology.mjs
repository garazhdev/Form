import assert from 'node:assert/strict'

export function near(value, target, tolerance = 0.01) {
  assert.ok(
    Number.isFinite(value) && Math.abs(value - target) <= tolerance,
    `Measured ${value}, expected ${target} ± ${tolerance}`,
  )
}

export const dimensions = ([lo, hi]) => hi.map((x, i) => x - lo[i])
const subtract = (p, q) => p.map((v, i) => v - q[i])
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a]
const dot = (p, q) => p.reduce((sum, v, i) => sum + v * q[i], 0)

// Independent binary/ASCII STL parser. Share exactly matching vertex coordinates,
// then require every directed edge to appear once in each direction.
export function readSTL(bytes) {
  const binary = bytes.length >= 84 && 84 + 50 * bytes.readUInt32LE(80) === bytes.length
  const points = []
  if (binary) {
    for (let start = 84; start < bytes.length; start += 50) {
      for (const off of [12, 24, 36]) points.push([0, 4, 8].map((k) => bytes.readFloatLE(start + off + k)))
    }
  } else {
    for (const [, x, y, z] of bytes.toString().matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi))
      points.push([+x, +y, +z])
  }
  assert.ok(points.length > 0 && points.length % 3 === 0)
  const vertices = new Map(),
    edges = new Set()
  const bounds = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ]
  let volume = 0,
    area = 0
  for (let i = 0; i < points.length; i += 3) {
    const tri = points.slice(i, i + 3)
    const ids = tri.map((point) => {
      const key = point.join(',')
      if (!vertices.has(key)) vertices.set(key, vertices.size)
      point.forEach((p, j) => {
        assert.ok(Number.isFinite(p))
        bounds[0][j] = Math.min(bounds[0][j], p)
        bounds[1][j] = Math.max(bounds[1][j], p)
      })
      return vertices.get(key)
    })
    const [a, b, c] = tri
    const normal = cross(subtract(b, a), subtract(c, a))
    assert.ok(Math.hypot(...normal) > 1e-12, 'Degenerate triangle')
    area += Math.hypot(...normal) / 2
    volume += dot(a, normal) / 6
    for (let j = 0; j < 3; j++) {
      const edge = ids[j] + ',' + ids[(j + 1) % 3]
      assert.ok(!edges.has(edge), 'Repeated directed edge')
      edges.add(edge)
    }
  }
  for (const edge of edges) assert.ok(edges.has(edge.split(',').reverse().join(',')), 'Open mesh')
  assert.ok(volume > 0, 'Expected outward winding')
  return { binary, volume, area, triangles: points.length / 3, bounds, points }
}

// Chord sagitta is radial loss at an edge midpoint. Endpoints alone can be
// misleading because they can all sit exactly on the target circle.
export function ringError(points, x, y, radius) {
  const angles = new Set()
  for (const [px, py] of points) {
    if (Math.abs(Math.hypot(px - x, py - y) - radius) < 0.0001) angles.add(Math.atan2(py - y, px - x))
  }
  const ordered = [...angles].sort((a, b) => a - b)
  assert.ok(ordered.length >= 8, 'Expected circular boundary')
  ordered.push(ordered[0] + 2 * Math.PI)
  const gap = Math.max(...ordered.slice(1).map((a, i) => a - ordered[i]))
  return radius * (1 - Math.cos(gap / 2))
}

const close = (a, b) => Math.abs(a - b) < 0.0001
export function plateVolume(width) {
  return (width * 60 - (4 - Math.PI) * 8 ** 2 - Math.PI * (12.5 ** 2 + 4 * 2.25 ** 2)) * 5
}
export function checkPlate(solid, width) {
  dimensions(solid.bounds).forEach((v, i) => near(v, [width, 60, 5][i]))
  near(solid.volume, plateVolume(width), 0.0001)
  const expected = [[0, 0, 12.5]]
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      expected.push([sx * (width / 2 - 10), sy * 20, 2.25], [sx * (width / 2 - 8), sy * 22, 8])
    }
  for (const [x, y, r] of expected) {
    assert.ok(
      solid.cylinders.some(
        (c) =>
          close(Math.abs(c.axis[2]), 1) &&
          close(c.center[0], x) &&
          close(c.center[1], y) &&
          close(c.radius, r) &&
          close(c.z[1] - c.z[0], 5),
      ),
      'Missing cylinder ' + [x, y, r],
    )
  }
}

export function checkHinge({ solids, fits }, angle) {
  const pinIndex = solids.findIndex((p) => dimensions(p.bounds)[2] > 61)
  assert.ok(pinIndex >= 0)
  const pin = solids[pinIndex].cylinders.find((c) => close(c.radius, 2))
  const leaves = solids.filter((s, i) => i !== pinIndex)
  const bores = leaves.flatMap((s) => s.cylinders.filter((c) => close(c.radius, 2.2)))
  const spans = [...new Set(bores.map((c) => c.z.map((v) => v.toFixed(4)).join(',')))]
    .map((row) => row.split(',').map(Number))
    .sort(([a], [b]) => a - b)
  assert.equal(spans.length, 5)
  for (const hole of bores) {
    near(Math.abs(hole.axis[2]), 1)
    near(hole.center[0], pin.center[0])
    near(hole.center[1], pin.center[1])
    near(hole.radius - pin.radius, 0.2)
  }
  for (let i = 1; i < spans.length; i++) near(spans[i][0] - spans[i - 1][1], 0.4)
  for (const pair of fits) near(pair.distance, pair.pair.includes(pinIndex) ? 0.2 : 0.4)
  assert.ok(leaves.some((s) => close(s.bounds[0][0], -32)))
  assert.ok(leaves.some((s) => close(s.bounds[1][angle === 0 ? 0 : 1], 32)))
}

export function checkEnclosure({ solids, fits }, height, portX) {
  const [base, lid] = [...solids].sort((a, b) => a.bounds[0][2] - b.bounds[0][2])
  near(lid.bounds[1][2] - base.bounds[0][2], height)
  near(fits[0].distance, 0)
  dimensions(base.bounds).forEach((v, i) => near(v, [100, 70, height][i]))
  dimensions(lid.bounds).forEach((v, i) => near(v, [94.6, 64.6, 2.4][i]))
  const has = (planes, v) =>
    assert.ok(
      planes.some((t) => close(v, t)),
      'Expected plane at ' + v + ' in ' + planes,
    )
  for (const i of [0, 1])
    for (const sign of [-1, 1]) {
      const outside = sign * (i ? 35 : 50)
      has(base.planes[i], outside)
      has(base.planes[i], outside - sign * 2.4)
      has(lid.planes[i], outside - sign * 2.7)
      has(base.planes[i], outside - sign * 4)
    }
  has(base.planes[2], 2.4)
  has(base.planes[2], height - 2.4)
  near(lid.bounds[0][2], height - 2.4)
  has(base.planes[0], portX - 5.5)
  has(base.planes[0], portX + 5.5)
  for (const x of [-39, 39])
    for (const y of [-24, 24]) {
      for (const [part, radius] of [
        [base, 4],
        [base, 1.3],
        [lid, 1.7],
      ])
        assert.ok(
          part.cylinders.some(
            (c) => close(c.center[0], x) && close(c.center[1], y) && close(c.radius, radius),
          ),
        )
    }
}
