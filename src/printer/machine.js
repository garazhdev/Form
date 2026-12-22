import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Three independent linear stages. Local Z=0 is the surface of the spring steel sheet.
export function createPrinter(T, scene) {
  const tau = Math.PI * 2,
    both = [-1, 1]
  const vec = (...p) => new T.Vector3(...p)
  const material = (color, metalness = 0.06, roughness = 0.52, extra = {}) =>
    new T.MeshStandardMaterial({ color, metalness, roughness, ...extra })
  const charcoal = material(0x232731),
    slot = material(0x0d1016),
    dark = material(0x17181c)
  const white = material(0xeeeae2),
    black = material(0x010205),
    rim = material(0x4b4d56)
  const steel = material(0xe4e6ec, 0.24, 0.37),
    red = material(0xd12b37),
    brass = material(0xeab647, 0.28, 0.29)
  const light = material(0xc9cbcc, 0.12, 0.4),
    copper = material(0xd67854, 0.15, 0.47),
    blue = material(0x415270)
  const led = new T.MeshBasicMaterial({ color: 0x9edbff }),
    screen = new T.MeshBasicMaterial({ color: 0x353640 })
  const green = new T.MeshBasicMaterial({ color: 0x6bff94 })
  function put(p, obj, x = 0, y = 0, z = 0) {
    p.add(obj)
    obj.position.set(x, y, z)
    return obj
  }
  const group = (p, ...xyz) => put(p, new T.Group(), ...xyz)
  function add(p, m, geo, ...xyz) {
    const mesh = put(p, new T.Mesh(geo, m), ...xyz)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  const box = (p, m, x, y, z, w, d, h, r) =>
    add(p, m, r ? new RoundedBoxGeometry(w, d, h, 1, r) : new T.BoxGeometry(w, d, h), x, y, z)
  const cyl = (p, m, x, y, z, r, h, n = 24, top = r) =>
    add(p, m, new T.CylinderGeometry(top, r, h, n).rotateX(Math.PI / 2), x, y, z)
  const front = (...args) => {
    const a = cyl(...args)
    a.rotation.x = Math.PI / 2
    return a
  }
  const ring = (p, m, x, y, z, r, w, n = 36) => add(p, m, new T.TorusGeometry(r, w, 6, n), x, y, z)
  function bolt(p, x, y, z, r = 1) {
    cyl(p, steel, x, y, z, r, 0.48, 14)
    cyl(p, slot, x, y, z + 0.25, r * 0.56, 0.08, 6)
  }
  // Combine rigid subassemblies by material once rather than drawing hundreds
  // of separate fasteners, vents, windings and bearing holes on every frame.
  function batch(p) {
    const buckets = new Map()
    for (const m of [...p.children]) {
      if (!m.isMesh) continue
      m.updateMatrix()
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry
      g.applyMatrix4(m.matrix)
      if (!buckets.has(m.material)) buckets.set(m.material, [])
      buckets.get(m.material).push(g)
      p.remove(m)
      if (g !== m.geometry) m.geometry.dispose()
    }
    for (const [m, gs] of buckets) {
      const merged = mergeGeometries(gs)
      add(p, m, merged)
      gs.forEach((g) => g.dispose())
    }
  }

  const machine = group(scene)
  const base = group(machine),
    frame = group(machine),
    Z = group(machine),
    Y = group(Z),
    X = group(Y),
    frontMount = group(frame)
  machine.name = 'Filament printer'
  frame.name = 'Enclosure rails'
  X.name = 'Hot end'
  box(base, charcoal, 0, 0, -19.3, 258, 218, 18, 2.3)
  box(base, material(0xbabcc1), 0, 0, -9.6, 260, 220, 2.2, 1.08)
  for (let i = 0; i < 23; i++) box(base, black, -103 + i * 3.8, -109.04, -19.5, 1.55, 0.2, 10.4)
  for (const s of both) {
    for (let i = 0; i < 33; i++) box(base, black, s * 129.02, -70 + i * 4, -19.5, 0.19, 1.56, 10.4)
    for (let i = 0; i < 5; i++) bolt(base, s * 117, -73 + i * 36, -8.39, 1.12)
    for (const t of both) {
      cyl(base, black, s * 117, t * 96, -29.25, 7, 3)
      cyl(base, red, s * 100, t * 80, -6.36, 6.2, 4.3, 30)
      cyl(base, dark, s * 100, t * 80, -4, 5.6, 0.84)
    }
  }
  const display = group(machine, 89, -115, -14)
  display.rotation.x = 0.96
  box(display, dark, 0, 0, 0, 35, 19, 2.45, 0.85)
  box(display, screen, 0, 0, 1.31, 32.7, 16.7, 0.25, 0.1)
  for (let i = 0; i < 3; i++) box(display, led, -7.5 - i, 5.2 - i * 2.8, 1.49, 12 - i * 2, 0.68, 0.08)
  box(display, rim, 0, -5.5, 1.49, 28, 1.17, 0.1)
  const progress = box(display, green, 0, -5.5, 1.56, 28, 1.17, 0.12)
  progress.geometry.translate(14, 0, 0)
  progress.position.x = -14

  // Speckled powder-coated plate. Each cell of this tile is generated locally.
  const map = new Uint8Array(256 * 256 * 4)
  let seed = 50542
  for (let i = 0; i < map.length; i += 4) {
    seed = (seed * 16807) % 2147483647
    const d = (seed / 2147483647) * 58 - 29
    map.set([154 + d, 133 + d, 91 + d, 255], i)
  }
  const grain = new T.DataTexture(map, 256, 256)
  grain.colorSpace = T.SRGBColorSpace
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.repeat.set(4, 3.2)
  grain.magFilter = T.LinearFilter
  grain.minFilter = T.LinearMipmapLinearFilter
  grain.generateMipmaps = grain.needsUpdate = true
  const gold = material(0xffffff, 0.07, 0.78, { map: grain })
  box(base, light, 0, 0, -2.17, 211, 171, 3, 1)
  box(base, slot, 0, 0, -0.85, 209.9, 169.9, 0.55, 0.23)
  box(base, gold, 0, 0, -0.34, 210, 170, 0.68, 0.31)
  box(base, gold, 0, -86.6, -0.4, 41, 4, 0.7, 0.32)
  box(base, white, -4, -81.7, 0.03, 104, 0.57, 0.05)
  for (const s of both)
    for (const t of both) {
      box(base, white, s * 98, t * 81, 0.034, 6, 0.32, 0.05)
      box(base, white, s * 101, t * 78, 0.034, 0.32, 6, 0.05)
    }
  batch(base)

  // Slotted square extrusions run along their local Z axis.
  function rail(p, x, y, z, len, axis) {
    const rail = group(p, x, y, z)
    if (axis === 'x') rail.rotation.y = Math.PI / 2
    if (axis === 'y') rail.rotation.x = Math.PI / 2
    box(rail, slot, 0, 0, 0, 6.5, 6.5, len)
    for (const a of both)
      for (const b of both) {
        box(rail, charcoal, a * 2.49, b * 2.49, 0, 3.1, 3.1, len)
        box(rail, rim, a * 3.82, b * 3.82, 0, 0.42, 0.42, len)
      }
    batch(rail)
  }
  for (const s of both) {
    for (const t of both) {
      const p = t === 1 ? base : frame
      const x = s * 123,
        y = t * 103
      rail(p, x, y, 75.75, 168.5, 'z')
      bolt(p, x, y, 160, 1.45)
      box(p, steel, x - 4.55 * s, y, 73, 1.5, 4.5, 153)
      box(p, steel, x, y - 4.55 * t, 73, 4.5, 1.5, 153)
      for (let i = 0; i < 12; i++) front(p, slot, x, y - 5.38 * t, 3 + i * 12.8, 0.79, 0.19, 12)
      const mountX = s * 116,
        stage = t === -1 ? frontMount : Z
      box(stage, red, mountX, y, 20, 9, 11, 15, 0.72)
      for (const a of both)
        for (const b of both) {
          front(stage, steel, mountX + 2.7 * a, y - 5.58, 20 + b * 4.65, 0.72, 0.25, 12)
          front(stage, slot, mountX + 2.7 * a, y - 5.75, 20 + b * 4.65, 0.38, 0.15, 6)
        }
    }
    rail(frame, s * 123, 0, 156, 198, 'y')
    rail(frame, 0, s * 103, 156, 238, 'x')
    const x = 116 * s
    box(Z, charcoal, x, 0, 19.3, 6.1, 196, 6)
    box(Z, steel, x, 0, 22.5, 4.5, 196, 1.48)
    box(Z, slot, x - 3.42 * s, 0, 20, 0.7, 192, 2.5)
    for (let i = 0; i < 17; i++) cyl(Z, black, x, -92 + i * 11.5, 23.3, 0.79, 0.19, 12)
    box(Z, dark, x, 103, 30, 9.5, 9, 6.5, 0.5)
    box(Z, steel, x, 103, 33.5, 9.65, 9.3, 1.55, 0.38)
    for (const a of both) for (const b of both) bolt(Z, x + 3 * a, 103 + 3 * b, 34.4, 0.65)
    // Pulleys on the two moving carriages.
    box(Y, charcoal, x, 8.5, 25, 9.4, 10.4, 7.4, 0.62)
    cyl(Y, steel, x, 8.5, 29.55, 2.8, 1.55)
    bolt(Y, x, 8.5, 30.5, 1.43)
  }
  box(Y, charcoal, 0, 8.5, 25, 223.5, 5.5, 6.3)
  box(Y, rim, 0, 7.5, 28.14, 223, 0.62, 0.34)
  box(Y, steel, 0, 5.25, 25, 223, 1.65, 3.95)
  box(Y, black, 0, 9.4, 29.6, 232, 0.68, 2.36)
  for (let i = 0; i < 20; i++) front(Y, slot, -103 + i * 10.85, 4.34, 25, 0.73, 0.22, 12)
  for (const p of [base, frame, frontMount, Y, Z]) batch(p)
  // Keep the print path legible as the beam passes across the sheet.
  for (const g of [frame, Y, Z])
    g.traverse((m) => {
      if (m.isMesh) m.castShadow = false
    })

  // Hot end, cooling duct, heat sink, feeder, drive wheel and fan guard.
  box(X, red, 0, 4, 25, 20, 2.7, 6, 0.27)
  box(X, steel, 0, 3.68, 25, 18, 2.8, 6.2, 0.27)
  box(X, charcoal, 0, 0, 19, 15.8, 7.5, 20, 0.68)
  box(X, white, 0, -4.2, 19, 16.2, 3.3, 21.4, 1.63)
  box(X, led, 0, -5.91, 27.2, 4.8, 0.2, 0.51)
  for (const side of both) {
    for (let i = 0; i < 8; i++) box(X, black, side * 7.94, 0.45, 13 + i * 1.57, 0.21, 5.85, 0.75)
    for (const j of both) front(X, dark, side * 5.75, -5.93, 19 + j * 5.8, 0.64, 0.39, 12)
    box(X, dark, side * 5.91, 0, 7, 1.5, 6.88, 6.8, 0.5)
    box(X, dark, side * 5.1, 0, 3.45, 1.52, 6.88, 2.5, 0.31).rotation.y = side * 0.69
  }
  front(X, black, 0, -5.94, 19, 5.56, 0.35, 40)
  const rotor = group(X, 0, -6.21, 19)
  front(rotor, rim, 0, 0, 0, 1.67, 0.5)
  for (let i = 0; i < 7; i++) {
    const a = (tau * i) / 7
    const blade = box(rotor, charcoal, 3.22 * Math.cos(a), 0, 3.22 * Math.sin(a), 3.76, 0.53, 1.55, 0.23)
    blade.rotation.y = -a + 0.25
  }
  for (const r of [1.9, 3.8, 5.5]) ring(X, steel, 0, -6.62, 19, r, 0.115).rotation.x = Math.PI / 2
  for (const s of both) box(X, steel, 0, -6.78, 19, 0.24, 0.23, 14.75).rotation.y = (s * Math.PI) / 4
  cyl(X, red, 0, 0, 7.45, 3.07, 2.34)
  box(X, steel, 0, 0, 4.65, 6.3, 6.6, 3.51, 0.39)
  front(X, copper, 1.37, -3.3, 4.68, 1.08, 0.2, 16)
  front(X, dark, -1.7, -3.3, 4.68, 0.5, 0.21, 10)
  cyl(X, brass, 0, 0, 2.38, 1.99, 1.28, 6)
  cyl(X, brass, 0, 0, 0.89, 0.21, 1.78, 18, 1.6)
  box(X, charcoal, 0, 0, 33.55, 8.75, 8.7, 8.52, 0.61)
  box(X, steel, 0, 0.62, 33.6, 9.08, 1.36, 8.65, 0.43)
  box(X, steel, 0, 4.06, 33.6, 9.08, 1.1, 8.65, 0.43)
  front(X, brass, 0, -4.55, 33.65, 2.06, 0.86, 24)
  front(X, dark, 0, -5.04, 33.65, 0.76, 0.12, 16)
  cyl(X, brass, 0, 0, 38.46, 1.54, 1.64, 6)
  cyl(X, blue, 0, 0, 39.76, 1.68, 1.03)
  batch(X)
  batch(rotor)
  const spool = group(machine, -81, 105, 21)
  front(spool, white, 0, 0, 0, 21.8, 9.6, 64)
  for (const s of both) {
    for (let i = 0; i < 10; i++)
      ring(spool, light, 0, s * 4.8, 0, 11.9 + 1.04 * i, 0.42, 60).rotation.x = Math.PI / 2
    ring(spool, dark, 0, 5.6 * s, 0, 22.64, 1.94, 64).rotation.x = Math.PI / 2
    front(spool, dark, 0, 5.76 * s, 0, 10.6, 1.95, 40)
    for (let j = 0; j < 6; j++) {
      const a = (tau * j) / 6
      box(spool, dark, 15 * Math.cos(a), 5.77 * s, 15 * Math.sin(a), 13, 1.9, 4.9).rotation.y = -a
    }
  }
  box(machine, light, -81, 96.8, 6.5, 7, 2.5, 30, 0.55)
  front(machine, steel, -81, 102, 21, 2.2, 16.7)
  batch(spool)

  // Update the same swept buffer on each seek. A vertical tangent carries
  // the strand out of the reel and straight into the drive fitting.
  const start = vec(-102.8, 105, 21),
    end = vec(),
    a = vec(),
    b = vec()
  const path = new T.CubicBezierCurve3(start, a, b, end)
  const steps = 48,
    sides = 6
  const tube = new T.TubeGeometry(path, steps, 0.48, sides, false)
  const wire = add(machine, light, tube)
  wire.frustumCulled = false
  wire.castShadow = false
  const point = vec(),
    tangent = vec(),
    normal = vec(),
    binormal = vec()
  const attr = tube.attributes
  attr.position.setUsage(T.DynamicDrawUsage)
  attr.normal.setUsage(T.DynamicDrawUsage)
  function update(x, y, z, t) {
    Z.position.z = frontMount.position.z = z
    Y.position.y = y
    X.position.x = x
    rotor.rotation.y = t * 720
    spool.rotation.y = t * 15
    progress.scale.x = 0.05 + 0.95 * T.MathUtils.clamp(t, 0, 1)
    const arc = Math.max(74, z + 65) + Math.hypot(x - start.x, y - start.y) * 0.1
    a.set(start.x, start.y, arc)
    b.set(x, y, arc)
    end.set(x, y, z + 40.27)
    for (let i = 0; i <= steps; i++) {
      path.getPoint(i / steps, point)
      path.getTangent(i / steps, tangent)
      const dx = end.x - start.x,
        dy = end.y - start.y
      normal.set(-dy, dx, 0).normalize()
      binormal.crossVectors(tangent, normal)
      for (let j = 0; j <= sides; j++) {
        const index = i * (sides + 1) + j,
          u = (tau * j) / sides
        const cx = -Math.cos(u),
          cy = Math.sin(u)
        const nx = normal.x * cx + binormal.x * cy,
          ny = normal.y * cx + binormal.y * cy,
          nz = binormal.z * cy
        attr.position.setXYZ(index, point.x + 0.48 * nx, point.y + 0.48 * ny, point.z + 0.48 * nz)
        attr.normal.setXYZ(index, nx, ny, nz)
      }
    }
    attr.position.needsUpdate = attr.normal.needsUpdate = true
  }
  update(0, 0, 0, 0)
  function dispose() {
    const resources = new Set([grain])
    machine.traverse((m) => {
      if (m.geometry) resources.add(m.geometry)
      if (m.material) resources.add(m.material)
    })
    resources.forEach((r) => r.dispose())
    machine.removeFromParent()
  }
  return { machine, frame, update, dispose }
}
