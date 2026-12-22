import * as T from 'three'
import { group, box, add } from '../mill/machine.js'
import { metalKit, finish } from '../mill/materials.js'

const basic = (color) => new T.MeshBasicMaterial({ color })
function repeat(parent, geometry, material, n, position) {
  const items = new T.InstancedMesh(geometry, material, n)
  const pose = new T.Object3D()
  for (let i = 0; i < n; i++) {
    pose.position.set(...position(i))
    pose.updateMatrix()
    items.setMatrixAt(i, pose.matrix)
  }
  parent.add(items)
  return items
}

// Parallel serrated supports are a single repeated mesh.
function fins(p) {
  const profile = new T.Shape()
  profile.moveTo(-100, -20)
  profile.lineTo(-100, -5)
  for (let i = 0; i < 40; i++) {
    profile.lineTo(-97.5 + 5 * i, 0)
    profile.lineTo(-95 + 5 * i, -5)
  }
  profile.lineTo(100, -20)
  profile.closePath()
  const fin = new T.ExtrudeGeometry(profile, { depth: 0.74, bevelEnabled: false })
  fin.rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
  const corners = fin.attributes.position
  const colors = new T.BufferAttribute(new Float32Array(corners.count * 3), 3)
  for (let i = 0; i < corners.count; i++) {
    const c = 0.012 + 0.185 * Math.exp(corners.getZ(i) * 0.19)
    colors.setXYZ(i, c, c * 0.91, c * 0.84)
  }
  fin.setAttribute('color', colors)
  const material = new T.MeshBasicMaterial({ vertexColors: true })
  repeat(p, fin, material, 24, (i) => [-110 + 9.5 * i, 0, 0])
}

function sparks(parent) {
  const n = 58,
    g = new T.BufferGeometry()
  const points = new T.BufferAttribute(new Float32Array(n * 6), 3).setUsage(T.DynamicDrawUsage)
  const colors = new T.BufferAttribute(new Float32Array(n * 6), 3)
  g.setAttribute('position', points)
  g.setAttribute('color', colors)
  const lines = new T.LineSegments(
    g,
    new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92 }),
  )
  parent.add(lines)
  lines.frustumCulled = false
  for (let i = 0; i < n; i++) {
    colors.setXYZ(i * 2, 1, 0.5, 0.03)
    colors.setXYZ(i * 2 + 1, 0.68, 0.19, 0.012)
  }
  return (on, t) => {
    lines.visible = on
    if (!on) return
    for (let i = 0; i < n; i++) {
      const age = (t * 114 + i * 0.618) % 1,
        burst = Math.floor(t * 114 + i * 0.618)
      const angle = 2.39 * i + burst * 0.47
      const speed = 9 + 18 * Math.sin(i * 4.618) ** 2
      for (let k = 0; k < 2; k++) {
        const s = Math.max(0, age - k * 0.21)
        points.setXYZ(
          2 * i + k,
          Math.cos(angle) * s * speed,
          Math.sin(angle) * s * speed,
          0.28 + (Math.max(0, 27 * s * (1 - s)) * (i % 7)) / 7,
        )
      }
    }
    points.needsUpdate = true
  }
}

export function cutter(host, height, metal) {
  const p = group(host)
  const m = metalKit()
  const green = basic(0x83f394),
    light = basic(0xb2dbff)
  const red = finish(0xbc2920),
    navy = finish(0x264671, 'paint', 0.21)
  const black = basic(0x101215),
    yellow = basic(0xfbdd3f)
  function disk(parent, mat, r, h, x, y, z, top = r, n = 18) {
    return add(parent, new T.CylinderGeometry(top, r, h, n).rotateX(Math.PI / 2), mat, x, y, z)
  }
  function screw(g, x, y, z, r = 0.66) {
    disk(g, m.steel, r, 0.23, x, y, z).rotation.x = Math.PI / 2
    disk(g, black, r * 0.57, 0.17, x, y - 0.15, z, r * 0.57, 6).rotation.x = Math.PI / 2
  }
  const holes = new T.CylinderGeometry(0.65, 0.65, 0.28, 12).rotateX(Math.PI / 2)
  box(p, m.dark, 229, 208, 18, 0, 0, -24, 0.83)
  box(p, m.dark, 229, 4, 14, 0, -101, -8)
  box(p, m.dark, 229, 5, 14, 0, 101, -8)
  fins(p)
  const moving = group(p)
  for (const s of [-1, 1]) {
    const x = 123 * s
    box(p, m.white, 18, 212, 36, x, 0, -15, 1.6)
    box(p, m.steel, 4, 206, 2.2, x + 3.5 * s, 0, 4.07, 0.33)
    repeat(p, holes, black, 22, (i) => [x + 3.5 * s, -99 + i * 9.4, 5.25])
    box(p, m.dark, 2.4, 203, 1.4, x - 3 * s, 0, 3.52)
    repeat(p, new T.BoxGeometry(2.4, 0.95, 0.5), basic(0x5b5961), 120, (i) => [
      x - 3 * s,
      -100 + i * 1.68,
      4.3,
    ])
    repeat(p, new T.BoxGeometry(0.3, 1.6, 12), black, 30, (i) => [132 * s, -47 + i * 3.45, -13])
    for (const t of [-1, 1]) disk(p, m.dark, 6, 6, x, t * 96, -36)
    box(moving, m.steel, 7, 28, 2.3, x + 3 * s, 0, 6.4, 0.53)
    const plate = new T.Shape()
    plate.moveTo(-13, 7)
    plate.lineTo(-13, 10)
    plate.lineTo(-6, 19)
    plate.lineTo(-6, 58)
    plate.lineTo(6, 58)
    plate.lineTo(13, 7)
    plate.closePath()
    const geo = new T.ExtrudeGeometry(plate, {
      depth: 4.6,
      bevelEnabled: true,
      bevelSize: 0.3,
      bevelThickness: 0.3,
      bevelSegments: 1,
    })
    geo.rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
    add(moving, geo, navy, x - 2.3, 0, 0)
    for (const z of [50, 55])
      for (const yy of [-3, 3])
        disk(moving, m.steel, 0.7, 0.31, x + 2.7 * s, yy, z).rotation.y = Math.PI / 2
    box(moving, m.dark, 5.4, 11.5, 11.5, x + 5.2 * s, 0, 14, 0.6)
    box(moving, m.steel, 2, 12, 12, x + 8.7 * s, 0, 14, 0.73)
    disk(moving, m.dark, 1.66, 0.75, x + 10 * s, 0, 14).rotation.y = Math.PI / 2
  }
  for (const x of [-76, 0, 76]) {
    box(p, navy, 74, 2.5, 23, x, -105, -20.5, 0.62)
    box(p, m.steel, 20, 2.4, 1.25, x, -107, -13.8, 0.5)
  }
  box(p, m.steel, 225, 4, 1, 0, -101, -1)
  repeat(p, new T.BoxGeometry(0.32, 1.95, 0.25), black, 92, (i) => [-108 + i * 2.375, -101, -0.43])
  disk(p, m.gold, 4.8, 2, 123, -106.5, -11).rotation.x = Math.PI / 2
  disk(p, red, 3.41, 3.4, 123, -108.3, -11).rotation.x = Math.PI / 2
  // Tilted display and support arm.
  disk(p, m.spun, 1.52, 27, 144, 78, -12).rotation.y = Math.PI / 2
  disk(p, m.spun, 1.52, 49, 157, 78, 11)
  const screen = group(p, 157, 78, 35)
  screen.rotation.x = 1.09
  box(screen, m.dark, 44, 28, 3, 0, 0, 0, 1)
  box(screen, m.iron, 40, 24, 0.3, 0, 0, 1.54)
  for (let i = 0; i < 3; i++) box(screen, light, 17 - 2 * i, 0.9, 0.25, -9 - i, 8 - i * 3.74, 1.77)
  box(screen, green, 34, 1.19, 0.26, 0, -8, 1.77)
  // Extruded rail, recirculating carriage, motor and moving drag chain.
  box(moving, m.steel, 243, 6, 8, 0, 0, 52, 0.53)
  box(moving, m.iron, 240, 1, 1.06, 0, -3, 52)
  box(moving, m.spun, 240, 1.5, 4.6, 0, -3.5, 50)
  repeat(moving, holes.clone().rotateX(Math.PI / 2), black, 21, (i) => [-113 + 11.3 * i, -4.31, 50])
  for (const s of [-1, 1]) box(moving, m.spun, 240, 1.85, 1.1, 0, s * 2, 56.4)
  const links = repeat(
    moving,
    new T.BoxGeometry(2.7, 6.4, 3.4),
    new T.MeshMatcapMaterial({ color: 0x393b42 }),
    62,
    (i) => [-96 + i * 3.1, 0, 59.2],
  )
  const spine = box(moving, m.black, 1, 5, 2, 0, 0, 59)
  const head = group(moving, 0, 0, 0)
  box(head, m.dark, 11, 9, 33, 0, -4.8, 43, 1)
  box(head, m.steel, 10, 9.3, 2, 0, -4.8, 59, 0.35)
  box(head, m.dark, 10, 9.3, 4, 0, -4.8, 62, 0.35)
  box(head, m.spun, 10, 9.3, 2, 0, -4.8, 65, 0.35)
  for (const x of [-3, 3]) {
    for (const y of [-7, -2]) disk(head, m.black, 0.59, 0.31, x, y, 66.06)
    for (const z of [32, 41, 54]) screw(head, x, -9.42, z)
  }
  const nozzle = group(head, 0, -15, height)
  box(nozzle, m.dark, 11, 11, 23, 0, 0, 25, 0.8)
  box(nozzle, m.spun, 15, 14, 4, 0, 0, 27, 0.53)
  disk(nozzle, m.spun, 3.8, 3, 0, 0, 37)
  disk(nozzle, m.steel, 2.3, 5, 0, 0, 40.5)
  const cable = new T.CubicBezierCurve3(
    new T.Vector3(0, -15, height + 43),
    new T.Vector3(0, -15, 70),
    new T.Vector3(0, -6, 71),
    new T.Vector3(0, -5, 66),
  )
  add(head, new T.TubeGeometry(cable, 24, 0.87, 8, false), yellow)
  for (const x of [-5.55, 5.55]) screw(nozzle, x, -7.13, 27, 1)
  disk(nozzle, green, 0.59, 0.27, 0, -5.64, 32).rotation.x = Math.PI / 2
  disk(nozzle, yellow, 2.85, 0.13, 0, -5.65, 19, 2.85, 3).rotation.x = Math.PI / 2
  disk(nozzle, m.dark, 0.94, 0.23, 0, -5.67, 19).rotation.x = Math.PI / 2
  disk(nozzle, m.gold, 5.6, 2.4, 0, 0, 13.4, 5.6, 8)
  disk(nozzle, m.spun, 2.72, 6.5, 0, 0, 9, 5.4)
  disk(nozzle, m.steel, 2.7, 2, 0, 0, 5)
  disk(nozzle, finish(0xc37543), 0.72, 2.9, 0, 0, 2.6, 2.23)
  const ray = disk(nozzle, basic(0xff751b), 0.47, 1.4, 0, 0, 0.72)
  const flash = metal ? sparks(nozzle) : null
  const glow = add(
    nozzle,
    new T.PlaneGeometry(18, 18),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader:
        'varying vec2 p;void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 p;void main(){float d=length(p);gl_FragColor=vec4(1.,.17,.006,exp(-d*7.)+1.-smoothstep(.01,.12,d));}',
    }),
    0,
    0,
    0.25,
  )
  function update(x, y, on, progress) {
    moving.position.y = y + 15
    head.position.x = x
    links.count = Math.max(0, Math.min(62, Math.round((x + 96) / 3.1)))
    spine.scale.x = Math.max(0.01, x + 96)
    spine.position.x = (x - 96) / 2
    glow.visible = ray.visible = on
    flash?.(on, progress)
    glow.scale.setScalar(1 + 0.16 * Math.sin(progress * 1900))
  }
  return { root: p, update }
}
