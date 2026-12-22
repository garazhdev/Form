import * as T from 'three'
import { pathsAt } from '../printer/layers.js'

const { lerp, clamp } = T.MathUtils
export function flatten(part) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(part.positions, 3))
  geo.setIndex(Array.from(part.indices))
  if (part.normals?.length === part.positions.length)
    geo.setAttribute('normal', new T.Float32BufferAttribute(part.normals, 3))
  else geo.computeVertexNormals()
  geo.center()
  const size = () => {
    geo.computeBoundingBox()
    return geo.boundingBox.getSize(new T.Vector3())
  }
  const { x, y, z } = size()
  if (Math.min(x, y, z) === y) geo.rotateX(Math.PI / 2)
  else if (Math.min(x, y, z) === x) geo.rotateY(-Math.PI / 2)
  if (size().y > size().x) geo.rotateZ(Math.PI / 2)
  const dims = size(),
    scale = Math.min(195 / dims.x, 140 / dims.y, 12 / dims.z)
  geo.scale(scale, scale, scale)
  return { geo, dims: size() }
}

function sheet(root, paths, { x: w, y: d, z: h }, finish, metal) {
  const a = w / 2 + 10,
    b = d / 2 + 9
  const stock = new T.Shape(
    [
      [-a, -b],
      [a, -b],
      [a, b],
      [-a, b],
    ].map((v) => new T.Vector2(...v)),
  )
  const plugs = []
  function add(shape) {
    const body = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }), finish)
    root.add(body)
    return body
  }
  // Let small cutouts fall clear. Large plywood cutouts stay in place
  // until the user lifts the part. Use the complete contours for the kerf.
  let until = 0
  for (const path of paths.slice(0, -1)) {
    until += path.list.length
    if (
      path.list[0].a.key !== path.end ||
      path.list.length < 3 ||
      Math.abs(path.area) > w * d * (metal ? 0.23 : 0.025) ||
      plugs.length >= 64
    )
      continue
    const points = path.list.map(({ a }) => new T.Vector2(a.x, a.y))
    stock.holes.push(new T.Path(points))
    plugs.push({ obj: add(new T.Shape(points)), until })
  }
  add(stock)
  return (count) => {
    for (const { obj, until } of plugs) obj.visible = count < until
  }
}

export function tracks(root, geo, dims, finish, metal) {
  const height = dims.z
  // Cross the solid away from the vertices of top and bottom surfaces. Sorting
  // by ascending enclosed area puts nested holes before their parent outline.
  const { ordered } = pathsAt(geo, height * 0.00031)
  const paths = []
  for (const seg of ordered) {
    const { a, b } = seg
    if (a.key !== paths.at(-1)?.end) paths.push({ list: [], area: 0 })
    const path = paths.at(-1)
    path.list.push(seg)
    path.end = b.key
    path.area += a.x * b.y - b.x * a.y
  }
  const sorted = paths.sort((a, b) => Math.abs(a.area) - Math.abs(b.area)).flatMap((p) => p.list)
  const reveal = sheet(root, paths, dims, finish, metal)
  const timeline = [],
    home = { x: -90, y: 74 }
  let last = home,
    total = 0
  function append(a, b, draw, index) {
    const size = Math.hypot(b.x - a.x, b.y - a.y) * (draw ? 1 : 0.19)
    if (size === 0) return
    timeline.push({ a, b, draw, index, size, start: total })
    total += size
  }
  const material = new T.MeshBasicMaterial({ color: metal ? 0x232325 : 0x331907 })
  const edge = new T.BoxGeometry(1, 0.81, 0.08)
  const strokes = new T.InstancedMesh(edge, material, Math.max(1, sorted.length))
  strokes.frustumCulled = false
  const tail = new T.Mesh(edge, material)
  root.add(strokes, tail)
  function place(m, a, b, t) {
    const length = Math.hypot(b.x - a.x, b.y - a.y) * t
    m.position.set(lerp(a.x, b.x, t / 2), lerp(a.y, b.y, t / 2), height + 0.083)
    m.rotation.z = Math.atan2(b.y - a.y, b.x - a.x)
    m.scale.x = length + 0.23
    m.updateMatrix()
  }
  for (const [i, { a, b }] of sorted.entries()) {
    if (last.key !== a.key) append(last, a, false, i)
    append(a, b, true, i)
    place(tail, a, b, 1)
    strokes.setMatrixAt(i, tail.matrix)
    last = b
  }
  append(last, home, false, sorted.length)
  return (pct) => {
    const position = total * clamp(pct, 0, 1)
    const seg = timeline.find((s) => s.start + s.size >= position) ?? timeline.at(-1)
    if (!seg) {
      tail.visible = false
      strokes.count = 0
      return [home.x, home.y, false]
    }
    const { a, b, draw, index, size, start } = seg
    const t = clamp((position - start) / size, 0, 1)
    reveal(index)
    strokes.count = index
    tail.visible = draw
    if (draw) place(tail, a, b, t)
    return [lerp(a.x, b.x, t), lerp(a.y, b.y, t), draw]
  }
}

// Matching local coordinates keep the grain registered as the cutout is lifted.
export function plywood(shade) {
  return new T.ShaderMaterial({
    uniforms: { tone: { value: shade } },
    vertexShader: `varying vec3 pos;varying vec3 n;varying float face;
      void main(){pos=position;n=normalMatrix*normal;face=abs(normal.z);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 pos;varying vec3 n;varying float face;uniform float tone;
      float random(vec2 p){return fract(sin(dot(p,vec2(13.1,73.7)))*14375.1);}
      float noise(vec2 xy){
        vec2 a=floor(xy);vec2 b=smoothstep(0.,1.,fract(xy));
        return mix(mix(random(a),random(a+vec2(1,0)),b.x),mix(random(a+vec2(0,1)),random(a+vec2(1,1)),b.x),b.y)-.5;
      }
      void main(){
        vec2 p=vec2(pos.x,pos.y+pos.z*.01);
        p.y+=noise(p*.012)*2.;
        float fiber=.072*noise(p*vec2(.014,.18))+.051*noise(p*vec2(.036,2.65))+.021*noise(p*vec2(.17,8.57));
        vec3 N=normalize(n);
        float brightness=.73+.30*max(0.,dot(N,normalize(vec3(-.35,.88,.58))))+.08*N.z;
        vec3 tint=mix(vec3(.36,.22,.125)+.029*sin(pos.z*7.),vec3(.92,.79,.61)+fiber,smoothstep(.22,.82,face));
        gl_FragColor=vec4(tint*brightness*tone,1.);
      }`,
  })
}
