import * as T from 'three'
import { texture, random, mesh, mat } from './room-kit.js'

export function woodMaterial(color, axis = 'X') {
  const material = mat(color, { roughness: 0.56 })
  const along = axis === 'Z' ? 'vec2(q.z,q.y+q.x)' : axis === 'Y' ? 'vec2(q.y,q.x+q.z)' : 'vec2(q.x,q.y+q.z)'
  material.customProgramCacheKey = () => 'bench-wood-' + axis
  material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 lumber;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nlumber=(modelMatrix*vec4(transformed,1.)).xyz;',
      )
    s.fragmentShader =
      `varying vec3 lumber;
    float grainHash(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.1357,.1731,.1543));q+=dot(q,q.yzx+31.13);
      return fract((q.x+q.y)*q.z);
    }
    float grainNoise(vec2 p){
      vec2 f=fract(p),c=floor(p);f=f*f*(3.-2.*f);
      return mix(mix(grainHash(c),grainHash(c+vec2(1,0)),f.x),mix(grainHash(c+vec2(0,1)),grainHash(c+1.),f.x),f.y)-.5;
    }\n` +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec3 q=lumber;
      vec2 p=${along};
      p.y+=sin(p.x*.009)*1.8+grainNoise(p*.016)*3.;
      float ring=pow(.5+.5*sin(p.y*1.4+grainNoise(p*vec2(.012,.07))*3.),5.);
      float v=.22*grainNoise(p*vec2(.009,.10))+.18*grainNoise(p*vec2(.03,.54))-.115*ring;
      diffuseColor.rgb*=1.+v;
   `,
      )
  }
  return material
}

// Tile two perpendicular strips along a diagonal lattice. Each board has its
// own knots that bend the growth rings and a narrow beveled edge.
let cachedFloor
function floorMap() {
  if (cachedFloor) return cachedFloor.clone()
  const rand = random(9817),
    w = 154,
    d = w * 6
  const samples = Float32Array.from({ length: 2048 }, () => rand() - 0.5)
  function noise(x) {
    const j = Math.floor(x),
      a = x - j
    return samples[j & 2047] * (1 - a) + samples[(j + 1) & 2047] * a
  }
  const boards = Array.from({ length: 13 }, () => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = d
    const ctx = c.getContext('2d'),
      img = ctx.createImageData(w, d),
      data = img.data
    const offset = rand() * 300,
      light = rand() * 29 - 14
    const knots = Array.from({ length: 2 + Math.floor(rand() * 4) }, () => [
      rand() * w,
      rand() * d,
      rand() * 9 + 4,
    ])
    for (let y = 0; y < d; y++) {
      const bend = 3 * noise(y * 0.013 + offset) + 6 * Math.sin(y * 0.009 + offset)
      for (let x = 0; x < w; x++) {
        let u = x + bend + offset,
          mark = 0
        for (const [kx, ky, r] of knots) {
          const dx = (x - kx) / r,
            dy = (y - ky) / r
          const dist = dx * dx + dy * dy * 0.27
          if (dist > 29) continue
          const a = 1 / (1 + dist)
          u -= dx * 36 * a
          mark += a * 17 - 90 * Math.max(0, 1 - dist * 1.3) - 14 * Math.cos(9 * dist) * a
        }
        const ring = (0.5 + 0.5 * Math.sin(1.47 * u + noise(u * 0.17) * 2.7 + y * 0.007)) ** 5
        const edge = x === 0 || y === 0 ? -73 : x === 1 || y === 1 ? 14 : 0
        const tone =
          light +
          mark +
          25 * noise(u * 0.09) +
          23 * noise(u * 0.77) +
          13 * noise(y * 0.006 + offset) +
          22 * (rand() - 0.5) -
          37 * ring +
          edge
        const i = (y * w + x) * 4
        data[i] = 182 + tone
        data[i + 1] = 144 + tone
        data[i + 2] = 97 + tone
        data[i + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
    return c
  })
  const pick = (x, y, n) => boards[(((x + 12) % 12) * 5 + ((y + 12) % 12) * 11 + n) % boards.length]
  cachedFloor = texture(2 * d, 2 * d, (ctx) => {
    for (let x = -6; x < 12; x++)
      for (let y = -6; y < 12; y++) {
        if ((x - y) % 12) continue
        ctx.drawImage(pick(x, y, 0), x * w, y * w)
        ctx.save()
        ctx.translate((x + 1) * w, (y + 1) * w)
        ctx.rotate(-Math.PI / 2)
        ctx.drawImage(pick(x, y, 7), 0, 0)
        ctx.restore()
      }
  })
  return cachedFloor.clone()
}
export function parquet(parent) {
  const map = floorMap()
  map.repeat.set(6, 6)
  const floor = mesh(
    parent,
    new T.PlaneGeometry(8640, 8640),
    mat(0xffffff, { map, bumpMap: map, bumpScale: 1.25, roughness: 0.71 }),
  )
  floor.castShadow = false
}
