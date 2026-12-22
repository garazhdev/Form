import * as T from 'three'
import { group, add, box } from '../../mill/machine.js'
import { rod } from './cutters.js'
import { timber } from './stock.js'
const { lerp, smoothstep: S } = T.MathUtils

function displayLength(mm, inches, unit = true) {
  if (!inches) return +mm.toFixed(2) + (unit ? ' mm' : '')
  const n = Math.round((mm / 25.4) * 16),
    whole = Math.floor(n / 16)
  let a = n % 16,
    b = 16
  while (a && a % 2 === 0) {
    a /= 2
    b /= 2
  }
  const value = a ? (whole ? whole + '-' : '') + a + '/' + b : String(whole)
  return value + (unit ? ' in' : '')
}

function tag(parent, text, x, y) {
  const c = document.createElement('canvas')
  c.width = 360
  c.height = 80
  const ctx = c.getContext('2d')
  ctx.font = '500 41px system-ui'
  const w = Math.min(360, ctx.measureText(text).width + 45)
  ctx.fillStyle = '#216cb4'
  ctx.beginPath()
  ctx.roundRect(180 - w / 2, 0, w, 80, 18)
  ctx.fill()
  ctx.fillStyle = 'white'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 180, 40, 335)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  const sprite = new T.Sprite(
    new T.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false }),
  )
  sprite.position.set(x, y, 3.4)
  sprite.scale.set(25.2, 5.6, 1)
  sprite.renderOrder = 8
  parent.add(sprite)
}

export function marking(parent, m, { length, depth, w, d, h, holes }, units) {
  const imperial = /in|imperial|us/i.test(units)
  const root = group(parent, 0, 0, h / 2 + 0.37)
  const pen = new T.LineBasicMaterial({ color: 0x244d84 })
  const points = [],
    tick = (x, y) => new T.Vector3(x, y, 0.62)
  function rule(a, mm, side) {
    const at = (f, k) => (side ? [k - w / 2 - 5, a * (f - 0.5)] : [a * (f - 0.5), d / 2 + 5 - k])
    const [x, y] = at(0.5, 0)
    box(root, m.steel, side ? 8 : a + 24, side ? a + 21 : 8, 0.83, x, y, 0, 0.23)
    const raw = imperial ? mm / 25.4 : mm,
      step = imperial ? (raw > 28 ? 0.25 : 0.125) : raw > 365 ? 10 : raw > 160 ? 5 : 1
    const dist = Math.max(step, Math.ceil(raw / 220 / step) * step)
    for (let i = 0; i <= raw / dist; i++) {
      const f = (i * dist) / raw
      const major = i % (imperial ? 4 : 5) === 0
      points.push(tick(...at(f, 3.95)), tick(...at(f, major ? -1.7 : i % 2 ? 0.99 : 0.15)))
    }
    for (const f of [0, 1]) {
      if (side && f === 0 && d < 30) continue
      tag(root, f ? displayLength(mm, imperial) : '0', ...at(f, -5.6))
    }
  }
  rule(w, length, false)
  rule(d, depth, true)
  root.add(
    new T.LineSegments(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color: 0x303743 }),
    ),
  )
  const pencil = group(root)
  pencil.rotation.y = 0.58
  rod(pencil, m.black, 0.041, 1.36, 0, 0, 0.68, 'z', 8, 0.57)
  rod(pencil, m.wood, 0.57, 3.4, 0, 0, 3.06, 'z', 8, 1.94)
  rod(pencil, new T.MeshBasicMaterial({ color: 0xe4b316 }), 1.95, 25, 0, 0, 17.2, 'z', 6)
  rod(pencil, m.gold, 2, 3.11, 0, 0, 31.18)
  rod(pencil, new T.MeshBasicMaterial({ color: 0xf28491 }), 1.9, 2.83, 0, 0, 34.14)
  const path = [
    [-w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
    [w / 2, -d / 2],
    [-w / 2, -d / 2],
  ]
  const traces = [path]
  let previous = -Infinity
  for (const { x, y, radius } of holes.slice(0, 16)) {
    traces.push([
      [x, d / 2],
      [x, y],
      [x + radius, y],
      ...Array.from({ length: 36 }, (_, i) => {
        const a = ((i + 1) * Math.PI) / 18
        return [x + radius * Math.cos(a), y + radius * Math.sin(a)]
      }),
    ])
    if (x - previous > 26 && x > -w / 2 + 22 && x < w / 2 - 22) {
      tag(root, displayLength(length * (x / w + 0.5), imperial, false), x, d / 2 + 11)
      previous = x
    }
  }
  const lines = traces.map((trace) => {
    const pts = trace.map(([x, y]) => new T.Vector3(x, y, 0.26))
    const line = new T.Line(new T.BufferGeometry().setFromPoints(pts), pen)
    root.add(line)
    return { line, pts }
  })
  return {
    update(t) {
      const progress = S(t, 0.025, 0.92) * lines.length
      for (let i = 0; i < lines.length; i++) {
        const { line, pts } = lines[i],
          u = T.MathUtils.clamp(progress - i, 0, 1) * (pts.length - 1)
        const j = Math.min(pts.length - 2, Math.floor(u))
        const v = pts[j].clone().lerp(pts[j + 1], u - j)
        pts.forEach((p, k) => line.geometry.attributes.position.setXYZ(k, p.x, p.y, p.z))
        line.geometry.attributes.position.setXYZ(j + 1, v.x, v.y, v.z)
        line.geometry.attributes.position.needsUpdate = true
        line.geometry.setDrawRange(0, j + 2)
        if (i === Math.min(lines.length - 1, Math.floor(progress))) pencil.position.copy(v)
      }
      pencil.position.z += 12 * (1 - S(t, 0, 0.085) + S(t, 0.91, 0.99))
      root.visible = t < 0.995
    },
  }
}

export function joining(parent, m, { w, d, h, geo }) {
  const stack = h > d * 0.6,
    span = stack ? h : d
  const pieces = stack ? 2 : 3
  const bottle = group(parent)
  bottle.rotation.x = stack ? 0.18 : 0.39
  bottle.rotation.y = -0.27
  rod(bottle, m.orange, 0.6, 8, 0, 0, 4, 'z', 14, 2.49)
  rod(bottle, m.orange, 3.56, 2.44, 0, 0, 8.7, 'z', 22)
  rod(bottle, m.white, 3.1, 4.7, 0, 0, 11.95, 'z', 22, 5.51)
  rod(bottle, m.white, 5.51, 15, 0, 0, 21.75)
  rod(bottle, m.blue, 5.61, 8, 0, 0, 21.75)
  rod(bottle, m.gold, 5.62, 1.35, 0, 0, 24.95)
  const wood = []
  for (let i = 0; i < pieces; i++) {
    const mat = timber(17 * i, 0.97 + i * 0.022)
    const lo = span * (i / pieces - 0.5),
      hi = lo + span / pieces
    mat.uniforms.slice.value.set(lo, hi)
    mat.uniforms.axis.value = +stack
    const piece = group(parent)
    add(piece, geo, mat)
    const side = timber(17 * i, 0.95)
    for (const edge of [lo, hi])
      if (Math.abs(edge) < span * 0.49) {
        box(piece, side, w, stack ? d : 0.08, stack ? 0.08 : h, 0, stack ? 0 : edge, stack ? edge : 0)
      }
    const bead = (stack ? i === 0 : i > 0)
      ? rod(
          piece,
          m.white,
          Math.min(0.73, h * 0.135),
          w * 0.96,
          0,
          stack ? 0 : lo - 0.35,
          stack ? hi + 0.35 : 0,
          'x',
          10,
        )
      : null
    wood.push({ piece, bead })
  }
  const clamps = []
  for (const x of [-w * 0.34, 0, w * 0.34]) {
    const root = group(parent, x, 0, 0)
    const half = span / 2
    if (stack) root.rotation.x = -Math.PI / 2
    const z = -(stack ? d : h) / 2 - 4
    box(root, m.dark, 3.7, span + 47, 3.83, 0, 0, z, 0.31)
    for (const s of [-1, 1]) {
      box(root, m.blue, 7, 5.2, 12 - z, 0, s * (half + (s > 0 ? 4 : 11)), z / 2 + 3, 1.2)
      rod(root, m.dark, 3.82, 1.34, 0, s * (half + 0.63), 0, 'y')
    }
    rod(root, m.spun, 1.26, 19, 0, -half - 10, 0, 'y')
    const grip = rod(root, m.orange, 3.13, 12, 0, -half - 23, 0, 'y', 12)
    box(grip, m.dark, 1, 10, 0.45, 0, 0, 3.14, 0.12)
    clamps.push({ root, grip })
  }
  return {
    update(t) {
      const close = S(t, 0.41, 0.63)
      const active = stack ? 0 : t < 0.206 ? 1 : 2
      bottle.visible = t < 0.45
      wood.forEach(({ piece, bead }, i) => {
        piece.position[stack ? 'z' : 'y'] = (i - (pieces - 1) / 2) * 11 * (1 - close)
        if (stack && i === 1) piece.position.y = (1 - close) * (d + 9)
        if (bead) {
          const start = stack ? 0.03 : 0.023 + (i - 1) * 0.19
          const f = S(t, start, start + (stack ? 0.34 : 0.175))
          const direction = i === 1 ? 1 : -1
          bead.scale.x = f
          bead.position.x = direction * (f - 1) * w * 0.48
          bead.visible = t < 0.602 && f > 0
          if (i === active) {
            bottle.position.copy(piece.position).add(bead.position)
            bottle.position.x = direction * (2 * f - 1) * w * 0.48
            bottle.position.z += 28 * S(t, 0.391, 0.45)
          }
        }
      })
      clamps.forEach(({ root, grip }, i) => {
        const amount = S(t, 0.5 + i * 0.048, 0.659 + i * 0.048) - S(t, 0.867, 0.992)
        root.visible = amount > 0.01
        root.position[stack ? 'y' : 'z'] = -84 * (1 - amount)
        const tightened = S(t, 0.65 + i * 0.045, 0.736 + i * 0.045) - S(t, 0.837, 0.891)
        grip.rotation.y = tightened * Math.PI * 3
        grip.position.y = -span / 2 - 26 + 3 * tightened
      })
    },
  }
}
