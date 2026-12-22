import * as T from 'three'

const V = (...v) => new T.Vector3(...v)

export const X = V(1, 0, 0),
  Z = V(0, 0, 1)
const rotation = (axis, angle) => new T.Quaternion().setFromAxisAngle(axis, angle)
const half = Math.PI / 2
export function organize(parts, steps) {
  const all = new T.Box3()
  for (const p of parts) for (const q of p.bounds) all.expandByPoint(V(...q))
  const center = all.getCenter(V()),
    size = all.getSize(V()),
    unit = 1000 / Math.max(size.x, size.y, size.z)
  size.multiplyScalar(unit)
  const closing = steps.findIndex((s) => s.operation === 'flip' || s.operation === 'finish')
  const last = Math.max(0, (closing < 0 ? steps.length : closing) - 1)
  const entries = parts.map((p) => {
    const bounds = new T.Box3(
      ...p.bounds.map((pos) =>
        V(...pos)
          .sub(center)
          .multiplyScalar(unit),
      ),
    )
    const dims = bounds.getSize(V()),
      goal = bounds.getCenter(V())
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(p.positions, 3))
    geo.setIndex(Array.from(p.indices))
    if (p.normals?.length === p.positions.length)
      geo.setAttribute('normal', new T.Float32BufferAttribute(p.normals, 3))
    else geo.computeVertexNormals()
    geo.translate(...goal.clone().divideScalar(unit).add(center).negate().toArray()).scale(unit, unit, unit)
    const at = steps.findIndex(
      (s) => !['layout', 'flip', 'finish'].includes(s.operation) && s.ids?.includes(p.id),
    )
    const board = Math.max(...dims.toArray())
    const axis = dims.toArray().indexOf(board)
    const hardware = /screw|bolt|nail|steel|brass|washer|dowel pin/i.test([p.name, p.material].join(' '))
    return {
      id: p.id,
      name: p.name,
      dims,
      bounds,
      goal,
      geo,
      axis,
      hardware,
      at: at < 0 ? last : at,
      start: V(),
      initial: new T.Quaternion(),
    }
  })
  // Use a pair of staging areas, leaving an open rectangle for the frame.
  // Vertical end panels and legs stand at the right of the mat.
  let right = size.x / 2 + 70
  const front = [],
    back = []
  for (const item of entries) {
    const { dims, axis, start, initial } = item
    if (axis === 2 && !item.hardware && dims.z > 160) {
      start.set(right + dims.x / 2, 0, dims.z / 2)
      right += dims.x + 44
      continue
    }
    if (axis === 2) initial.copy(rotation(V(0, 1, 0), half))
    if (axis === 1) initial.copy(rotation(Z, -half))
    const whd = dims.clone().applyQuaternion(initial).toArray().map(Math.abs)
    if (whd[2] > whd[1]) {
      initial.premultiply(rotation(X, half))
      ;[whd[1], whd[2]] = [whd[2], whd[1]]
    }
    item.whd = whd
    if (item.goal.z > 0 && !item.hardware) back.push(item)
    else front.push(item)
  }
  const w = 2 * Math.max(750, right + 72)
  function place(items, sign) {
    let y = size.y / 2 + 78
    items.sort((a, b) => b.whd[0] - a.whd[0])
    while (items.length) {
      let width = 0,
        depth = 0
      const row = []
      while (items.length && width + items[0].whd[0] < w - 104) {
        const next = items.shift()
        row.push(next)
        width += next.whd[0] + 21
        depth = Math.max(depth, next.whd[1])
      }
      let x = -(width - 21) / 2
      for (const {
        start,
        whd: [length, , thick],
      } of row) {
        start.set(x + length / 2, sign * (y + depth / 2), thick / 2)
        x += length + 21
      }
      y += depth + 43
    }
    return y
  }
  const d = 2 * Math.max(830, place(front, -1) + 163, place(back, 1) + 82)
  return { entries, size, w, d }
}

// Candidate attachment points in the overlap of two board faces. They only
// guide the illustration. No holes, fasteners or edits enter the project.
export function contacts(items, step, index) {
  const ids = new Set(step.ids || [])
  const selected = items.filter((i) => !i.hardware && ids.has(i.id))
  const joints = []
  for (const a of selected)
    for (const b of items) {
      if (a === b || b.hardware || b.at > index) continue
      const lo = a.bounds.min.clone().max(b.bounds.min),
        hi = a.bounds.max.clone().min(b.bounds.max)
      const ext = hi.clone().sub(lo).toArray()
      const axis = ext.indexOf(Math.min(...ext))
      if (ext[axis] < -3 || ext[axis] > 5 || ext.filter((x) => x >= 6).length < 2) continue
      const mid = lo.lerp(hi, 0.5)
      // The assembly is inverted. Approach the underside of horizontal
      // joints from above the work surface, even when the seat is thinner.
      const nearA = axis === 2 ? a.goal.z < b.goal.z : a.dims.getComponent(axis) < b.dims.getComponent(axis)
      const board = nearA ? a : b,
        other = nearA ? b : a
      if (step.operation === 'screw' && board.dims.getComponent(axis) > 100) continue
      const sign = Math.sign(board.goal.getComponent(axis) - other.goal.getComponent(axis))
      const normal = V().setComponent(axis, sign)
      const point = mid.clone().addScaledVector(normal, board.dims.getComponent(axis))
      const active = board.at === index || other.at === index
      const score =
        normal.dot(V(0.55, 0.68, -0.84)) + (active ? 1 : 0.0) - board.dims.getComponent(axis) * 0.003
      if (!joints.some((j) => j.board === board && j.point.distanceTo(point) < 2)) {
        joints.push({ board, point, normal, mid, other, score })
      }
    }
  return joints.sort((a, b) => b.score - a.score)
}
