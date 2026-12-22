import * as T from 'three'

// A radial envelope of the evaluated triangles drives the illustrative
// cutting pass. All dimensions here are display coordinates except diameter.
export function profile(part) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(part.positions, 3))
  geo.setIndex(Array.from(part.indices))
  if (part.normals?.length === part.positions.length)
    geo.setAttribute('normal', new T.Float32BufferAttribute(part.normals, 3))
  else geo.computeVertexNormals()
  // The mesh may not sample the two axial extrema at opposite azimuths.
  // Use the model bounds so those missing samples cannot shift the ruler.
  const [lo, hi] = part.bounds
  geo.translate(...lo.map((v, i) => -(hi[i] + v) / 2))
  const p = geo.attributes.position
  const height = hi[2] - lo[2]
  let radius = 0,
    min = Infinity
  const rad = []
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getY(i))
    rad.push(r)
    radius = Math.max(radius, r)
    min = Math.min(min, r)
  }
  const diameter = Math.max(hi[0] - lo[0], hi[1] - lo[1])
  const scale = Math.min(58 / diameter, 64 / height),
    R = (diameter * scale) / 2,
    H = height * scale
  const envelope = new Float32Array(401)
  const ix = part.indices
  let capped = false
  for (let j = 0; j < ix.length; j += 3) {
    let positive = true,
      negative = true
    for (let k = 0; k < 3; k++) {
      const a = ix[j + k],
        b = ix[j + ((k + 1) % 3)]
      const cross = p.getX(a) * p.getY(b) - p.getX(b) * p.getY(a)
      positive &&= cross >= -1e-7
      negative &&= cross <= 1e-7
      const lo = (p.getZ(a) / height + 0.5) * 400,
        hi = (p.getZ(b) / height + 0.5) * 400
      if (hi - lo < 1e-6 || Math.abs(cross) > radius * radius * 0.001) continue
      for (let n = Math.ceil(lo); n <= Math.floor(hi); n++) {
        const r = T.MathUtils.lerp(rad[a], rad[b], (n - lo) / (hi - lo))
        envelope[n] = Math.max(envelope[n], r * scale)
      }
    }
    if (positive || negative) capped = true
  }
  const bore = !capped && min < radius * 0.9 ? min * scale : 0
  const marks = [R]
  for (let i = 3; i < 400; i++) {
    const r = envelope[i]
    if (r > R * 0.07 && Math.abs(r - envelope[i - 3]) < 0.025 && !marks.some((v) => Math.abs(v - r) < 1.25))
      marks.push(r)
  }
  if (bore) marks.push(bore)
  geo.scale(scale, scale, scale)
  return {
    geo,
    R,
    H,
    bore,
    marks: marks.slice(0, 6),
    diameter,
    at: (f) => envelope[T.MathUtils.clamp(Math.round(f * 400), 0, 400)] || R,
  }
}

export function brass(raw = false) {
  return new T.ShaderMaterial({
    uniforms: { dull: { value: raw ? 1 : 0 }, polish: { value: 0 } },
    vertexShader: `
      varying vec3 n;
      varying vec3 v;
      varying float cap;
      void main(){
        n=normalMatrix*normal;v=position;cap=abs(normal.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 n;
      varying vec3 v;
      varying float cap;
      uniform float dull;
      uniform float polish;
      void main(){
        vec3 N=normalize(n);
        float angle=N.x+.69*N.y;
        float band=sin(12.*angle+1.)*.06+sin(19.*angle+.6)*.026;
        float strip=pow(max(0.,cos(angle*6.7+.9)),4.);
        float edge=pow(1.-abs(N.z),2.);
        vec3 gold=vec3(.61,.46,.15)+vec3(.135,.12,.063)*N.y;
        gold+=band+vec3(.27,.237,.13)*strip+vec3(.28,.29,.34)*edge;
        float grain=.009*sin(11.*v.z)+.012*cos(2.7*v.z)+.008*cos(v.z*25.);
        vec3 face=vec3(.87,.736,.402)*(.765+.25*N.y+.055*N.z);
        face+=.012*sin(length(v.xy)*6.5)*(1.-polish);
        gold=mix(gold+grain*(1.-polish),face,smoothstep(.72,.98,cap));
        vec3 blank=vec3(.58,.47,.285)*(.91+.16*N.y+band)+.009*sin(v.z*8.1);
        gl_FragColor=vec4(mix(gold,blank,dull),1.);
      }`,
  })
}
