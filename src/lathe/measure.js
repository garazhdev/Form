import * as T from 'three'
import { add, box, group } from '../mill/machine.js'

function label(parent, text, x, y) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 80
  const ctx = canvas.getContext('2d')
  ctx.font = '500 43px system-ui'
  const w = ctx.measureText(text).width + 38
  ctx.fillStyle = '#2167af'
  ctx.beginPath()
  ctx.roundRect(128 - w / 2, 1, w, 78, 19)
  ctx.fill()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#fff'
  ctx.fillText(text, 128, 39)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false, depthWrite: false }))
  sprite.scale.set(10.6, 3.31, 1)
  sprite.position.set(x, y, 2.8)
  sprite.renderOrder = 6
  parent.add(sprite)
}

export function measuring(parent, m, { R, H, marks, diameter }) {
  const root = group(parent, 0, 0, H / 2 + 2.3),
    rulers = group(root, 0, 0, 9)
  const d = R + 6
  box(rulers, m.steel, 2 * d + 6, 4.8, 0.45, 0, d, 0.1, 0.12)
  box(rulers, m.steel, 4.8, 2 * d + 0.6, 0.45, -d, -1.96, 0.1, 0.12)
  const ticks = [],
    v = (x, y, z = 0.38) => new T.Vector3(x, y, z)
  const unit = 10 ** Math.floor(Math.log10(diameter / 20))
  const divisions = diameter / unit > 80 ? unit * 5 : unit
  const length = diameter / divisions
  for (let i = 0; i <= length; i++) {
    const a = R * ((2 * i) / length - 1),
      h = i % 5 === 0 ? 2.8 : 1.3
    ticks.push(v(a, d - 2.38), v(a, d - 2.38 + h), v(-d + 2.38, a), v(-d + 2.38 - h, a))
  }
  rulers.add(
    new T.LineSegments(
      new T.BufferGeometry().setFromPoints(ticks),
      new T.LineBasicMaterial({ color: 0x24272c }),
    ),
  )
  for (const f of [0, 0.5, 1]) {
    const value = Number((f * diameter).toFixed(2)) + (f === 1 ? ' mm' : '')
    label(rulers, value, (2 * f - 1) * R, d + 1.8)
    label(rulers, value, -d - 1.4, (2 * f - 1) * R)
  }
  const pencil = group(root)
  pencil.rotation.y = 0.53
  const cone = (mat, a, b, z, h, n = 16) => {
    const item = add(pencil, new T.CylinderGeometry(b, a, h, n), mat, 0, 0, z + h / 2)
    item.rotation.x = Math.PI / 2
  }
  cone(m.black, 0.03, 0.32, 0, 0.97)
  cone(m.wood, 0.32, 1.03, 0.97, 2.37)
  cone(new T.MeshBasicMaterial({ color: 0xf2c019 }), 1.02, 1.02, 3.34, 16.1, 6)
  cone(m.gold, 1.05, 1.05, 19.44, 2)
  cone(new T.MeshBasicMaterial({ color: 0xe57c78 }), 0.98, 0.98, 21.44, 1.78)
  const paths = [
    [v(-d, 0, 9.5), v(0, 0, 9.5)],
    [v(0, d, 9.5), v(0, 0, 9.5)],
  ]
  for (const r of marks)
    paths.push(
      Array.from({ length: 129 }, (_, i) =>
        v(r * Math.cos((i * Math.PI) / 64), r * Math.sin((i * Math.PI) / 64), 2),
      ),
    )
  const pen = new T.LineBasicMaterial({ color: 0x3b6393 })
  const lines = paths.map((points) => {
    const line = new T.Line(new T.BufferGeometry().setFromPoints(points), pen)
    root.add(line)
    return line
  })
  return (t) => {
    root.visible = t < 0.28
    root.position.z = H / 2 + 2.3 + 94 * T.MathUtils.smoothstep(t, 0.249, 0.28)
    const u = T.MathUtils.clamp((t - 0.026) / 0.218, 0, 1) * paths.length
    const i = Math.min(paths.length - 1, Math.floor(u))
    const path = paths[i],
      a = (u - i) * (path.length - 1),
      j = Math.min(path.length - 2, Math.floor(a))
    pencil.position.lerpVectors(path[j], path[j + 1], a - j)
    lines.forEach((line, k) => line.geometry.setDrawRange(0, k < i ? paths[k].length : k === i ? j + 2 : 0))
  }
}
