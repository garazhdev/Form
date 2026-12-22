import * as T from 'three'
import { group, box, add } from '../../mill/machine.js'
import { finish } from '../../mill/materials.js'
import { timber } from './stock.js'

const { smoothstep: S, lerp, clamp } = T.MathUtils
const tau = Math.PI * 2
export function rod(parent, mat, r, h, x, y, z, axis = 'z', sides = 40, top = r) {
  const geo = new T.CylinderGeometry(top, r, h, sides)
  if (axis === 'z') geo.rotateX(Math.PI / 2)
  if (axis === 'x') geo.rotateZ(-Math.PI / 2)
  return add(parent, geo, mat, x, y, z)
}
function arc(parent, mat, R, r, z, thickness) {
  const face = new T.Shape()
  face.absarc(0, 0, R, 0, Math.PI, false)
  face.absarc(0, 0, r, Math.PI, 0, true)
  face.closePath()
  const geo = new T.ExtrudeGeometry(face, {
    depth: thickness,
    bevelEnabled: true,
    bevelSize: 0.17,
    bevelThickness: 0.18,
    bevelSegments: 2,
  })
  geo.translate(0, 0, -thickness / 2)
  geo.rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
  add(parent, geo, mat, 0, 0, z)
}

export function circular(parent, m, { w, d, h }) {
  const tool = group(parent),
    blade = group(tool)
  const R = Math.max(16, h * 1.48),
    center = R - h - 1.5
  blade.position.z = center
  const steel = finish(0xa6abb0, 'paint', 0.39)
  const teeth = new T.Shape()
  for (let i = 0; i < 36; i++) {
    for (const [delta, f] of [
      [0, 0.89],
      [0.53, 1],
      [0.94, 0.97],
    ]) {
      const a = ((i + delta) * tau) / 36,
        x = Math.cos(a) * R * f,
        y = Math.sin(a) * R * f
      if (!i && !delta) teeth.moveTo(x, y)
      else teeth.lineTo(x, y)
    }
  }
  teeth.closePath()
  const geo = new T.ExtrudeGeometry(teeth, { depth: 0.61, bevelEnabled: false })
  geo.translate(0, 0, -0.305)
  geo.rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
  add(blade, geo, steel)
  for (let i = 0; i < 3; i++) {
    const node = group(blade)
    node.rotation.x = (i * tau) / 3
    box(node, m.dark, 0.69, 0.19, R * 0.33, 0, 0, R * 0.74)
  }
  rod(tool, m.dark, 3.65, 4, 0, 0, center, 'x')
  rod(tool, m.spun, 1.97, 5, 0, 0, center, 'x', 6)
  arc(tool, m.steel, R + 1.27, R * 0.44, center, 3.1)
  arc(tool, m.spun, R + 1.12, R + 0.29, center, 3.42)
  arc(tool, m.dark, R * 0.84, R * 0.65, center + R * 0.64, 3.7)
  for (let i = 0; i < 5; i++) {
    const a = ((i + 0.47) * Math.PI) / 5
    rod(tool, m.dark, 0.53, 3.62, 0, R * 0.85 * Math.cos(a), center + R * 0.85 * Math.sin(a), 'x', 10)
  }
  rod(tool, m.blue, 7.45, 13, -8, 0, center, 'x')
  for (let i = 0; i < 4; i++) rod(tool, m.dark, 7.87, 1, -14 + i * 1.7, 0, center, 'x')
  box(tool, m.blue, 9, 17, 9, -7, 0, center + 3, 0.95)
  box(tool, m.steel, 13, R * 2.55, 0.88, -7.25, 0, 0.46, 0.18)
  box(tool, m.steel, 12, 4, 0.88, -1, -R * 1.21, 0.46, 0.16)
  const scrap = box(parent, timber(0.29), 26, d, h, -w / 2 - 13, 0, 0, 0.13)
  scrap.castShadow = true
  const kerf = box(parent, m.black, 0.49, 1, 0.08, -w / 2, 0, h / 2 + 0.04)
  const pose = (t) => {
    const cut = S(t, 0.1, 0.76)
    const y = (d / 2 + R + 1) * (1 - 2 * cut)
    return {
      x: -w / 2 - 0.4,
      y,
      z: h / 2 + 25 * (1 - S(t, 0, 0.105) + S(t, 0.78, 0.95)),
      active: Math.abs(y) < d / 2 + R * 0.52,
    }
  }
  return {
    pose,
    update(t, p) {
      tool.position.set(p.x, p.y, p.z)
      blade.rotation.x = t * 136
      const len = clamp(d / 2 - p.y + R * 0.66, 0, d)
      kerf.visible = t < 0.76 && len > 0
      kerf.scale.y = len
      kerf.position.y = d / 2 - len / 2
      scrap.position.x = -w / 2 - 13 - S(t, 0.63, 0.847) * 14
      scrap.position.y = -S(t, 0.65, 0.88) * 9
      scrap.rotation.z = S(t, 0.66, 0.88) * 0.06
      tool.visible = t < 0.975
    },
  }
}

function router(parent, m) {
  const tool = group(parent)
  rod(tool, m.dark, 10.9, 0.88, 0, 0, 0.44)
  rod(tool, m.steel, 10.8, 1.5, 0, 0, 1.55)
  rod(tool, m.spun, 8.4, 6, 0, 0, 11)
  rod(tool, m.blue, 7.55, 10, 0, 0, 19)
  rod(tool, m.dark, 7.61, 2.6, 0, 0, 25, 'z', 48, 6.9)
  add(tool, new T.SphereGeometry(7.1, 32, 14), m.black, 0, 0, 26).scale.z = 0.4
  box(tool, m.orange, 2.95, 0.53, 2.3, 0, -7.5, 19, 0.36)
  rod(tool, m.dark, 2.31, 8, 0, 0, 5.4)
  for (const s of [-1, 1]) {
    rod(tool, m.spun, 1.28, 9, s * 6.7, 0, 6.5)
    rod(tool, m.spun, 2.2, 6, s * 10, 0, 11, 'x')
    box(tool, m.black, 5.13, 6.64, 9.7, s * 14.4, 0, 11.2, 2.3)
    rod(tool, m.gold, 0.71, 0.23, 0, s * 8.55, 2.4)
  }
  const bit = rod(tool, m.gold, 2.32, 5, 0, 0, -1.96, 'z', 8, 1.46)
  return { tool, drive: (t) => (bit.rotation.z = -t * 134) }
}

function jigsaw(parent, m, h) {
  const tool = group(parent)
  box(tool, m.steel, 26, 11, 0.93, -4, 0, 0.51, 0.23)
  box(tool, m.blue, 26, 10, 12, -8, 0, 10.3, 2.15)
  box(tool, m.dark, 7.7, 9.6, 14, 1, 0, 9.2, 1.7)
  box(tool, m.blue, 5, 9.2, 12, -17, 0, 18.6, 1.7)
  box(tool, m.blue, 5.6, 8.9, 12, 0.58, 0, 18.6, 1.49)
  box(tool, m.black, 22.6, 9.7, 6.4, -8.31, 0, 24.7, 2.18)
  box(tool, m.orange, 4.89, 6.12, 3.58, -4, 0, 20.2, 0.68)
  for (let i = 0; i < 5; i++) box(tool, m.black, 0.61, 10.23, 4.11, -17 + i * 1.9, 0, 10, 0.18)
  const blade = box(tool, m.spun, 1.92, 0.37, h + 13, 0, 0, 1)
  return { tool, drive: (t) => (blade.position.z = 1 - h / 2 + Math.sin(t * 139) * 2.46) }
}

export function tracing(parent, m, stock, curve) {
  const { w, d, h, outline, outer } = stock
  const { tool, drive } = curve ? jigsaw(parent, m, h) : router(parent, m)
  // Cosmetic stock outside the measured silhouette. Remove its angular
  // sector as the tool passes. The model itself stays unchanged.
  const extra = curve ? 0.54 : 1.48
  const border = new T.Shape(
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => new T.Vector2(x * (w / 2 + extra), y * (d / 2 + extra))),
  )
  border.holes.push(new T.Path(outer))
  const strip = add(
    parent,
    new T.ExtrudeGeometry(border, { depth: h, bevelEnabled: false }),
    timber(0, 0.975),
    0,
    0,
    -h / 2,
  )
  const start = Math.atan2(outer[0].y, outer[0].x)
  const direction = Math.sign(T.ShapeUtils.area(outer))
  const pose = (t) => {
    const f = clamp((t - 0.1) / 0.76, 0, 1),
      p = outline(f)
    const lift = 1 - S(t, 0, 0.095) + S(t, 0.87, 0.988)
    const a = outline(f - 0.008),
      b = outline(f + 0.008)
    return {
      ...p,
      z: h / 2 + 0.07 + 34 * lift,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      active: t > 0.1 && t < 0.86,
    }
  }
  return {
    pose,
    update(t, p) {
      tool.position.set(p.x, p.y, p.z)
      tool.rotation.z = curve ? p.angle : 0.53
      const swept = T.MathUtils.euclideanModulo((Math.atan2(p.y, p.x) - start) * direction, tau)
      strip.material.uniforms.cut.value.set(start, direction, t <= 0.1 ? 0 : swept)
      strip.visible = t < 0.86
      drive(t)
      tool.visible = t < 0.99
    },
  }
}

export function drilling(parent, m, stock) {
  const { h, holes } = stock
  const tool = group(parent),
    body = group(tool)
  rod(body, m.blue, 7.32, 17, 0, 0, 16)
  rod(body, m.black, 7.27, 3.2, 0, 0, 26.05, 'z', 40, 6.2)
  rod(body, m.dark, 6.02, 6, 0, 0, 5.36)
  rod(body, m.spun, 4.39, 5.77, 0, 0, 0.13, 'z', 32, 5.16)
  for (let i = 0; i < 18; i++) {
    const a = (tau * i) / 18
    rod(body, m.dark, 0.36, 3.71, 4.57 * Math.cos(a), 4.57 * Math.sin(a), 0.84)
  }
  box(body, m.blue, 25, 8.3, 8.37, 17.5, 0, 18.39, 2.1)
  box(body, m.black, 14.71, 8.91, 4.12, 16.32, 0, 21.66, 1.66)
  box(body, m.orange, 4.6, 5.4, 3.78, 9, 0, 13.6, 0.86)
  box(body, m.blue, 4.74, 13.45, 16.31, 28.4, 0, 18.8, 1.28)
  box(body, m.black, 8.13, 14.6, 20, 33.49, 0, 18.8, 1.56)
  const bit = group(tool),
    stem = Math.max(19, h + 8)
  body.position.z = stem + 2
  body.rotation.z = 0.68
  rod(bit, m.gold, 0.64, stem, 0, 0, stem / 2)
  for (const sign of [-1, 1]) {
    const path = Array.from(
      { length: 56 },
      (_, i) =>
        new T.Vector3(sign * 0.67 * Math.cos(i * 0.4), sign * 0.67 * Math.sin(i * 0.4), (stem * i) / 55),
    )
    add(bit, new T.TubeGeometry(new T.CatmullRomCurve3(path), 55, 0.31, 6, false), m.gold)
  }
  const plugs = holes.map((hole) => {
    const cap = rod(parent, timber(0.2), hole.radius, h, hole.x, hole.y, 0)
    return cap
  })
  const points = holes.length ? holes : [{ x: 0, y: 0, radius: 0.65 }]
  const pose = (t) => {
    const u = t * points.length,
      i = Math.min(Math.floor(u), points.length - 1),
      a = u - i
    const p = points[i],
      next = points[i + 1] ?? p
    const depth = S(a, 0.17, 0.5) - S(a, 0.57, 0.82)
    const move = S(a, 0.8, 1)
    return {
      x: lerp(p.x, next.x, move),
      y: lerp(p.y, next.y, move),
      z: h / 2 + 10 - depth * (10 + h + 0.43),
      i,
      a,
      r: p.radius,
      active: depth > 0.59,
    }
  }
  return {
    pose,
    update(t, p) {
      tool.position.set(p.x, p.y, p.z)
      tool.visible = t < 0.995
      bit.rotation.z = t * 188
      bit.scale.x = bit.scale.y = p.r
      plugs.forEach((plug, i) => {
        const amount = i < p.i ? 1 : i > p.i ? 0 : S(p.a, 0.28, 0.5)
        plug.visible = amount < 0.999
        plug.scale.z = 1 - amount
        plug.position.z = (-amount * h) / 2
      })
    },
  }
}
