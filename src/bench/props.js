import * as T from 'three'
import { box, mat, fabric, thread, mesh } from './room-kit.js'
const tau = Math.PI * 2
const power = (n, p) => Math.sign(n) * Math.abs(n) ** p
function interpolate(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (-a + 3 * b - 3 * c + d)))
}
function surface(rows, n, m, point) {
  const positions = [],
    indices = []
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * (rows.length - 1),
      j = Math.min(rows.length - 2, Math.floor(t)),
      u = t - j
    const section = rows[j].map((value, k) =>
      interpolate(
        rows[Math.max(j - 1, 0)][k],
        value,
        rows[j + 1][k],
        rows[Math.min(rows.length - 1, j + 2)][k],
        u,
      ),
    )
    for (let j = 0; j < m; j++) {
      positions.push(...point(section, (tau * j) / m))
      if (i === n) continue
      const a = i * m + j,
        b = i * m + ((j + 1) % m)
      indices.push(a, b, a + m, a + m, b, b + m)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function shoe(color, side = 1) {
  const g = new T.Group()
  const upper = fabric(color),
    sole = mat(0xf5f0dd),
    gum = mat(0xaf8359),
    lace = mat(0xfff3d7)
  const inside = mat(new T.Color(color).multiplyScalar(0.18))
  const edging = mat(new T.Color(color).multiplyScalar(1.24))
  // Longitudinal last. The toe curves inward and kicks up clear of the floor.
  const last = [
    [-132.5, 0, 25, 38, -5],
    [-128, 23, 25, 41, -5],
    [-112, 40, 22, 48, -4],
    [-77, 49, 20, 57, -1],
    [-47, 50, 20, 65, 0],
    [-10, 46, 20, 82, 0],
    [22, 42, 20, 97, 1],
    [50, 40, 20, 91, 2],
    [85, 40, 21, 88, 2],
    [112, 33, 21, 92, 1],
    [127, 17, 21, 93, 0],
    [132.5, 0, 22, 88, 0],
  ]
  function piece(material, shape) {
    // The rings run X/Z with decreasing angle so their outward normal is positive.
    const geometry = surface(last, 72, 40, ([y, r, z, h, shift], a) => shape(y, r, z, h, shift * side, -a))
    mesh(g, geometry, material)
  }
  for (const [material, min, max] of [
    [gum, -20, -16],
    [sole, -16, 0],
  ]) {
    piece(material, (y, r, z, h, c, a) => [
      c + r * power(Math.cos(a), 0.28),
      y,
      Math.max(0, z + (min + max) / 2 + (power(Math.sin(a), 0.28) * (max - min)) / 2),
    ])
  }
  piece(upper, (y, r, z, h, c, a) => {
    const top = Math.max(0, power(Math.sin(a), 0.85))
    const x = Math.cos(a) * r * 0.972
    return [c + x, y, z - 1 + top * (h - z + 1)]
  })
  // Recessed collar, piping and contrasting stitched quarter panels.
  const hole = mesh(g, new T.SphereGeometry(1, 36, 16), inside, 1, 74, 86)
  hole.scale.set(26, 45, 2.4)
  const rim = Array.from({ length: 30 }, (_, i) => {
    const a = (tau * i) / 30
    return [1 + 27 * Math.sin(a), 73 + 43 * Math.cos(a), 86 + 5 * Math.cos(a * 2) + 1.2 * Math.cos(a)]
  })
  thread(g, edging, rim, 4, true)
  // Hide the upper under the opening by depressing the woven top into the footwell.
  const pos = g.children[2].geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot((pos.getX(i) - 1) / 27, (pos.getY(i) - 74) / 45)
    if (r < 1 && pos.getZ(i) > 50) pos.setZ(i, Math.min(pos.getZ(i), 69 + 15 * r))
  }
  g.children[2].geometry.computeVertexNormals()
  for (const s of [-1, 1]) {
    thread(
      g,
      sole,
      [
        [s * 24, 25, 89],
        [s * 26, -3, 77],
        [s * 30, -46, 60],
        [s * 35, -60, 56],
        [s * 48, -61, 38],
        [s * 50, -60, 22],
      ],
      0.78,
    )
  }
  for (let i = 0; i < 6; i++) {
    const y = -56 + 13 * i
    for (const s of [-1, 1]) {
      const points = Array.from({ length: 7 }, (_, k) => {
        const x = s * (19 - (k * 38) / 6),
          d = y + (13 * k) / 6
        const z = 61.8 + (d + 56) * 0.456 + 2.9 - Math.pow(x / 19, 2) * 5
        return [x, d, z + (s === 1 ? 0.83 : 0)]
      })
      thread(g, lace, points, 1.52)
    }
  }
  for (const s of [-1, 1])
    thread(
      g,
      lace,
      [
        [0, 23, 97],
        [s * 33, 19, 98],
        [s * 46, 8, 78],
        [s * 36, 11, 82],
        [0, 23, 97],
        [s * 27, 27, 93],
        [s * 45, 29, 64],
      ],
      1.22,
    )
  return g
}

export function backpack() {
  const g = new T.Group(),
    canvas = fabric(0xe4a433),
    patch = fabric(0xe9a633)
  const leather = mat(0x73402d),
    crease = mat(0x5a3426),
    piping = mat(0xeaba61)
  const zip = mat(0x342322),
    brass = mat(0xc39151, { metalness: 0.29, roughness: 0.42 })
  const cross = ([z, w, r, y], a) => [w * power(Math.cos(a), 0.44), y + r * power(Math.sin(a), 0.44), z]
  const body = [
    [0, 119, 45, 10],
    [11, 141, 59, 10],
    [49, 148, 67, 10],
    [133, 145, 67, 9],
    [222, 141, 64, 10],
    [268, 136, 61, 10],
    [310, 123, 55, 10],
    [344, 98, 46, 10],
    [371, 62, 32, 10],
    [384, 24, 14, 10],
    [386, 0, 0, 10],
  ]
  mesh(g, surface(body, 60, 60, cross), canvas)
  mesh(
    g,
    surface(
      [
        [0, 0, 0, 10],
        [1, 119, 46, 10],
        [11, 142, 61, 10],
        [39, 149, 68.5, 10],
        [49, 149.5, 68.5, 10],
      ],
      27,
      60,
      cross,
    ),
    leather,
  )
  const path = [
    [-148, 0, 60],
    [-145, 0, 174],
    [-139, 0, 254],
    [-120, 0, 317],
    [-77, 0, 364],
    [0, 0, 386],
    [77, 0, 364],
    [120, 0, 317],
    [139, 0, 254],
    [145, 0, 174],
    [148, 0, 60],
  ]
  thread(g, zip, path, 2.85)
  thread(
    g,
    piping,
    [
      [-140, -39, 53],
      [-135, -38, 181],
      [-123, -39, 279],
      [-87, -35, 343],
      [0, -20, 377],
      [87, -35, 343],
      [123, -39, 279],
      [135, -38, 181],
      [140, -39, 53],
    ],
    1.6,
  )
  thread(
    g,
    leather,
    [
      [-33, 26, 373],
      [-30, 26, 404],
      [0, 26, 421],
      [30, 26, 404],
      [33, 26, 373],
    ],
    6,
  )
  box(g, patch, 0, -64, 127, 221, 48, 145, 18)
  box(g, zip, 0, -88.2, 167, 189, 2.6, 5.1, 1)
  box(g, brass, 69, -91, 166, 10, 4.5, 7, 1.4)
  box(g, leather, 66, -92.5, 149, 7, 4, 33, 1.5).rotation.y = 0.15
  for (const s of [-1, 1]) {
    thread(
      g,
      crease,
      [
        [s * 51, 48, 327],
        [s * 79, 82, 282],
        [s * 94, 91, 198],
        [s * 113, 81, 111],
        [s * 119, 57, 55],
      ],
      12,
    )
    thread(
      g,
      canvas,
      [
        [s * 51, 48, 327],
        [s * 79, 82, 282],
        [s * 94, 91, 198],
        [s * 113, 81, 111],
        [s * 119, 57, 55],
      ],
      10,
    )
  }
  g.scale.set(1, 0.81, 0.914)
  return g
}
