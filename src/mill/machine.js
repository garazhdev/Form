import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
export function add(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
export function box(parent, mat, w, d, h, x, y, z, r = 0) {
  return add(parent, r ? new RoundedBoxGeometry(w, d, h, 2, r) : new T.BoxGeometry(w, d, h), mat, x, y, z)
}
function round(parent, mat, r, h, x, y, z, top = r, n = 48) {
  const m = add(parent, new T.CylinderGeometry(top, r, h, n), mat, x, y, z)
  m.rotation.x = Math.PI / 2
  return m
}
const tau = 2 * Math.PI

export function fixture(parent, m, W, D, H) {
  const base = -H / 2 - 1.6,
    bed = base - 23,
    spread = D + 53
  const vise = W * 0.73
  box(parent, m.iron, 230, spread, 3, 0, 0, bed - 15, 1)
  box(parent, m.dark, 227, spread - 3, 5, 0, 0, bed - 11, 0.45)
  const step = (spread - 3) / 5
  for (let i = -2; i <= 2; i++) {
    box(parent, m.iron, 226, step - 6.8, 5, 0, i * step, bed - 6.7, 0.3)
    box(parent, m.iron, 226, step - 4.4, 4.3, 0, i * step, bed - 2.15, 0.32)
  }
  box(parent, m.blue, vise + 14, spread + 1, 4, 0, 0, bed + 2, 1.5)
  box(parent, m.blue, vise, spread + 6, 9, 0, 0, bed + 6.4, 1)
  box(parent, m.dark, vise - 1, spread + 4, 2, 0, 0, bed + 10)
  for (const s of [-1, 1]) {
    box(parent, m.steel, vise * 0.38, spread + 5, 2.7, s * vise * 0.31, 0, bed + 11, 0.3)
    box(parent, m.blue, vise, 17, 10, 0, s * (D / 2 + 13), base - 6, 1)
    box(parent, m.steel, vise, 17, 1.9, 0, s * (D / 2 + 13), base - 0.68, 0.3)
    box(parent, m.dark, vise + 1, 3, 12.4, 0, s * (D / 2 + 2.7), base - 5.5, 0.32)
    box(parent, m.iron, vise - 2, 1.4, 9, 0, s * (D / 2 + 0.7), base - 3.7, 0.2)
    box(parent, m.iron, vise * 0.39, D - 4, 11, s * vise * 0.29, 0, base - 5.5, 0.2)
    for (const sign of [-1, 1]) {
      round(parent, m.iron, 2.75, 1, sign * (vise / 2 + 3.1), s * D * 0.37, bed + 4.2)
      round(parent, m.black, 1.65, 1, sign * (vise / 2 + 3.1), s * D * 0.37, bed + 4.3, 1.65, 6)
      round(parent, m.dark, 2.07, 0.16, sign * vise * 0.31, s * (D / 2 + 13), base + 0.3)
      round(parent, m.iron, 1.61, 0.25, sign * vise * 0.31, s * (D / 2 + 13), base + 0.38)
      round(parent, m.black, 1, 0.3, sign * vise * 0.31, s * (D / 2 + 13), base + 0.42, 1, 6)
    }
  }
  const crank = group(parent, 0, -spread / 2 - 3, bed + 5.5)
  crank.rotation.x = Math.PI / 2
  round(crank, m.spun, 4.2, 2.8, 0, 0, 1.4, 3.8)
  round(crank, m.steel, 3, 1.2, 0, 0, 3.4)
  round(crank, m.dark, 2.26, 7, 0, 0, 7.3, 2.26, 6)
}

export function tray(parent, m, W, D) {
  box(parent, m.wood, W + 33, D + 31, 4.2, 0, 0, -3.1, 0.75)
  box(parent, m.mat, W + 19, D + 18, 1.05, 0, 0, -0.525, 1)
  for (const s of [-1, 1]) {
    box(parent, m.steel, W + 14, 0.21, 0.04, 0, s * (D / 2 + 6.5), 0)
    box(parent, m.steel, 0.21, D + 13, 0.04, s * (W / 2 + 7), 0, 0)
  }
  // A soft footprint on the cutting mat, revealed as the piece settles.
  const shadow = new T.MeshBasicMaterial({
    color: 0x172021,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const outline = new T.Shape()
  const a = W / 2 + 1,
    b = D / 2 + 1,
    r = Math.min(6, a / 2, b / 2)
  outline
    .moveTo(-a + r, -b)
    .lineTo(a - r, -b)
    .quadraticCurveTo(a, -b, a, -b + r)
    .lineTo(a, b - r)
    .quadraticCurveTo(a, b, a - r, b)
    .lineTo(-a + r, b)
    .quadraticCurveTo(-a, b, -a, b - r)
    .lineTo(-a, -b + r)
    .quadraticCurveTo(-a, -b, -a + r, -b)
  add(parent, new T.ShapeGeometry(outline), shadow, 0.3, -0.5, 0.07)
  return shadow
}

function flutedBit(parent, m) {
  const p = new T.Shape()
  for (let i = 0; i < 96; i++) {
    const a = (tau * i) / 96,
      r = 0.69 + 0.31 * Math.min(1, (i % 24) / 16)
    const x = Math.cos(a) * r,
      y = Math.sin(a) * r
    if (i === 0) p.moveTo(x, y)
    else p.lineTo(x, y)
  }
  p.closePath()
  const geo = new T.ExtrudeGeometry(p, { steps: 24, depth: 12, bevelEnabled: false })
  const coords = geo.attributes.position
  for (let i = 0; i < coords.count; i++) {
    const t = coords.getZ(i) * 0.132,
      x = coords.getX(i),
      y = coords.getY(i)
    coords.setXY(i, x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t))
  }
  geo.computeVertexNormals()
  add(parent, geo, m.spun)
}

export function spindle(parent, m) {
  const head = group(parent)
  box(head, m.white, 34, 33, 65, 0, 0, 78, 2.3)
  box(head, m.iron, 26, 1.6, 48, 0, -16.42, 73, 0.5)
  box(head, m.dark, 33.3, 32, 2.4, 0, 0, 45.5, 0.8)
  for (let i = 0; i < 8; i++) {
    box(head, m.black, 1.2, 21, 0.86, 16.55, 0, 52 + i * 2.4, 0.28)
    box(head, m.black, 1.2, 21, 0.86, -16.55, 0, 52 + i * 2.4, 0.28)
  }
  for (const side of [-1, 1]) {
    for (const z of [51.2, 94.8]) {
      const stud = round(head, m.spun, 0.83, 0.43, side * 11.3, -17.32, z, 0.62, 12)
      stud.rotation.x = Math.PI
    }
    const pt = (x, y, z) => new T.Vector3(x * side, y, z)
    const curve = new T.CatmullRomCurve3([
      pt(14, -8, 45),
      pt(21, -9, 37),
      pt(27, -11, 23),
      pt(22, -12, 12),
      pt(17, -11, 7),
    ])
    for (let i = 0; i < 14; i++) {
      const a = curve.getPointAt(i / 15),
        b = curve.getPointAt((i + 1) / 15)
      const joint = group(head, ...a.toArray())
      joint.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), b.clone().sub(a).normalize())
      round(joint, i === 0 ? m.orange : m.plastic, 1.87, 3.1, 0, 0, 1.5, 1.05, 18)
      add(joint, new T.SphereGeometry(1.98, 14, 10), i === 0 ? m.orange : m.plastic)
    }
    const tip = group(head, ...curve.getPointAt(14 / 15).toArray())
    tip.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), pt(-0.76, 0.35, -0.56).normalize())
    round(tip, m.orange, 2.1, 5.7, 0, 0, 2.85, 0.59, 22)
  }
  round(head, m.dark, 13.7, 1, 0, 0, 44.2)
  round(head, m.spun, 12.7, 12, 0, 0, 38)
  round(head, m.steel, 15.4, 4.8, 0, 0, 30.8)
  round(head, m.spun, 15.8, 3.85, 0, 0, 30.8)
  for (let i = 0; i < 9; i++) {
    const x = Math.cos((i * tau) / 9) * 14.1,
      y = Math.sin((i * tau) / 9) * 14.1
    round(head, m.dark, 0.86, 0.9, x, y, 33.25, 0.82, 10)
    round(head, m.black, 0.47, 0.1, x, y, 33.71, 0.47, 6)
  }
  const chuck = group(head)
  for (const [r, z, h, mat] of [
    [11.8, 27, 2.9, m.dark],
    [11, 24.8, 2.2, m.spun],
    [10.8, 23, 1.2, m.steel],
    [7.2, 19.6, 5.7, m.spun],
    [7.9, 14, 5.6, m.dark],
    [7.7, 11.1, 0.9, m.steel],
    [5, 10, 0.95, m.spun],
  ])
    round(chuck, mat, r, h, 0, 0, z)
  for (let i = 0; i < 6; i++) {
    const f = group(chuck)
    f.rotation.z = (tau * i) / 6
    box(f, m.black, 1, 1.55, 3.8, 7.5, 0, 13.6, 0.12)
  }
  const face = group(chuck)
  round(face, m.spun, 15.4, 2.5, 0, 0, 2.35)
  round(face, m.spun, 15.4, 3.1, 0, 0, 5.1, 7)
  round(face, m.spun, 7, 4, 0, 0, 8.4)
  for (let i = 0; i < 7; i++) {
    const f = group(face)
    f.rotation.z = (i * tau) / 7
    box(f, m.dark, 3.1, 3.8, 3.2, 14.4, 0, 2.15, 0.25)
    box(f, m.gold, 1.32, 1.26, 2.2, 15.4, 1.24, 1.13, 0.13)
  }
  const bit = group(chuck)
  flutedBit(bit, m)
  return { head, chuck, face, bit }
}
