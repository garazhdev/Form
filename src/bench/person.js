import * as T from 'three'

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const { lerp, clamp, smoothstep } = T.MathUtils
const { sin, cos, PI } = Math
const X = V(1),
  Y = V(0, 1),
  Z = V(0, 0, 1)
const eased = (x) => smoothstep(x, 0, 1)
const joint = (parent, name, x = 0, y = 0, z = 0) => {
  const group = new T.Group()
  group.name = name
  group.position.set(x, y, z)
  parent.add(group)
  return group
}

// A rolled elliptical section swept along a profile. Rings share vertices
// at the seam. The same buffers are updated at the knee during a stride.
function rings(count, sides = 28) {
  const geo = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(count * sides * 3), 3)
  geo.setAttribute('position', position)
  const indices = []
  for (let i = 0; i < count - 1; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j,
        b = i * sides + ((j + 1) % sides)
      indices.push(a, b, a + sides, b, b + sides, a + sides)
    }
  geo.setIndex(indices)
  const trig = Array.from({ length: sides }, (_, j) => [cos((2 * PI * j) / sides), sin((2 * PI * j) / sides)])
  const write = (i, center, rx, ry, right = X, back = Y, warp) => {
    for (let j = 0; j < sides; j++) {
      const [u, v] = trig[j]
      const p = center
        .clone()
        .addScaledVector(right, u * rx)
        .addScaledVector(back, v * ry)
      if (warp) warp(p, u, v, i)
      position.setXYZ(i * sides + j, p.x, p.y, p.z)
    }
  }
  const finish = () => {
    position.needsUpdate = true
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    return geo
  }
  return { write, finish, geo }
}

function profile(rows, warp, sides) {
  const tube = rings(rows.length, sides)
  rows.forEach(([height, width, depth, offset = 0, x = 0], i) =>
    tube.write(i, V(x, offset, height), width, depth, X, Y, warp),
  )
  return tube.finish()
}

// Solve the middle joint on the circle defined by two segment lengths.
// The pole selects which side of the leg or arm bends.
function solve(a, b, upper, lower, pole) {
  const down = b.clone().sub(a),
    d = down.length()
  down.normalize()
  const along = (upper * upper - lower * lower + d * d) / (2 * d)
  const out = Math.sqrt(Math.max(0, upper * upper - along * along))
  pole.addScaledVector(down, -pole.dot(down)).normalize()
  return a.clone().addScaledVector(down, along).addScaledVector(pole, out)
}

function orient(axis, width = X) {
  const b = V().crossVectors(axis, width).normalize()
  return new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(V().crossVectors(b, axis), b, axis),
  )
}

function stretch(group, a, b, length) {
  const axis = b.clone().sub(a)
  group.scale.z = axis.length() / length
  group.position.copy(a)
  group.quaternion.copy(orient(axis.normalize()))
}

function outfit() {
  // Write the nearest surface once, then blend it over the room. Overlapping
  // sleeves, cuffs and fingers won't accumulate several layers of opacity.
  // Use exactly the same position calculation in both passes. Reassociating
  // the view and projection products can shift fragments by one depth bit.
  const vertexShader = `
    varying vec3 n;
    void main(){
      n=normalMatrix*normal;
      vec4 mv=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*mv;
    }`
  const depth = new T.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    colorWrite: false,
    vertexShader,
    fragmentShader: 'void main(){gl_FragColor=vec4(0.);}',
  })
  const ink = new T.ShaderMaterial({
    side: T.BackSide,
    transparent: true,
    depthWrite: false,
    uniforms: { thickness: { value: 3.5 } },
    vertexShader: `
      uniform float thickness;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        vec3 n=normalize(normalMatrix*normal);
        p.xyz+=thickness*n;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      void main(){
        gl_FragColor=vec4(.052,.054,.071,.82);
        #include <colorspace_fragment>
      }`,
  })
  const thin = ink.clone()
  thin.uniforms.thickness.value = 1.45
  const cloth = (color, alpha = 0.93) =>
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { tint: { value: new T.Color(color) }, alpha: { value: alpha } },
      vertexShader,
      fragmentShader: `
      uniform vec3 tint;
      uniform float alpha;
      varying vec3 n;
      void main(){
        vec3 N=normalize(n);
        float soft=.85+.175*max(0.,dot(N,normalize(vec3(-.44,.59,.73))));
        soft+=.035*max(N.y,0.);
        gl_FragColor=vec4(tint*soft,alpha);
        #include <colorspace_fragment>
      }`,
    })
  const seam = cloth(0x82858d, 0.88),
    skin = cloth(0xf4f6fb, 0.956),
    linen = cloth(0xf0f1f6),
    pants = cloth(0xc7c7cd, 0.894)
  const fold = cloth(0xe3e4eb),
    hair = cloth(0xbfc2cb, 0.95),
    socks = cloth(0xf4f4f8)
  const draw = (parent, geo, material, outlined = true) => {
    const pass = (mat, order) => {
      const mesh = new T.Mesh(geo, mat)
      mesh.renderOrder = order
      mesh.castShadow = order === 410
      parent.add(mesh)
      return mesh
    }
    pass(depth, 410)
    pass(material, 411)
    if (outlined) pass(outlined === 'thin' ? thin : ink, 412)
  }
  return { skin, linen, pants, fold, hair, socks, seam, draw }
}

function shirt(chest, c) {
  const { draw, linen, fold, skin } = c
  // Shirt tails, waist, chest, yoke and neck. The centre placket is
  // slightly proud of the front.
  const blouse = profile(
    [
      [-15, 1, 1],
      [-14, 173, 113, 8],
      [-8, 175, 114, 8],
      [2, 175, 113, 8],
      [66, 160, 106, 4],
      [115, 144, 96, 2],
      [183, 131, 89, 0],
      [224, 132, 93, -3],
      [253, 139, 100, -9],
      [307, 157, 119, -18],
      [341, 161, 121, -17],
      [382, 162, 109, -8],
      [419, 173, 97, -2],
      [449, 192, 87, 3],
      [466, 180, 80, 6],
      [479, 147, 74, 8],
      [490, 110, 64, 9],
      [501, 76, 59, 8],
      [502, 1, 1, 8],
    ],
    (p, u, v, i) => {
      if (v < 0 && i < 13) p.y -= 3 * Math.exp(-Math.abs(p.x) / 7)
      if (i < 5) p.z += Math.max(0, -v) * 13 + 4 * u
      if (i > 12) p.z -= Math.abs(u) * Math.max(0, 13 - (i - 13) * 2)
    },
    40,
  )
  draw(chest, blouse, linen)
  draw(
    chest,
    profile([
      [449, 63, 59, 2],
      [485, 58, 55, 1],
      [526, 51, 51],
      [577, 51, 57, -9],
      [600, 12, 22, -16],
    ]),
    skin,
    false,
  )
  // Turned-down collar pieces drape over the yoke.
  const panel = (rows, mat) => {
    const g = new T.BufferGeometry().setFromPoints(rows.map(([x, y, z]) => V(x, y, z)))
    const ids = []
    for (let i = 1; i < rows.length - 1; i++) {
      const p = V(...rows[0])
      const normal = V(...rows[i])
        .sub(p)
        .cross(V(...rows[i + 1]).sub(p))
      if (normal.y > 0) ids.push(0, i + 1, i)
      else ids.push(0, i, i + 1)
    }
    g.setIndex(ids)
    g.computeVertexNormals()
    draw(chest, g, mat, false)
  }
  for (const side of [-1, 1]) {
    const mirror = (rows) => rows.map(([x, y, z]) => [side * x, y, z])
    panel(
      mirror([
        [0, -132, 365],
        [54, -102, 453],
        [39, -48, 503],
        [0, -54, 512],
      ]),
      skin,
    )
    panel(
      mirror([
        [25, -124, 422],
        [90, -95, 445],
        [72, -32, 505],
        [51, 4, 530],
        [45, -53, 490],
      ]),
      fold,
    )
    panel(
      mirror([
        [48, -55, 490],
        [52, -36, 526],
        [80, 8, 508],
        [102, -23, 476],
        [92, -96, 434],
      ]),
      linen,
    )
    panel(
      mirror([
        [2, -135, 364],
        [22, -124, 423],
        [63, -95, 461],
        [44, -108, 435],
        [8, -137, 371],
      ]),
      fold,
    )
    const lapel = new T.CatmullRomCurve3(
      mirror([
        [4, -136, 365],
        [24, -126, 423],
        [52, -114, 456],
        [61, -97, 467],
      ]).map((p) => V(...p)),
    )
    draw(chest, new T.TubeGeometry(lapel, 12, 1.15, 6, false), c.seam, false)
  }
  draw(
    chest,
    profile(
      [
        [482, 71, 63, 3],
        [504, 69, 63, 2],
        [527, 58, 58, 0],
        [523, 49, 48, 0],
      ],
      (p, u, v) => {
        if (v < 0) p.z -= (-v) ** 3 * 34
      },
    ),
    fold,
    false,
  )
  const positions = blouse.attributes.position
  const hem = positions.array.slice()
  let last = -1
  return (seat) => {
    if (seat === last) return
    last = seat
    // The front of the shirt gathers at the lap as the hip bends.
    for (let i = 0; i < 240; i++) {
      const [x, y, z] = hem.subarray(i * 3, i * 3 + 3)
      const gather = seat * smoothstep(-y, -48, 72) * (1 - smoothstep(z, 3, 179))
      positions.setXYZ(i, x * (1 - gather * 0.16), y * (1 - gather * 0.11), z + 105 * gather)
    }
    positions.needsUpdate = true
    blouse.computeVertexNormals()
  }
}

function headModel(chest, c) {
  const { draw, skin, hair, fold } = c
  const head = joint(chest, 'Head', 0, -12, 563)
  const rows = [
    [-9, 6, 9, -63],
    [-5, 29, 26, -55],
    [5, 44, 49, -38],
    [19, 57, 64, -25],
    [37, 66, 74, -13],
    [51, 71, 81, -9],
    [61, 74, 85, -5],
    [79, 78, 87, -2],
    [96, 79, 89, -1],
    [109, 80, 94, -1],
    [132, 81, 95, 2],
    [155, 76, 89, 6],
    [176, 64, 77, 7],
    [194, 43, 52, 9],
    [203, 10, 14, 8],
    [204, 0, 0, 8],
  ]
  draw(
    head,
    profile(
      rows,
      (p, u, v, i) => {
        if (v < 0) {
          const nose = [0, 0, 0, 3, 4, 5, 19, 11, 4, 0, 0, 0, 0, 0, 0, 0][i]
          p.y -= nose * Math.exp(-u * u * 47)
          if (i < 4) p.x *= 0.91
        }
      },
      48,
    ),
    skin,
  )
  for (const side of [-1, 1]) {
    const ear = joint(head, 'Ear', side * 74, -2, 75)
    draw(ear, new T.SphereGeometry(1, 14, 12).scale(10, 14, 25), skin, false)
  }
  draw(
    head,
    profile(
      [
        [27, 24, 20, 66],
        [48, 61, 49, 46],
        [81, 82, 74, 23],
        [115, 87, 90, 11],
        [148, 86, 100, 1],
        [177, 78, 91, 5],
        [196, 61, 74, 8],
        [210, 37, 47, 8],
        [217, 0, 0, 10],
      ],
      (p, u, v, i) => {
        // Sweep the fringe away from the temples and expose the forehead.
        if (i <= 4 && v < 0) {
          p.z += -v * (7 * u + 7 * cos(PI * u) - 3)
          p.z += -v * (4 - i) * 4
          p.y += Math.max(0, 4 - i) * Math.pow(-v, 0.42) * 13
        }
      },
      36,
    ),
    hair,
  )
  const knot = joint(head, 'Tied hair', 0, 86, 119)
  draw(knot, new T.SphereGeometry(1, 18, 14).scale(47, 43, 48), hair)
  draw(knot, new T.TorusGeometry(37, 5, 8, 24).rotateX(PI / 2).translate(0, 25, -4), fold, false)
  const tail = joint(knot, 'Ponytail', 0, 25, -4)
  draw(
    tail,
    profile([
      [-163, 1, 2, 53],
      [-141, 14, 16, 52],
      [-104, 26, 26, 49],
      [-71, 36, 30, 43],
      [-42, 41, 36, 35],
      [-13, 37, 33, 20],
      [3, 29, 23, 11],
      [11, 11, 9, 5],
    ]),
    hair,
  )
  return { head, tail }
}

function makeHand(parent, side, c) {
  const hand = joint(parent, 'Hand')
  const { draw, skin } = c
  draw(
    hand,
    profile(
      [
        [-14, 15, 9],
        [0, 27, 19],
        [17, 33, 19],
        [43, 40, 17],
        [66, 41, 15],
        [76, 35, 11],
        [82, 12, 7],
        [83, 0, 0],
      ],
      null,
      20,
    ),
    skin,
    false,
  )
  const digits = []
  for (let i = 0; i < 4; i++) {
    const finger = joint(hand, 'Finger', side * (i - 1.5) * 19, 0, [70, 71, 68, 63][i])
    const length = [69, 78, 73, 58][i]
    const r = [9.4, 9.6, 9, 7.9][i]
    draw(
      finger,
      profile(
        [
          [-8, r * 0.75, r * 0.7],
          [1, r, r],
          [0.32 * length, r * 0.94, r * 0.96, -1],
          [0.55 * length, r * 0.88, r * 0.84, -3],
          [0.8 * length, r * 0.78, r * 0.75, -8],
          [0.94 * length, r * 0.64, r * 0.58, -11],
          [length, 2, 2, -13],
          [length + 0.3, 0, 0, -13],
        ],
        null,
        10,
      ),
      skin,
      'thin',
    )
    finger.rotation.y = side * (i - 1.45) * 0.102
    digits.push(finger)
  }
  const thumb = joint(hand, 'Thumb', -side * 27, -2, 22)
  thumb.rotation.set(0.1, -side * 0.61, 0)
  draw(
    thumb,
    profile(
      [
        [-8, 10, 9],
        [0, 14, 14],
        [24, 12, 12, -2],
        [44, 11, 10, -5, side * 4],
        [58, 9, 9, -8, side * 10],
        [65, 0, 0, -10, side * 12],
      ],
      null,
      12,
    ),
    skin,
  )
  return { hand, digits }
}

function makeArm(body, side, c) {
  const { draw, linen, fold, skin } = c
  const arm = joint(body, 'Rolled sleeve')
  draw(
    arm,
    profile([
      [-43, 0, 0],
      [-37, 32, 34],
      [-19, 53, 54],
      [10, 61, 62],
      [56, 60, 61],
      [115, 55, 56],
      [168, 49, 50],
      [197, 54, 55],
      [202, 55, 56],
      [213, 53, 54],
      [233, 58, 58],
      [252, 57, 57],
      [253, 0, 0],
    ]),
    linen,
  )
  draw(
    arm,
    profile(
      [
        [206, 53, 53],
        [210, 58, 57],
        [219, 59, 58],
        [222, 57, 56],
        [244, 59, 59],
        [247, 58, 58],
        [249, 60, 60],
        [259, 60, 60],
        [263, 56, 57],
        [264, 47, 47],
      ],
      (p, u) => (p.z += u * 7 * side),
    ),
    fold,
    false,
  )
  draw(
    arm,
    profile([
      [181, 37, 35],
      [246, 41, 42],
      [278, 40, 40],
      [303, 34, 33],
      [318, 24, 25],
      [329, 0, 0],
    ]),
    skin,
  )
  const lower = joint(body, 'Forearm')
  draw(
    lower,
    profile([
      [-30, 0, 0],
      [-20, 28, 26],
      [0, 39, 40],
      [41, 42, 42],
      [77, 39, 39],
      [147, 31, 29],
      [207, 26, 22],
      [233, 27, 21],
      [248, 25, 18],
      [255, 0, 0],
    ]),
    skin,
  )
  const { hand, digits } = makeHand(body, side, c)
  const relaxed = orient(V(0, 0, -1), V(0, side, 0))
  const rest = orient(V(-side * 0.095, -1, -0.192).normalize())
  return (chest, thigh, seat, reach, stride, pitch) => {
    const shoulder = V(side * 165, 0, 429)
      .applyQuaternion(chest.quaternion)
      .add(chest.position)
    const hanging = shoulder.clone().add(V(side * 61, -61 + stride * 113, -510 + 24 * stride * stride))
    // Follow the top surface of the thigh during the last part of the descent.
    const support = thigh.clone().add(V(side * 21, 2, 97))
    const wrist = hanging.lerp(support, reach)
    wrist.y -= sin(PI * reach) * 115
    const armLength = wrist.distanceTo(shoulder)
    if (armLength > 522) wrist.sub(shoulder).setLength(522).add(shoulder)
    const elbow = solve(shoulder, wrist, 282, 241, V(side * 0.52, 1, -0.83))
    stretch(arm, shoulder, elbow, 292)
    stretch(lower, elbow, wrist, 241)
    hand.position.copy(wrist)
    hand.quaternion.copy(relaxed).slerp(rest, reach)
    hand.rotateX(-pitch * seat * 0.4)
    for (const finger of digits) finger.rotation.x = 0.13 * (1 - reach)
  }
}
function makeLeg(root, body, side, c) {
  const { draw, socks, pants } = c
  const foot = joint(root, side < 0 ? 'Left sock' : 'Right sock')
  // Flat sole, instep and a narrower ankle.
  draw(
    foot,
    profile(
      [
        [0, 0, 0, -65],
        [0, 32, 103, -66],
        [4, 39, 113, -69],
        [11, 44, 119, -71],
        [21, 46, 120, -71],
        [30, 46, 116, -69],
        [39, 43, 102, -58],
        [46, 41, 83, -43],
        [54, 37, 69, -29],
        [69, 34, 54, -13],
        [84, 34, 43, -3],
        [113, 38, 44, 0],
        [126, 38, 43, 0],
        [129, 0, 0],
      ],
      (p, u, v) => {
        p.x *= 1 - 0.14 * v
        p.x -= side * Math.max(0, -v) * 7
      },
    ),
    socks,
  )
  const tube = rings(32, 24)
  draw(body, tube.geo, pants)
  function row(index, start, axis, distance, width, depth, bulge = 0) {
    const facing = V().crossVectors(axis, X).normalize()
    const right = V().crossVectors(facing, axis)
    const at = start.clone().addScaledVector(axis, distance).addScaledVector(facing, bulge)
    tube.write(index, at, width, depth, right, facing)
  }
  return {
    foot,
    update(hip, ankle, knee, contact) {
      const thigh = knee.clone().sub(hip).normalize()
      const shin = ankle.clone().sub(knee).normalize()

      const a = hip.distanceTo(knee),
        b = knee.distanceTo(ankle)
      const rows = [
        [-72, 1, 1],
        [-62, 56, 58],
        [-41, 78, 78],
        [-16, 88, 90],
        [8, 90, 88],
        [42, 90, 87],
        [85, 89, 83],
        [142, 85, 79],
        [211, 78, 73],
        [a - 129, 68, 67],
        [a - 92, 65, 65],
      ]
      rows.forEach((args, i) => row(i, hip, thigh, ...args))
      // Sweep around the kneecap on the outside. The inside of the bend
      // shortens into a fabric fold rather than intersecting two straight tubes.
      const bend = smoothstep(1 - thigh.dot(shin), 0, 0.91)
      const frontA = V().crossVectors(thigh, X).normalize()
      const frontB = V().crossVectors(shin, X).normalize()
      const inA = knee.clone().addScaledVector(thigh, -78).addScaledVector(frontA, -61)
      const inB = knee.clone().addScaledVector(shin, 78).addScaledVector(frontB, -61)
      for (let k = 0; k < 7; k++) {
        const t = k / 6
        const tangent = thigh.clone().lerp(shin, t).normalize()
        const front = V().crossVectors(tangent, X).normalize()
        const width = V().crossVectors(front, tangent)
        const offset = (t - 0.5) * 136 * (1 - 0.91 * bend)
        const location = knee.clone().addScaledVector(tangent, offset)
        const inside = inA.clone().lerp(inB, t)
        const shift = inside.sub(location).addScaledVector(front, 65)
        tube.write(11 + k, location, 64, 65, width, front, (p, u, v) => {
          if (v < 0) p.addScaledVector(shift, v * v * bend)
        })
      }
      row(18, knee, shin, 87, 62, 63, -2)
      row(19, knee, shin, 127, 65, 68, -5)
      row(20, knee, shin, 170, 64, 69, -6)
      row(21, knee, shin, 215, 61, 64, -4)
      row(22, knee, shin, 258, 58, 57, -3)
      row(23, knee, shin, b - 130, 55, 53, -1)
      row(24, knee, shin, b - 103, 57, 57, 0)
      row(25, knee, shin, b - 86, 60, 56, -2)
      row(26, knee, shin, b - 70, 56, 54, 1)
      row(27, knee, shin, b - 50, 55, 52, 2)
      row(28, knee, shin, b - 31, 53, 52, -1)
      row(29, knee, shin, b - 14, 56, 55, -1)
      row(30, knee, shin, b - 9, 56, 54, -1)
      row(31, knee, shin, b - 7, 0, 0)
      // Compress only the seat-facing fabric under the upper thigh. The hip
      // continues to follow the skeleton while the cloth rests on the board.
      const vertices = tube.geo.attributes.position
      for (let j = 0; j < 9 * 24; j++) if (vertices.getZ(j) < contact) vertices.setZ(j, contact)
      tube.finish()
    },
  }
}

const toeTargets = [0, 0.2, 0.445, 0.71, 0.914, 1, 1]
const forward = 411
// Each swing has two fixed world anchors. During support even a moving hip
// cannot drag that ankle through the floor. The last two steps turn in place.
function walkPath(start, seatX, seatY, progress) {
  const dx = seatX - start[0],
    dy = seatY - forward - start[1]
  const heading = Math.atan2(dx, -dy)
  const detour = seatX > 0 ? 355 * sin(PI * progress) ** 2 : 0
  return {
    x: start[0] + dx * progress,
    y: start[1] + dy * progress - detour,
    heading: heading * (1 - smoothstep(progress, 0.56, 1)),
  }
}
function stepFoot(start, seatX, seatY, side, phase, foot) {
  const slot = side < 0 ? 0 : 1
  const index = clamp(Math.floor((phase - slot) / 2) * 2 + slot, slot, slot + 4)
  const anchor = (i) => {
    const p = toeTargets[Math.max(i, 0)]
    const { x, y, heading } = walkPath(start, seatX, seatY, p)
    const local = V(side * (87 + 20 * p), side * 8, 0).applyAxisAngle(Z, heading)
    return { point: V(x, y).add(local), heading: heading + side * (0.05 + 0.08 * p) }
  }
  const from = anchor(index - 1),
    to = anchor(index + 1)
  const step = eased((phase - index - 0.055) / 0.89)
  const swing = sin(PI * step)
  const yaw = lerp(from.heading, to.heading, step)
  const roll = -0.24 * swing * cos(PI * step)
  foot.position.copy(from.point).lerp(to.point, step)
  foot.rotation.set(roll, 0, yaw, 'ZYX')
  foot.position.z = swing * 38 + Math.max(sin(roll) * 192, -sin(roll) * 53)
  foot.position.x += side * 27 * swing * cos(yaw)
  foot.position.y += side * 27 * swing * sin(yaw)
  return V(0, 0, 75).applyQuaternion(foot.quaternion).add(foot.position)
}

/** Millimetres, +Z up. The seat coordinate is the contact point at the top of the board. */
export function createPerson() {
  const root = new T.Group()
  root.name = 'Anthropometric preview'
  const body = joint(root, 'Pelvis')
  const chest = joint(body, 'Shirt')
  const c = outfit()
  c.draw(
    body,
    profile([
      [-89, 34, 50],
      [-88, 114, 84],
      [-68, 157, 103],
      [-38, 175, 112],
      [0, 172, 112],
      [39, 162, 101],
      [67, 128, 94],
      [82, 0, 0],
    ]),
    c.pants,
  )
  const gather = shirt(chest, c)
  const { head, tail } = headModel(chest, c)
  const limbs = [-1, 1].map((side) => ({
    side,
    leg: makeLeg(root, body, side, c),
    arm: makeArm(body, side, c),
  }))
  let last = ''
  function pose({
    time = 0,
    seatX = -110,
    seatY = -55,
    seatZ = 460,
    walkFrom = [-1300, -650],
    sitting,
  } = {}) {
    const t = clamp(time, 0, 10)
    const key = [t, seatX, seatY, seatZ, ...walkFrom, sitting].join(',')
    if (last === key) return
    last = key
    const phase = sitting === undefined ? 6 * clamp(t / 3.5, 0, 1) : 6
    const descent = sitting === undefined ? clamp((t - 3.5) / 1.5, 0, 1) : Number(sitting)
    const seat = eased(descent),
      settle = eased((descent - 0.06) / 0.94)
    const reach = eased((descent - 0.12) / 0.82)
    const progress = eased(phase / 6)
    const at = walkPath(walkFrom, seatX, seatY, progress)
    const rhythm = phase * PI
    const walking = sin(PI * clamp(phase / 6, 0, 1)) ** 0.45
    const swing = walking * sin(rhythm)
    const lean = 0.055 + 0.39 * sin(descent * PI) + 0.021 * seat + 0.008 * sin(t * 2.26)
    const heading = at.heading + 0.04 * swing
    const lateral = V(1, 0, 0).applyAxisAngle(Z, heading)
    const pelvis = V(at.x, at.y + forward * settle, 0).addScaledVector(lateral, 27 * swing)
    const standing = 914 + 8 * walking * cos(2 * PI * (phase - 0.5))
    pelvis.z = lerp(standing, seatZ + 89, seat)
    for (const { side, leg } of limbs) {
      const ankle = stepFoot(walkFrom, seatX, seatY, side, phase, leg.foot)
      // Feet may hang freely from unusually tall seats.
      const clearance = Math.max(0, seatZ - 475) * seat
      leg.foot.position.z += clearance
      ankle.z += clearance
      const offset = pelvis.clone().addScaledVector(lateral, side * 86)
      const horiz = Math.hypot(offset.x - ankle.x, offset.y - ankle.y)
      const maxHeight = ankle.z + Math.sqrt(Math.max(1, 848 ** 2 - horiz ** 2))
      pelvis.z = Math.min(pelvis.z, lerp(maxHeight, pelvis.z, seat))
      leg.ankle = ankle
    }
    body.position.copy(pelvis)
    body.rotation.z = heading
    gather(seat)
    const twist = 0.084 * swing
    chest.rotation.set(lean, 0.026 * swing, -twist, 'ZXY')
    chest.position.z = 1.8 * sin(t * 2.26)
    head.rotation.set(
      -0.041 + 0.18 * seat + 0.09 * sin(t * 1.83) * seat,
      0,
      -0.14 * seat + 0.084 * sin(t * 1.41) + twist,
    )
    tail.rotation.set(0.17 * swing + 0.08 * sin(t * 3.1), 0.16 * walking * cos(rhythm), 0)
    for (const { side, leg, arm } of limbs) {
      const hip = V(side * 86, 0, 0)
      const ankle = leg.ankle.clone().sub(pelvis).applyAxisAngle(Z, -heading)
      const knee = solve(hip, ankle, 425, 427, V(0.065 * side, -1, 0))
      leg.update(hip, ankle, knee, seatZ - pelvis.z + 0.05)
      const thigh = hip.clone().lerp(knee, 0.545)
      arm(chest, thigh, seat, reach, -side * walking * cos(rhythm), lean)
    }
    root.updateMatrixWorld(true)
  }
  pose()
  return { root, pose }
}
