import * as T from 'three'
import { box, group, add } from '../../mill/machine.js'
import { finish, metalKit } from '../../mill/materials.js'

const TAU = 2 * Math.PI
function round(g, m, z, r, h, top = r, n = 32) {
  return add(g, new T.CylinderGeometry(top, r, h, n).rotateX(Math.PI / 2), m, 0, 0, z)
}
export function screwdriver(root) {
  const m = metalKit(),
    g = group(root),
    red = finish(0xbc3435)
  round(g, m.spun, 39, 3.1, 66)
  round(g, m.dark, 4, 1.1, 8, 3, 6)
  round(g, m.spun, 70, 5.2, 14)
  round(g, m.dark, 81, 14, 10, 16)
  round(g, red, 88, 16, 6, 12)
  const handle = [
    [0, 90],
    [11, 90],
    [11, 99],
    [16, 124],
    [17, 150],
    [15, 164],
    [11, 171],
    [0, 173],
  ]
  add(
    g,
    new T.LatheGeometry(
      handle.map((p) => new T.Vector2(...p)),
      40,
    ).rotateX(Math.PI / 2),
    red,
  )
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6
    const grip = add(g, new T.SphereGeometry(1, 16, 12), m.dark, 15 * Math.cos(a), 15 * Math.sin(a), 137)
    grip.scale.set(3.4, 3.4, 25)
  }
  return g
}

export function screw(g, m = metalKit()) {
  const model = group(g)
  round(model, m.spun, -21, 1.7, 36)
  round(model, m.iron, -42, 0.07, 6, 1.8)
  round(model, m.iron, -1, 2, 4, 5)
  round(model, m.spun, 1, 5, 1.4)
  for (const r of [0, Math.PI / 2]) box(model, m.black, 6, 1, 0.19, 0, 0, 1.78).rotation.z = r
  const helix = Array.from(
    { length: 68 },
    (_, i) => new T.Vector3(2.14 * Math.cos(i), 2.14 * Math.sin(i), -38 + i * 0.5),
  )
  add(model, new T.TubeGeometry(new T.CatmullRomCurve3(helix), 68, 0.6, 4, false), m.spun)
  return model
}
export function bottle(parent) {
  const g = group(parent),
    m = metalKit(),
    blue = finish(0x416ab5)
  round(g, m.orange, 12, 1.35, 25, 6)
  round(g, m.orange, 35, 13, 22)
  round(g, m.white, 59, 15, 30, 33)
  round(g, m.white, 117, 33, 87)
  round(g, blue, 117, 33.2, 54)
  round(g, m.white, 163, 33, 7, 30)
  return g
}

export function table(root, w, d) {
  const m = metalKit()
  box(root, m.wood, w, d, 42, 0, 0, -24, 6)
  const board = box(root, m.mat, w - 92, d - 92, 5, 0, 0, -2.5, 2.4)
  // The stock material is in mm. Increase its grid pitch to match furniture scale.
  board.material.vertexShader = board.material.vertexShader.replace('vP=position;', 'vP=position*.18;')
  for (const s of [-1, 1]) {
    box(root, m.steel, w - 124, 2, 0.16, 0, (s * (d - 124)) / 2, 0.18)
    box(root, m.steel, 2, d - 124, 0.16, (s * (w - 124)) / 2, 0, 0.18)
  }
  const major = []
  for (let x = 0; x < w / 2 - 63; x += 222.222) {
    for (const k of [-1, 1]) major.push(x * k, -d / 2 + 62, 0.13, x * k, d / 2 - 62, 0.13)
  }
  for (let y = 0; y < d / 2 - 63; y += 222.222) {
    for (const k of [-1, 1]) major.push(-w / 2 + 62, y * k, 0.13, w / 2 - 62, y * k, 0.13)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(major, 3))
  root.add(
    new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xdceae3, transparent: true, opacity: 0.18 })),
  )
}
