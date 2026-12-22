import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const V = (...xyz) => new T.Vector3(...xyz)
export const paint = (color, metalness = 0.02, roughness = 0.58, options = {}) =>
  new T.MeshStandardMaterial({ color, metalness, roughness, ...options })
export function mount(parent, node, x = 0, y = 0, z = 0) {
  parent.add(node)
  node.position.set(x, y, z)
  return node
}
export function mesh(group, geometry, material, ...pos) {
  const m = mount(group, new T.Mesh(geometry, material), ...pos)
  m.castShadow = m.receiveShadow = true
  return m
}
export const block = (g, m, x, y, z, w, d, h, r = 0) =>
  mesh(g, r ? new RoundedBoxGeometry(w, d, h, 2, r) : new T.BoxGeometry(w, d, h), m, x, y, z)
export function disk(g, m, x, y, z, r, h, n = 48) {
  const geometry = new T.CylinderGeometry(r, r, h, n).rotateX(Math.PI / 2)
  return mesh(g, geometry, m, x, y, z)
}
export function turned(g, m, profile, x = 0, y = 0, z = 0, segments = 64) {
  const geo = new T.LatheGeometry(
    profile.map(([r, h]) => new T.Vector2(r, h)),
    segments,
  ).rotateX(Math.PI / 2)
  return mesh(g, geo, m, x, y, z)
}
function texture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
function seeded() {
  let s = 947
  return () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
}

// Layer slow changes in fiber direction, annual rings and fine streaks on each plank.
function timber() {
  return texture(1536, 1024, (ctx, w, h) => {
    const image = ctx.createImageData(w, h),
      data = image.data
    const rng = seeded()
    const samples = Float32Array.from({ length: 2048 }, () => rng() - 0.5)
    const noise = (x) => {
      const k = Math.floor(x),
        a = x - k
      return samples[k & 2047] + (samples[(k + 1) & 2047] - samples[k & 2047]) * a
    }
    for (let y = 0; y < h; y++) {
      const plank = y >> 7
      const join = (plank * 567 + 314) % w
      for (let x = 0; x < w; x++) {
        const n = (x < join ? 1 : 0) + 2 * plank,
          t = x * 0.006 + 31 * n
        const u = y + noise(t * 0.45) * 7 + noise(t * 1.1) * 2 + noise(t * 4) * 0.5
        const ring = 0.5 + 0.5 * Math.sin(u * 0.32 + 3 * noise(u * 0.07) + noise(t * 0.71) * 4)
        const seam = y % 128 === 0 || x === join
        const grain =
          14 * noise(t * 0.25) +
          32 * noise(u * 0.14) +
          25 * noise(u * 0.82) +
          10 * noise(t + u * 0.4) +
          10 * (rng() - 0.5) -
          10 * ring ** 4 +
          18 * noise(n + 452) -
          (seam ? 34 : 0)
        const i = (x + y * w) * 4
        data[i] = 193 + grain
        data[i + 1] = 159 + grain
        data[i + 2] = 116 + grain
        data[i + 3] = 255
      }
    }
    ctx.putImageData(image, 0, 0)
  })
}

export function workshop(scene, renderer) {
  const rng = seeded()
  const wood = timber()
  const slab = wood.clone()
  slab.repeat.set(0.57, 0.105)
  slab.offset.set(0.08, 0.014)
  const maple = paint(0xffffff, 0, 0.48, { map: slab, bumpMap: slab, bumpScale: 0.4 })
  const top = paint(0xf3ede4, 0, 0.8, { map: wood, bumpMap: wood, bumpScale: 0.35 })
  wood.wrapS = wood.wrapT = T.RepeatWrapping
  wood.repeat.set(3.3, 3.8)
  const desk = block(scene, top, 0, 0, -16, 1570, 1410, 32)
  desk.castShadow = false
  const board = texture(256, 256, (c, w, h) => {
    c.fillStyle = '#f0d6a9'
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = rng() > 0.5 ? '#85502d15' : '#fff8eb25'
      c.fillRect(rng() * w, rng() * h, 1, 1)
    }
    const hole = c.createRadialGradient(128, 128, 13, 128, 128, 31)
    hole.addColorStop(0, '#27180c')
    hole.addColorStop(0.35, '#382716')
    hole.addColorStop(0.7, '#a07a50')
    hole.addColorStop(1, '#c9a476')
    c.fillStyle = hole
    c.fillRect(96, 96, 64, 64)
  })
  board.wrapS = board.wrapT = T.RepeatWrapping
  board.repeat.set(62, 17)
  block(scene, paint(0xffffff, 0, 0.75, { map: board }), 0, 326, 216, 1488, 6, 408)
  block(scene, maple, 0, 320, 12, 1488, 11, 16, 1)
  block(scene, paint(0xb7b3aa), 0, 320, 3, 1488, 10, 6, 1)
  scene.background = new T.Color(0xd3c6af)
  const studio = texture(512, 256, (c, w, h) => {
    c.fillStyle = '#75624c'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#dddde2'
    c.fillRect(0, 0, w, h * 0.57)
    c.fillStyle = '#565558'
    c.fillRect(0, 94, w, 35)
    for (let i = 0; i < 6; i++) {
      c.fillStyle = '#fff'
      c.fillRect(25 + i * 84, 72, 32, 48)
      c.fillStyle = '#383535'
      c.fillRect(33 + i * 84, 77, 4, 38)
    }
  })
  studio.mapping = T.EquirectangularReflectionMapping
  scene.environment = studio
  scene.environmentIntensity = 0.88
  scene.add(new T.HemisphereLight(0xfff9f6, 0xffe2c3, 0.54))
  const sun = mount(scene, new T.DirectionalLight(0xfffbf3, 1.39), -175, -190, 380)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -270, right: 270, top: 270, bottom: -270, near: 1, far: 890 })
  sun.shadow.mapSize.set(1536, 1536)
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.25
  sun.shadow.radius = 4
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const glow = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 8, 64, 64, 64)
    g.addColorStop(0, '#fff')
    g.addColorStop(0.48, '#ffffffaa')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  function shade(parent, x, y, z, width, depth, opacity = 0.47) {
    const material = new T.MeshBasicMaterial({
      map: glow,
      transparent: true,
      opacity,
      depthWrite: false,
      color: 0x301f13,
    })
    return mount(parent, new T.Mesh(new T.PlaneGeometry(width, depth), material), x, y, z + 0.07)
  }
  const rubber = paint(0x232427),
    yellow = paint(0xd6a52e, 0.16, 0.35),
    blue = paint(0x344b7f)
  const steel = paint(0x9b9ea3, 0.72, 0.42),
    red = paint(0xae303e, 0.06, 0.37),
    teal = paint(0x237477)
  const white = paint(0xf3f0e5)
  // An open-front bin with folded edges and a loose pile of hex bolts.
  const bin = mount(scene, new T.Group(), 183, 193, 0)
  const outline = new T.Shape()
  outline.moveTo(-51, 0)
  outline.lineTo(51, 0)
  outline.lineTo(51, 54)
  outline.lineTo(-26, 54)
  outline.lineTo(-51, 26)
  outline.closePath()
  for (const sign of [-1, 1]) {
    const side = new T.ExtrudeGeometry(outline, {
      depth: 2,
      bevelSegments: 1,
      bevelThickness: 0.4,
      bevelSize: 0.4,
    })
    side.rotateX(Math.PI / 2).rotateZ(Math.PI / 2)
    mesh(bin, side, blue, sign * 40 - 1, 0, 0)
    block(bin, blue, sign * 40, 12, 54, 4, 80, 3, 1)
  }
  block(bin, blue, 0, 0, 2, 80, 102, 4)
  block(bin, blue, 0, 50, 27, 80, 3, 54)
  block(bin, blue, 0, -50, 13, 80, 3, 26)
  block(bin, white, 0, -51.7, 13, 47, 0.6, 12)
  shade(bin, 0, 0, 0, 158, 180)
  for (let i = 0; i < 24; i++) {
    const bolt = mount(bin, new T.Group(), rng() * 52 - 26, rng() * 62 - 30, 9 + i * 0.7)
    bolt.rotation.set(1.57 + rng() * 0.2, 0, rng() * 6.28, 'ZXY')
    disk(bolt, steel, 0, 0, 0, 2.1, 24, 10)
    disk(bolt, steel, 0, 0, 12, 5, 4, 6)
  }
  const chest = mount(scene, new T.Group(), 324, 213, 0)
  block(chest, red, 0, 0, 62, 205, 136, 124, 5)
  block(chest, rubber, 0, 0, 96, 206, 137, 3)
  for (const x of [-61, 61]) block(chest, steel, x, -70, 95, 15, 7, 28, 2)
  // Ratcheting tape with a partially extended steel hook.
  const tape = mount(scene, new T.Group(), -217, 94, 0)
  tape.rotation.z = 0.76
  shade(tape, 0, 0, 0, 102, 80)
  block(tape, yellow, 0, 0, 15, 62, 55, 30, 10)
  disk(tape, rubber, 0, 0, 30, 17, 1.5)
  disk(tape, steel, 0, 0, 31, 10, 0.8)
  for (const i of [-1, 1]) block(tape, rubber, -4, i * 26, 14, 38, 4, 17, 2)
  block(tape, rubber, 29, 4, 16, 8, 18, 13, 2)
  block(tape, yellow, 6, -34, 14, 10, 22, 1)
  block(tape, steel, 6, -45, 8, 11, 1, 16)
  const drill = mount(scene, new T.Group(), -240, 215, 0)
  drill.rotation.z = 0.18
  shade(drill, 0, 0, 0, 156, 116)
  block(drill, rubber, 0, 0, 15, 93, 74, 30, 6)
  block(drill, red, 46, 0, 17, 4, 30, 12, 2)
  block(drill, teal, 0, 0, 38, 86, 62, 21, 6)
  block(drill, teal, -15, 0, 88, 36, 42, 100, 9).rotation.y = 0.13
  block(drill, rubber, -29, 0, 83, 19, 46, 66, 7).rotation.y = 0.13
  block(drill, teal, -14, 0, 154, 106, 56, 63, 16)
  for (let i = 0; i < 4; i++)
    disk(drill, i % 2 ? rubber : steel, 42 + i * 12, 0, 154, 26 - i * 4, 14).rotation.y = Math.PI / 2
  disk(drill, steel, 110, 0, 154, 3, 53).rotation.y = Math.PI / 2
  const mug = mount(scene, new T.Group(), -349, 191, 0)
  disk(mug, teal, 0, 0, 30, 40, 60)
  disk(mug, white, 0, 0, 78, 40, 36)
  disk(mug, rubber, 0, 0, 96, 36, 1)
  const driver = mount(scene, new T.Group(), 179, 55, 0)
  driver.rotation.z = -0.78
  shade(driver, 0, 0, 0, 47, 115)
  const handle = turned(
    driver,
    red,
    [
      [0, 0],
      [6, 1],
      [10, 4],
      [12, 9],
      [13, 22],
      [12, 38],
      [10, 52],
      [8, 58],
      [11, 61],
      [12, 66],
      [10, 70],
      [0, 70],
    ],
    0,
    -32,
    13,
  )
  handle.rotation.x = -Math.PI / 2
  disk(driver, steel, 0, 82, 13, 2.8, 89, 16).rotation.x = Math.PI / 2
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3
    mesh(
      driver,
      new T.SphereGeometry(1, 16, 10),
      rubber,
      10 * Math.sin(a),
      3,
      13 + 10 * Math.cos(a),
    ).scale.set(3, 16, 3)
  }
  return {
    shade,
    maple,
    dispose: () => {
      studio.dispose()
      sun.shadow.dispose()
    },
  }
}
