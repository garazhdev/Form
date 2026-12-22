import * as T from 'three'
import { add, group, box } from '../mill/machine.js'
import { brass } from './profile.js'
const { smoothstep: S, clamp } = T.MathUtils
const tau = 2 * Math.PI

// Turn a local Z cylinder onto the spindle axis.
function bar(parent, mat, r, h, x, y = 0, z = 0, n = 80) {
  const geo = new T.CylinderGeometry(r, r, h, n).rotateX(Math.PI / 2)
  const obj = add(parent, geo, mat, x, y, z)
  obj.rotation.y = Math.PI / 2
  return obj
}
function chuck(root, m, R, H) {
  const x = -H / 2 - 17,
    thick = R + 25
  const spin = group(root, x)
  box(root, m.blue, 46, thick * 2.1, 130, x - 45, 0, -16, 3)
  bar(spin, m.dark, thick - 4, 8, -23)
  bar(spin, m.spun, thick, 20, -11)
  bar(spin, m.steel, thick - 0.7, 2, -0.66)
  bar(spin, m.iron, thick - 1, 1.2, 0.45)
  bar(spin, m.dark, R + 4, 1, 1.1)
  bar(spin, brass(true), R + 1, 17.1, 8.51)
  for (let i = 0; i < 3; i++) {
    const jaw = group(spin)
    jaw.rotation.x = (i * tau) / 3
    box(jaw, m.black, 3, 13, thick - R + 1, 1.2, 0, (R + thick) / 2, 0.26)
    for (let k = 0; k < 3; k++) {
      const width = 13 - 3.8 * k
      box(jaw, m.steel, width, 11, 8, 1.8 + width / 2, 0, R + 5 + 8 * k, 0.32)
    }
    const bolt = group(jaw)
    bolt.rotation.x = Math.PI / 3
    bar(bolt, m.dark, 4.2, 1.2, 1, 0, thick - 8, 28)
    bar(bolt, m.black, 2.33, 0.56, 1.61, 0, thick - 8, 6)
    const key = bar(bolt, m.dark, 6, 0.85, -11, 0, thick - 0.12)
    key.rotation.y = 0
    box(bolt, m.black, 5, 5, 1, -11, 0, thick, 0.15)
  }
  for (const s of [-1, 1]) {
    box(root, m.iron, 236, 18, 10, 23, s * 33, -64, 1)
    box(root, m.steel, 236, 13, 2, 23, s * 33, -58, 1)
  }
  return spin
}

function carriage(root, m, bore) {
  const saddle = group(root)
  box(saddle, m.iron, 53, 96, 9, 0, 0, -53, 1.45)
  box(saddle, m.steel, 31, 98, 6.6, 0, 0, -46.1, 1)
  box(saddle, m.blue, 54, 20, 16, 0, -43, -61, 1)
  const tool = group(saddle)
  box(tool, m.iron, 39, 26, 14, 0, 0, -35, 0.51)
  box(tool, m.steel, 40, 25, 11, 0, 0, -23.1, 0.4)
  for (const x of [-13, 0, 13])
    bar(tool, m.dark, 1.3, 1.6, x, -12.64, -23, 10).rotation.set(Math.PI / 2, 0, 0)
  bar(tool, m.spun, 5, 4, 22, 0, -23)
  bar(tool, m.steel, 2, 5, 26, 0, -23)
  box(tool, m.black, 21, 20, 2, 0, 0, -16.8, 0.33)
  box(tool, m.dark, 19.5, 18.4, 14, 0, 0, -8.4, 0.4)
  box(tool, m.dark, 20.7, 19, 3, 0, 0, -1.7, 0.25)
  for (let i = 0; i < 8; i++) {
    const x = 8 * Math.cos((i * tau) / 8),
      y = 7.5 * Math.sin((i * tau) / 8)
    bar(tool, m.spun, 1.2, 1.6, x, y, 0.45, 16).rotation.y = 0
    bar(tool, m.dark, 0.92, 1.6, x, y, 1.96, 6).rotation.y = 0
  }
  bar(tool, m.spun, 4.5, 1.7, 0, 0, 0.8).rotation.y = 0
  bar(tool, m.spun, 3.5, 4.5, 0, 0, 3.8).rotation.y = 0
  bar(tool, m.spun, 1.1, 14, 8, 0, 4.1)
  bar(tool, m.dark, 1.97, 5.8, 16, 0, 4.1)
  const blade = group(tool)
  box(blade, m.dark, 5, 29, 6, 2.5, 16.6, -3.6, 0.16)
  box(blade, m.gold, 3.7, 3.2, 1.65, 1.47, 30.45, -0.48, 0.13).rotation.z = 0.36
  const drill = group(tool)
  if (bore) {
    const path = new T.Shape()
    for (let i = 0; i < 64; i++) {
      const a = (i * tau) / 64,
        r = bore * (0.65 + 0.33 * Math.min(1, (i % 32) / 19))
      if (i) path.lineTo(r * Math.cos(a), r * Math.sin(a))
      else path.moveTo(r, 0)
    }
    path.closePath()
    const geo = new T.ExtrudeGeometry(path, { depth: 43, steps: 44, bevelEnabled: false })
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        s = p.getZ(i) * 0.151
      p.setXY(i, x * Math.cos(s) - y * Math.sin(s), x * Math.sin(s) + y * Math.cos(s))
    }
    geo.computeVertexNormals()
    add(drill, geo, m.gold, -48, 0, 0).rotation.y = Math.PI / 2
    bar(drill, m.black, bore + 1.1, 6, -9)
  }
  return (x, y, drilling) => {
    saddle.position.x = x + (drilling ? 48 : 0)
    tool.position.y = drilling ? 0 : y - 32
    blade.visible = !drilling
    drill.visible = drilling
  }
}

function shavings(root) {
  const points = [],
    indices = []
  for (let i = 0; i <= 48; i++) {
    const a = (i * tau) / 16
    for (const k of [-0.31, 0.31]) points.push(0.89 * Math.cos(a), 0.89 * Math.sin(a), i * 0.137 + k)
    const j = i * 2
    if (i) indices.push(j - 2, j, j + 1, j - 2, j + 1, j - 1)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const chips = new T.InstancedMesh(
    geo,
    new T.MeshMatcapMaterial({ color: 0xffde95, side: T.DoubleSide }),
    42,
  )
  chips.frustumCulled = false
  root.add(chips)
  const obj = new T.Object3D()
  const rand = (i) => T.MathUtils.euclideanModulo(Math.sin(i * 41.47) * 9438.42, 1)
  return (t, path) => {
    let count = 0
    for (let i = Math.floor(t * 850); i > t * 850 - 41; i--) {
      const { x, y, active } = path(i / 850)
      if (!active) continue
      const s = (t - i / 850) * 22
      obj.position.set(
        x + (rand(i) - 0.31) * 82 * s,
        y - (rand(i + 71) - 0.23) * 73 * s,
        (rand(i + 204) * 95 + 11) * s - 174 * s * s,
      )
      obj.rotation.set(s * i, s * 12 + i, s * 6)
      obj.scale.setScalar(rand(i + 69) * 0.86 + 0.43)
      obj.updateMatrix()
      chips.setMatrixAt(count++, obj.matrix)
    }
    chips.count = count
    chips.instanceMatrix.needsUpdate = true
  }
}

export function machine(parent, m, profile) {
  const { R, H, bore, at } = profile,
    root = group(parent)
  const spin = chuck(root, m, R, H)
  const feed = carriage(root, m, bore),
    chips = shavings(root)
  const allowance = bar(root, brass(true), R + 1, H, 0)
  const core = bar(root, brass(), Math.max(0.01, bore + 0.018), H, 0)
  function path(t) {
    const f = clamp((t - 0.308) / 0.166, 0, 1)
    let x = H * (0.5 - f),
      y = -at(f)
    const drilling = bore > 0 && t > 0.494 && t < 0.582
    if (drilling) {
      x = H / 2 + 10 - 27 * (S(t, 0.498, 0.533) - S(t, 0.548, 0.572))
      y = 0
    } else if (t > 0.494) {
      x = -H / 2 + 3 * (1 - S(t, 0.578, 0.619))
      y = -R - 13 + 16 * (S(t, 0.577, 0.613) - S(t, 0.628, 0.658))
    } else {
      x += 8 * (1 - S(t, 0.282, 0.308))
      y -= 13 * (1 - S(t, 0.282, 0.308) + S(t, 0.472, 0.487))
    }
    return {
      x,
      y,
      f,
      drilling,
      active: (t > 0.308 && t < 0.47) || (drilling && x < H / 2) || (t > 0.606 && t < 0.626),
    }
  }
  return {
    root,
    update(t) {
      const { x, y, f, drilling } = path(t)
      allowance.visible = f < 1
      allowance.scale.z = Math.max(0.001, 1 - f)
      allowance.position.x = (-f * H) / 2
      const drilled = S(t, 0.505, 0.543)
      core.visible = bore > 0 && drilled < 1
      core.position.x = (-drilled * H) / 2
      core.scale.z = Math.max(0.001, 1 - drilled)
      const slide = bore ? S(t, 0.468, 0.494) - S(t, 0.582, 0.607) : 0
      if (drilling) feed(x, y, true)
      else feed(T.MathUtils.lerp(x, H / 2 + 58, slide), T.MathUtils.lerp(y, 32, slide), false)
      spin.rotation.x = (t - 0.28) * 193
      chips(t, path)
      return spin.rotation.x
    },
  }
}
