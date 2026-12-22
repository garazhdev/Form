import * as T from 'three'

// A visual cross section through the display mesh. This never generates G-code.
export function pathsAt(geometry, z) {
  const p = geometry.attributes.position,
    ix = geometry.index
  const edges = [],
    neighbors = new Map()
  function add(point, edge) {
    if (!neighbors.has(point.key)) neighbors.set(point.key, [])
    neighbors.get(point.key).push(edge)
  }
  for (let i = 0; i < ix.count; i += 3) {
    const pts = []
    for (let j = 0; j < 3; j++) {
      const a = ix.getX(i + j),
        b = ix.getX(i + ((j + 1) % 3))
      const lo = p.getZ(a),
        hi = p.getZ(b)
      if (lo > z === hi > z) continue
      const t = (z - lo) / (hi - lo)
      const x = T.MathUtils.lerp(p.getX(a), p.getX(b), t),
        y = T.MathUtils.lerp(p.getY(a), p.getY(b), t)
      pts.push({ x, y, key: Math.round(1e4 * x) + ',' + Math.round(1e4 * y) })
    }
    if (pts.length !== 2 || pts[0].key === pts[1].key) continue
    const edge = { a: pts[0], b: pts[1] }
    edges.push(edge)
    add(edge.a, edge)
    add(edge.b, edge)
  }
  const ordered = []
  let length = 0
  for (const edge of edges) {
    if (edge.done) continue
    let cursor = edge.a,
      next = edge
    while (next) {
      next.done = true
      const b = next.a.key === cursor.key ? next.b : next.a
      const size = Math.hypot(b.x - cursor.x, b.y - cursor.y)
      ordered.push({ a: cursor, b, start: length, size })
      length += size
      cursor = b
      next = neighbors.get(b.key).find((e) => !e.done)
    }
  }
  return { ordered, length }
}
export function follow(paths, ratio) {
  const dist = ratio * paths.length
  const segment = paths.ordered.find((e) => e.start + e.size >= dist) ?? paths.ordered.at(-1)
  if (!segment) return [0, 0]
  const { a, b, start, size } = segment
  const t = T.MathUtils.clamp((dist - start) / size, 0, 1)
  return [T.MathUtils.lerp(a.x, b.x, t), T.MathUtils.lerp(a.y, b.y, t)]
}

export function printedBody(group, geo, tone, index) {
  geo.computeBoundingBox()
  const height = geo.boundingBox.max.z
  const clip = new T.Plane(new T.Vector3(0, 0, -1), 0)
  const baseOrder = 5 + index * 6
  const shell = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      color: tone,
      side: T.DoubleSide,
      roughness: 0.68,
      clippingPlanes: [clip],
      clipShadows: true,
    }),
  )
  shell.material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying float layerZ;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlayerZ=position.z;')
    s.fragmentShader =
      'varying float layerZ;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb*=.95+.05*cos(layerZ*15.7);',
      )
  }
  shell.castShadow = true
  shell.receiveShadow = true
  shell.renderOrder = baseOrder
  group.add(shell)
  // The two stencil passes leave the interior cut visible, including vents and pilots.
  const stencils = [T.BackSide, T.FrontSide].map((side, i) => {
    const op = i ? T.DecrementWrapStencilOp : T.IncrementWrapStencilOp
    const stencil = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({
        side,
        clippingPlanes: [clip],
        depthWrite: false,
        depthTest: false,
        colorWrite: false,
        stencilWrite: true,
        stencilFunc: T.AlwaysStencilFunc,
        stencilFail: op,
        stencilZFail: op,
        stencilZPass: op,
      }),
    )
    stencil.renderOrder = baseOrder + 1 + i
    group.add(stencil)
    return stencil
  })
  const cap = new T.Mesh(
    new T.PlaneGeometry(250, 220),
    new T.ShaderMaterial({
      uniforms: { tint: { value: new T.Color(tone) }, fill: { value: 1 } },
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: T.NotEqualStencilFunc,
      vertexShader:
        'varying vec2 xy;void main(){xy=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 xy;uniform vec3 tint;uniform float fill;
  void main(){
   vec2 cell=abs(fract(xy/4.)-.5);
   float wall=1.-smoothstep(.043,.082,min(cell.x,cell.y));
   float bead=.96+.04*cos((xy.x+xy.y)*12.);
   gl_FragColor=vec4(tint*mix(.35,1.05,wall)*bead,1.);
   if(fill<1. && xy.x>mix(-110.,110.,fill))discard;
   #include <colorspace_fragment>
  }`,
    }),
  )
  cap.renderOrder = baseOrder + 3
  cap.onAfterRender = (r) => r.clearStencil()
  group.add(cap)
  const initial = pathsAt(geo, Math.min(height * 0.1, 0.15))
  const border = new T.InstancedMesh(
    new T.BoxGeometry(1, 0.54, 0.22),
    new T.MeshStandardMaterial({ color: tone }),
    Math.max(1, initial.ordered.length),
  )
  border.frustumCulled = false
  const transform = new T.Object3D()
  initial.ordered.forEach(({ a, b, size }, i) => {
    transform.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, 0.12)
    transform.rotation.z = Math.atan2(b.y - a.y, b.x - a.x)
    transform.scale.x = size + 0.04
    transform.updateMatrix()
    border.setMatrixAt(i, transform.matrix)
  })
  group.add(border)
  let layer = -1,
    paths = initial
  return {
    height,
    initial,
    nozzle(z, fraction) {
      const s = Math.max(0.01, Math.min(height - 0.001, Math.floor(z / 0.8) * 0.8 + 0.01))
      if (layer !== s) {
        layer = s
        paths = pathsAt(geo, s)
      }
      return follow(paths.length ? paths : initial, fraction)
    },
    draw(z, trace) {
      border.visible = trace > 0 && z < Math.min(0.25, height)
      border.count =
        trace === 1
          ? initial.ordered.length
          : initial.ordered.filter((p) => p.start < initial.length * trace).length
      shell.visible = z > 0
      clip.constant = z
      cap.visible = z > 0 && z < height
      stencils.forEach((m) => (m.visible = cap.visible))
      cap.position.z = z + 0.004
    },
  }
}
