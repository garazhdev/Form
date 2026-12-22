import * as T from 'three'
import { group, mesh, mat, texture, cylinder, thread, random } from './room-kit.js'

function foliage() {
  // An alpha cutout for fronds. Warp the mesh along its midrib separately.
  return texture(384, 512, (c, w, h) => {
    const rand = random(93)
    c.translate(w / 2, 0)
    for (const s of [-1, 1]) {
      c.save()
      c.scale(s, 1)
      for (let i = 0; i < 12; i++) {
        const t = i / 12,
          y = 38 + t * 445
        const width = 162 * Math.pow(Math.sin(Math.PI * (0.19 + 0.79 * t)), 0.68)
        const lift = 125 * Math.pow(1 - t, 0.6)
        c.beginPath()
        c.moveTo(-2, y + 61)
        c.bezierCurveTo(width * 0.3, y + 51, width * 0.82, y - lift + 84, width, y - lift + 29)
        c.quadraticCurveTo(width * 0.99, y - lift - 3, width * 0.92, y - lift - 8)
        c.bezierCurveTo(width * 0.63, y - lift + 33, width * 0.22, y - 7, -2, y)
        c.fillStyle = 'hsl(' + (102 + rand() * 9) + ' 41% ' + (27 + rand() * 7) + '%)'
        c.fill()
        c.strokeStyle = '#acc67b66'
        c.lineWidth = 1.6
        c.beginPath()
        c.moveTo(0, y + 28)
        c.quadraticCurveTo(width * 0.55, y + 4, width * 0.95, y - lift + 20)
        c.stroke()
        if (i < 9) {
          c.beginPath()
          c.ellipse(53 + rand() * 31, y - lift * 0.34, 5, 12, 1, 0, 6.283)
          c.fillStyle = '#335422'
          c.fill()
        }
      }
      c.restore()
    }
    c.globalCompositeOperation = 'destination-out'
    for (const sign of [-1, 1])
      for (let j = 0; j < 8; j++) {
        const y = 139 + 39 * j
        c.beginPath()
        c.moveTo(sign * (28 + j * 4), y)
        c.quadraticCurveTo(sign * 111, y - 32, sign * 191, y - 61)
        c.lineTo(sign * 192, y - 38)
        c.closePath()
        c.fill()
      }
    c.globalCompositeOperation = 'source-over'
    c.strokeStyle = '#719348'
    c.lineWidth = 7
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(0, h - 21)
    c.stroke()
  })
}
function basket() {
  const map = texture(256, 256, (c) => {
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const x = i * 32,
          y = j * 32,
          odd = (i + j) % 2
        const g = c.createLinearGradient(x, y, x + (odd ? 32 : 0), y + (odd ? 0 : 32))
        g.addColorStop(0, '#a37a48')
        g.addColorStop(0.36, '#cba874')
        g.addColorStop(1, '#ba935a')
        c.fillStyle = g
        c.fillRect(x, y, 32, 32)
        c.strokeStyle = '#5c3d1f2b'
        c.lineWidth = 1
        for (let k = 0; k < 8; k++) {
          c.beginPath()
          c.moveTo(x + (odd ? 0 : k * 4), y + (odd ? k * 4 : 0))
          c.lineTo(x + (odd ? 32 : k * 4), y + (odd ? k * 4 : 32))
          c.stroke()
        }
      }
  })
  map.repeat.set(6, 1.62)
  return mat(0xffffff, { map, bumpMap: map, bumpScale: 2.4 })
}
export function plants(parent) {
  const plant = group(parent, 1340, 850, 0),
    stem = mat(0x375022),
    rand = random(7124)
  const soil = mat(0x422d1f)
  const planter = new T.LatheGeometry(
    [
      [0, 0],
      [123, 0],
      [144, 17],
      [155, 85],
      [153, 190],
      [140, 246],
      [133, 246],
      [126, 232],
    ].map((p) => new T.Vector2(...p)),
    48,
  ).rotateX(Math.PI / 2)
  mesh(plant, planter, basket())
  cylinder(plant, soil, 0, 0, 226, 133, 4)
  const map = foliage()
  map.wrapT = map.wrapS = T.ClampToEdgeWrapping
  const surface = mat(0xffffff, { map, alphaTest: 0.48, side: T.DoubleSide, roughness: 0.7 })
  const curves = new T.BufferGeometry(),
    points = [],
    uv = [],
    indices = []
  for (let i = 0; i <= 10; i++)
    for (let k = 0; k <= 6; k++) {
      const f = i / 10,
        dx = k / 3 - 1
      points.push(dx * 0.43, f * 0.87, 0.29 * Math.sin(f * 3.45) - 0.35 * f - 0.1 * Math.abs(dx))
      uv.push(k / 6, 1 - f)
      if (i < 10 && k < 6) {
        const a = i * 7 + k
        indices.push(a, a + 1, a + 7, a + 1, a + 8, a + 7)
      }
    }
  curves.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  curves.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  curves.setIndex(indices)
  curves.computeVertexNormals()
  for (let i = 0; i < 17; i++) {
    const angle = i * 2.399 + rand() * 0.3,
      z = 362 + i * 35 + rand() * 31,
      r = 50 + rand() * 113
    const g = group(plant)
    g.rotation.z = angle
    thread(
      g,
      stem,
      [
        [0, rand() * 71, 210],
        [0, r * 0.58, z * 0.63 + 62],
        [0, r, z],
      ],
      4.5,
    )
    const leaf = mesh(g, curves, surface, 0, r, z)
    leaf.rotation.x = -0.14 - rand() * 0.42
    leaf.rotation.y = (rand() - 0.5) * 0.65
    leaf.scale.setScalar(255 + rand() * 136)
  }
  const snake = group(parent, -1620, 1090)
  cylinder(snake, mat(0xe5cfa7), 0, 0, 99, 96, 198, 111)
  cylinder(snake, soil, 0, 0, 198, 101, 4)
  const snakeLeaf = texture(64, 128, (c) => {
    for (let y = 0; y < 128; y++) {
      c.fillStyle = y % 4 === 0 ? '#4b7339' : '#2e5628'
      c.fillRect(0, y, 64, 1)
      c.fillStyle = '#cfc169'
      c.fillRect(0, y, 4, 1)
      c.fillRect(60, y, 4, 1)
    }
  })
  const sword = mat(0xffffff, { map: snakeLeaf, side: T.DoubleSide })
  for (let i = 0; i < 22; i++) {
    const geo = new T.PlaneGeometry(1, 1, 2, 8)
    const p = geo.attributes.position
    for (let j = 0; j < p.count; j++) {
      const t = p.getY(j) + 0.5,
        u = p.getX(j)
      p.setXYZ(
        j,
        64 * u * Math.sqrt(1 - t * t),
        30 + ((104 * (i % 5)) / 5) * t + u * u * 74 * (1 - t),
        t * (238 + 47 * (i % 6)),
      )
    }
    geo.computeVertexNormals()
    mesh(snake, geo, sword, 0, 0, 165).rotation.z = i * 2.4
  }
}
