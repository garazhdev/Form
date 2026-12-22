import * as T from 'three'
import { flatten } from '../../laser/paths.js'
import { pathsAt } from '../../printer/layers.js'
import { box, add } from '../../mill/machine.js'

export function timber(seed = 0, shade = 1) {
  return new T.ShaderMaterial({
    uniforms: {
      seed: { value: seed },
      shade: { value: shade },
      slice: { value: new T.Vector2(-1000, 1000) },
      axis: { value: 0 },
      cut: { value: new T.Vector3() },
      shadow: { value: new T.Vector4() },
      base: { value: 0 },
    },
    vertexShader: `
      varying vec3 v;
      varying vec3 n;
      varying float endgrain;
      void main(){
        v=position;
        n=normalMatrix*normal;
        endgrain=abs(normal.x);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 v;
      varying vec3 n;
      varying float endgrain;
      uniform float shade,seed,axis;
      uniform vec2 slice;
      uniform vec3 cut;
      uniform vec4 shadow;
      uniform float base;
      float rnd(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.11113,.1031,.129));
        q+=dot(q,q.yzx+23.3);return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
        return mix(mix(rnd(a),rnd(a+vec2(1,0)),b.x),mix(rnd(a+vec2(0,1)),rnd(a+1.),b.x),b.y);
      }
      void main(){
        float s=mix(v.y,v.z,axis);
        if(s<slice.x||s>slice.y)discard;
        if(cut.z>0. && mod((atan(v.y,v.x)-cut.x)*cut.y+6.283185,6.283185)<cut.z)discard;
        vec2 p=vec2(v.x*.036,v.y*.188+v.z*.148+seed);
        float swirl=noise(p*vec2(.54,.49))+.23*sin(.064*v.x+.3*seed);
        p.y+=swirl*1.1;
        float ring=length(vec2(v.y*.32,v.z*.83+seed+4.))+swirl;
        float growth=.26+.37*noise(p*vec2(.62,1.4))+.15*noise(p*vec2(2.1,11.))+.06*noise(p*vec2(3.,23.));
        growth=mix(growth,.42+.103*sin(ring*5.)+.1*noise(v.yz*2.),endgrain);
        float tight=.023*pow(abs(cos(p.y*3.7+noise(p))),12.);
        vec3 tint=mix(vec3(.64,.43,.22),vec3(.97,.826,.579),growth)-tight;
        vec3 N=normalize(n);
        float light=.68+.33*max(0.,dot(normalize(vec3(-.43,.64,.82)),N))+.095*N.z;
        if(base>0.)tint=vec3(.675,.598,.509)+.06*(noise(v.xy*.97)-.5);
        float occlusion=(1.-smoothstep(0.,max(.1,shadow.z),distance(v.xy,shadow.xy)))*shadow.w;
        gl_FragColor=vec4(tint*light*shade*(1.-occlusion),1.);
      }`,
  })
}

function contours(geo, z) {
  const loops = []
  for (const edge of pathsAt(geo, z).ordered) {
    const { a, b } = edge
    if (loops.at(-1)?.last !== a.key) loops.push({ path: [], area: 0, first: a.key })
    const loop = loops.at(-1)
    loop.path.push(new T.Vector2(a.x, a.y))
    loop.area += a.x * b.y - b.x * a.y
    loop.last = b.key
  }
  return loops
    .filter((l) => l.first === l.last && l.path.length > 2)
    .sort((a, b) => Math.abs(b.area) - Math.abs(a.area))
}

function bore(loop) {
  const bounds = new T.Box2().setFromPoints(loop.path)
  const c = bounds.getCenter(new T.Vector2()),
    d = bounds.getSize(new T.Vector2())
  const radius = (d.x + d.y) / 4
  if (radius < 0.02 || Math.abs(d.x - d.y) > radius * 0.25 || Math.abs(loop.area) < radius * radius * 5.4)
    return null
  return { x: c.x, y: c.y, radius, points: loop.path }
}

export function board(part) {
  const { geo, dims } = flatten(part)
  const scale = Math.min(202 / dims.x, 148 / dims.y, 29 / dims.z)
  geo.scale(scale, scale, scale)
  const [w, d, h] = dims.multiplyScalar(scale).toArray()
  const [length, depth, thickness] = part.bounds[1].map((n, i) => n - part.bounds[0][i]).sort((a, b) => b - a)
  let side = contours(geo, h * 0.46)
  const reverse = contours(geo, -h * 0.46)
  if (reverse.length > side.length) {
    geo.rotateX(Math.PI)
    side = contours(geo, h * 0.46)
  }
  const holes = side
    .slice(1)
    .map(bore)
    .filter(Boolean)
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .slice(0, 40)
  const outer = contours(geo, h * 0.001)[0]?.path ?? [
    new T.Vector2(-w / 2, -d / 2),
    new T.Vector2(w / 2, -d / 2),
    new T.Vector2(w / 2, d / 2),
    new T.Vector2(-w / 2, d / 2),
  ]
  const segments = [],
    points = outer.concat(outer[0])
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    const size = a.distanceTo(b)
    if (!size) continue
    segments.push({ a, b, start: total, size, angle: Math.atan2(b.y - a.y, b.x - a.x) })
    total += size
  }
  function outline(f) {
    const dist = total * T.MathUtils.clamp(f, 0, 1)
    let lo = 0,
      hi = segments.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (segments[mid].start + segments[mid].size < dist) lo = mid + 1
      else hi = mid
    }
    const { a, b, start, size, angle } = segments[lo]
    const { x, y } = a.clone().lerp(b, (dist - start) / size)
    return { x, y, angle }
  }
  return { geo, w, d, h, length, depth, thickness, holes, outline, outer }
}

export function bench(parent, m, { w, d, h }, saw = false) {
  const x = saw ? -12 : 0,
    ww = w + (saw ? 77 : 32),
    dd = d + (saw ? 43 : 33),
    z = -h / 2 - 0.18
  const surface = timber()
  surface.uniforms.base.value = 1
  const panel = box(parent, surface, ww, dd, 3, x, 0, z - 1.5, 0.26)
  panel.receiveShadow = true
  if (!saw) return
  box(parent, m.iron, ww + 2, dd + 2, 4, x, 0, z - 4.9, 0.45)
  for (const sign of [-1, 1]) {
    box(parent, m.steel, ww + 1, 1.1, 5, x, sign * (dd / 2 + 0.42), z - 2.57, 0.1)
    box(parent, m.steel, 1.1, dd, 5, x + sign * (ww / 2 + 0.42), 0, z - 2.57, 0.1)
  }
  const count = Math.floor(ww / 13)
  const holes = new T.InstancedMesh(
    new T.CircleGeometry(1.09, 20),
    new T.MeshBasicMaterial({ color: 0x221e1c }),
    2 * (count + 1),
  )
  for (let i = 0; i <= count; i++)
    for (let k = 0; k < 2; k++)
      holes.setMatrixAt(
        i * 2 + k,
        new T.Matrix4().makeTranslation(x + (i / count - 0.5) * (ww - 15), (k - 0.5) * (dd - 17), z + 0.02),
      )
  parent.add(holes)
}

export function debris(parent, { w, d, h }, pose, op) {
  const count = 480
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(0.62, 1.85, 0.23),
    new T.MeshMatcapMaterial({ color: 0xffdda1 }),
    count,
  )
  mesh.frustumCulled = false
  parent.add(mesh)
  const dummy = new T.Object3D()
  const random = (i) => T.MathUtils.euclideanModulo(Math.sin(i * 673.14) * 5624.62, 1)
  const flecks = []
  for (let i = 0; i < count; i++) {
    const t = i / count,
      p = pose(t)
    if (!p.active) continue
    const angle = Math.PI * 2 * random(i + 572),
      v = 23 + random(i + 21) * 60
    flecks.push({
      t,
      p,
      x: Math.cos(angle) * v,
      y: Math.sin(angle) * v,
      z: random(i + 7) * 76 + 22,
      scale: (op === 'saw' ? 0.55 : 1) * (0.33 + random(i + 771) * 1.12),
    })
  }
  return (t) => {
    let idx = 0
    for (const f of flecks) {
      if (t < f.t) break
      const age = (t - f.t) * 4.3
      const a = Math.min(age, (f.z + Math.sqrt(f.z * f.z + 4 * 151 * (h + 0.2))) / 302)
      const x = f.p.x + a * f.x,
        y = f.p.y + a * f.y,
        z = h / 2 + 0.3 + a * (f.z - 151 * a)
      if (
        z < 0 &&
        (Math.abs(x) > w / 2 + 15 || Math.abs(y) > d / 2 + 15 || (Math.abs(x) < w / 2 && Math.abs(y) < d / 2))
      )
        continue
      dummy.position.set(x, y, z)
      dummy.rotation.set(z < 0 ? 0 : a * f.x, z < 0 ? 0 : a * f.y, a * f.z)
      dummy.scale.setScalar(f.scale)
      dummy.updateMatrix()
      mesh.setMatrixAt(idx++, dummy.matrix)
    }
    mesh.count = idx
    mesh.instanceMatrix.needsUpdate = true
  }
}
