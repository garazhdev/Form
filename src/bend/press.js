import * as T from 'three'
import { group, add, box } from '../mill/machine.js'
import { finish } from '../mill/materials.js'

function rod(g, mat, x, y, z, r, h, n = 32) {
  const m = add(g, new T.CylinderGeometry(r, r, h, n), mat, x, y, z)
  m.rotation.x = Math.PI / 2
  return m
}

function section(parent, mat, points, length) {
  const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, z)))
  const g = new T.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false })
  g.translate(0, 0, -length / 2)
  g.rotateX(Math.PI / 2)
  return add(parent, g, mat)
}

export function press(stage, m, width, t, inside) {
  const root = group(stage)
  const graphite = finish(0x36363d, 'brush', 0.32)
  const w = width + 8,
    depth = width + 50
  const opening = Math.max(t * 2.3 + inside * 0.45, 7.2),
    half = opening + 1.8
  const base = -Math.max(27, opening + 18) - t / 2
  const foot = group(root, 0, 0, base)
  const span = Math.max(43, half * 2 + 21)
  box(foot, m.blue, span, depth, 4, 0, 0, 0, 0.47)
  box(foot, m.steel, span - 9, depth - 5, 1.1, 0, 0, 2.46, 0.14)
  box(foot, m.white, half * 2 + 4, depth - 11, 5, 0, 0, 5.42, 0.24)
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 8; i++) {
      const y = (depth - 12) * (i / 8 - 0.5)
      rod(foot, m.dark, s * (span / 2 - 7.5), y, 3.6, 1.06, 1.2, 6)
      if (i && i < 8) rod(foot, m.black, s * (half + 2), y, 5.53, 0.72, 0.6, 12).rotation.z = Math.PI / 2
    }
  }
  // A fixed V-block and a ram that travels independently along the guide.
  const lip = -t / 2
  section(
    root,
    graphite,
    [
      [-half, base + 7.8],
      [half, base + 7.8],
      [half, lip],
      [opening, lip],
      [0, lip - opening],
      [-opening, lip],
      [-half, lip],
    ],
    w,
  )
  const back = width / 2 + 15.5
  box(foot, m.white, 16, 11, 148, 0, back, 80, 0.93)
  box(foot, m.iron, 7.5, 1.8, 132, 0, back - 5.86, 80, 0.25)
  box(foot, m.dark, 4.3, 2, 131, 0, back - 6.23, 80, 0.2)
  box(foot, m.steel, 4.1, 1.22, 130, 0, back - 6.77, 80, 0.1)
  for (let i = 0; i < 15; i++) rod(foot, m.black, 0, back - 7.48, 18 + i * 8.4, 0.65, 0.35, 12).rotation.x = 0
  box(root, m.white, 17, depth - 2, 17, 0, 0, 105, 0.88)
  const head = group(root)
  const tipR = Math.max(0.35, Math.min(inside, 2.75))
  const blade = Math.max(1.2, Math.min(tipR * 1.6, 4.2))
  const tip = rod(head, graphite, 0, 0, tipR, tipR, w + 0.5, 40)
  tip.rotation.x = 0
  section(
    head,
    graphite,
    [
      [-blade * 0.5, tipR],
      [blade * 0.5, tipR],
      [2.25, 18],
      [2.25, 29],
      [-2.25, 29],
      [-2.25, 18],
    ],
    w,
  )
  box(head, m.steel, 6.8, w + 2.5, 4.85, 0, 0, 29.5, 0.27)
  box(head, m.blue, 7.6, depth - 18, 14.2, 0, 1.5, 39.1, 0.27)
  box(head, m.dark, 10, 6.1, 21, 0, back - 8.7, 39.5, 0.49)
  for (const sign of [-1, 1]) {
    const y = width * 0.28 * sign
    rod(head, m.dark, 0, y, 46.7, 3.4, 1.5)
    rod(head, m.spun, 0, y, 77.7, 2.36, 61.4)
    box(head, m.dark, 1, w + 3, 4.22, sign * 3.49, 0, 29.5, 0.16)
    const danger = group(head, sign * 3.87, 1.5, 33.1)
    box(danger, m.gold, 0.13, depth - 18.1, 2.15, 0, 0, 0)
    const stripes = Math.round((depth - 21) / 3)
    for (let i = 0; i <= stripes; i++) {
      const strip = box(danger, m.black, 0.158, 1.6, 2.05, 0, (i / stripes - 0.5) * (depth - 21), 0)
      strip.rotation.x = -0.52
    }
    for (let i = 0; i <= 9; i++) {
      const y = (w - 2) * (i / 9 - 0.5)
      const nut = rod(head, m.spun, 4.22 * sign, y, 29.55, 0.96, 0.69, 10)
      nut.rotation.set(0, 0, Math.PI / 2)
      const socket = rod(head, m.black, 4.56 * sign, y, 29.55, 0.52, 0.18, 6)
      socket.rotation.set(0, 0, Math.PI / 2)
    }
  }
  return { root, head, opening }
}
