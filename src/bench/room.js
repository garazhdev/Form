import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { group, mesh, box, mat, texture, place, cylinder } from './room-kit.js'
import { parquet, woodMaterial } from './room-wood.js'
import { plants } from './room-plants.js'
export { woodMaterial }

function art(parent, oak) {
  const g = group(parent, 755, 1370, 1430)
  const paper = texture(384, 512, (c, w, h) => {
    c.fillStyle = '#fffffa'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#f1ead8'
    c.fillRect(29, 34, w - 58, h - 68)
    c.fillStyle = '#efa75d'
    c.beginPath()
    c.arc(216, 172, 76, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#cb5a42'
    c.beginPath()
    c.arc(146, 395, 91, Math.PI, Math.PI * 2)
    c.fill()
    for (const s of [-1, 1]) {
      c.save()
      c.translate(195, 425)
      c.rotate(0.27 * s)
      const step = s === -1 ? 19 : 13
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(0, -18 * step)
      c.strokeStyle = '#68633e'
      c.lineWidth = 2
      c.stroke()
      for (let i = 4; i < 18; i++) {
        const sign = i % 2 ? 1 : -1,
          y = -i * step
        c.fillStyle = s === 1 ? '#779757' : '#3f6645'
        c.beginPath()
        c.moveTo(0, y)
        c.quadraticCurveTo(36 * sign, y - 8, 39 * sign, y - 51)
        c.quadraticCurveTo(4 * sign, y - 34, 0, y)
        c.fill()
      }
      c.restore()
    }
  })
  const print = mesh(g, new T.PlaneGeometry(326, 458), mat(0xffffff, { map: paper }))
  print.rotation.x = Math.PI / 2
  for (const s of [-1, 1]) {
    box(g, oak, s * 168, 0, 0, 15, 29, 483, 3)
    box(g, oak, 0, 0, s * 234, 330, 29, 15, 3)
  }
}
function door(parent, teal, trim, brass) {
  const base = mat(teal ? 0x67939f : 0xd2c6b0),
    shade = mat(teal ? 0x415f66 : 0x938477)
  box(parent, base, 0, -17, 1037, 875, 45, 2070)
  for (const s of [-1, 1]) {
    box(parent, trim, s * 470, -23, 1061, 68, 63, 2122, 6)
    for (const j of [0, 1]) {
      const z = j ? 1512 : 468,
        h = j ? 850 : 641
      box(parent, shade, s * 192, -40, z, 303, 5, h + 62)
      box(parent, base, s * 192, -50, z, 241, 23, h, 8)
    }
  }
  box(parent, trim, 0, -23, 2100, 1004, 63, 66, 8)
  cylinder(parent, brass, 358, -48, 972, 27, 15).rotation.x = Math.PI / 2
  cylinder(parent, brass, 358, -76, 972, 9, 48).rotation.x = Math.PI / 2
  cylinder(parent, brass, 299, -99, 972, 8, 134).rotation.y = Math.PI / 2
}
function consoleTable(parent, oak) {
  const table = group(parent, 450, 1190, 0)
  box(table, oak, 0, 0, 429, 1070, 341, 35, 4.5)
  const legs = woodMaterial(0xb28c64, 'Z')
  for (const s of [-1, 1]) {
    for (const j of [-1, 1]) {
      const leg = cylinder(table, legs, s * 446, j * 121, 205, 14, 418, 25)
      leg.rotation.y = -s * 0.105
      leg.rotation.x = j * 0.082
    }
    box(table, oak, s * 450, 0, 153, 18, 258, 15, 2)
  }
  box(table, oak, 0, 0, 154, 903, 16, 16, 3)
}
function hall(parent) {
  const ivory = mat(0xfff9eb),
    sand = mat(0xe5e1d5)
  const brass = mat(0xe9bc6d, { metalness: 0.28, roughness: 0.34 })
  const oak = woodMaterial(0xc59c70, 'X')
  const wall = (x, y, z, w, d, h, shade) => {
    const panel = box(parent, shade, x, y, z, w, d, h)
    panel.castShadow = false
  }
  wall(0, 1440, 1600, 4800, 80, 3200, mat(0xf2f2e9))
  wall(0, -4150, 1600, 4800, 80, 3200, sand)
  for (const s of [-1, 1]) {
    wall(s * 2320, -1370, 1600, 80, 5580, 3200, sand)
    box(parent, ivory, 2269 * s, -1370, 41, 26, 5580, 82, 4)
  }
  box(parent, ivory, 0, 1391, 41, 4575, 25, 82, 4)
  door(group(parent, -956, 1390, 0), true, ivory, brass)
  const closet = group(parent, -2280, -60, 0)
  closet.rotation.z = Math.PI / 2
  door(closet, false, ivory, brass)
  box(parent, ivory, -344, 1390, 1195, 69, 16, 113, 5)
  box(parent, mat(0xd7ccbb), -344, 1381, 1195, 37, 4, 80)
  box(parent, ivory, -344, 1376, 1195, 33, 9, 76, 2).rotation.x = 0.07
  const rug = group(parent, -913, 1030, 0)
  box(rug, mat(0x655f52), 0, 0, 3, 824, 496, 6, 3)
  const rugMap = texture(96, 96, (c) => {
    c.fillStyle = '#dfd2b8'
    c.fillRect(0, 0, 96, 96)
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < 12; j++) {
        c.fillStyle = (i + j) % 2 ? '#d1c09f' : '#e9dec8'
        c.fillRect(i * 8, j * 8, 7, 6)
      }
  })
  rugMap.repeat.set(14, 9)
  box(rug, mat(0xffffff, { map: rugMap }), 0, 0, 6, 783, 458, 3, 1)
  consoleTable(parent, oak)
  art(parent, oak)
  // A window and muntins on the wall opposite the mirror create moving reflections.
  box(parent, new T.MeshBasicMaterial({ color: 0xf4f9ff }), 750, -4090, 1580, 2870, 22, 1850)
  for (let i = 0; i <= 5; i++) box(parent, ivory, -685 + i * 574, -4067, 1580, 34, 28, 1850)
  const loop = mesh(parent, new T.TorusGeometry(281, 12, 12, 96), oak, 127, 1367, 1420)
  loop.rotation.x = Math.PI / 2
  const glass = place(
    parent,
    new Reflector(new T.CircleGeometry(278, 80), {
      textureWidth: 272,
      textureHeight: 192,
      color: 0xa4a1a0,
      clipBias: 0.0002,
      multisample: 0,
    }),
    127,
    1367,
    1420,
  )
  glass.rotation.x = Math.PI / 2
  return glass
}
export function createRoom(scene, renderer) {
  const root = group(scene)
  scene.background = new T.Color(0xf3eee2)
  const sun = place(root, new T.DirectionalLight(0xfff9f2, 1.58), -1690, -2110, 3040)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -2160,
    right: 2150,
    top: 1980,
    bottom: -1750,
    near: 50,
    far: 7900,
  })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00023
  sun.shadow.normalBias = 1.6
  sun.shadow.radius = 7
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  place(root, new T.HemisphereLight(0xfffeff, 0xece3da, 1.87), 0, 0, 1)
  place(root, new T.DirectionalLight(0xe0ecff, 0.8), 2100, -1250, 1800)
  parquet(root)
  const mirror = hall(root)
  plants(root)
  const contact = texture(128, 128, (c) => {
    const gradient = c.createRadialGradient(64, 64, 0, 64, 64, 63)
    gradient.addColorStop(0, '#fff')
    gradient.addColorStop(0.48, '#ffffff99')
    gradient.addColorStop(1, '#ffffff00')
    c.fillStyle = gradient
    c.fillRect(0, 0, 128, 128)
  })
  for (const [x, y, w, d, opacity] of [
    [0, 0, 1460, 730, 0.27],
    [1340, 850, 715, 535, 0.4],
    [-1620, 1090, 525, 361, 0.38],
    [450, 1170, 1690, 638, 0.29],
  ]) {
    place(
      root,
      new T.Mesh(
        new T.PlaneGeometry(w, d),
        new T.MeshBasicMaterial({
          map: contact,
          color: 0x321a0c,
          opacity,
          transparent: true,
          depthWrite: false,
        }),
      ),
      x,
      y,
      1,
    )
  }
  return {
    dispose() {
      const resources = new Set()
      root.traverse((m) => {
        if (m.geometry) resources.add(m.geometry)
        if (m.material) {
          resources.add(m.material)
          if (m.material.map) resources.add(m.material.map)
        }
      })
      resources.forEach((r) => r.dispose())
      mirror.dispose()
      sun.shadow.dispose()
      root.removeFromParent()
    },
  }
}
