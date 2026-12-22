import React, { useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { group, add, tray } from './mill/machine.js'
import { finish, metalKit } from './mill/materials.js'
import { extrude } from './bend/develop.js'
import { press } from './bend/press.js'
export { prepareBend } from './bend/develop.js'

const { lerp, smoothstep } = T.MathUtils

// Soft studio strips and a darker contact band at the inside corner make
// the bend radius readable without drawing feature lines on the metal.
function inspectionFinish({ W, D, H }) {
  return new T.ShaderMaterial({
    uniforms: { extent: { value: new T.Vector3(W, D, H) } },
    vertexShader: `
      attribute vec3 sheetPosition;
      uniform vec3 extent;
      varying vec3 q;
      varying vec3 n;
      void main(){
        q=sheetPosition/extent;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 q;
      varying vec3 n;
      void main(){
        vec3 N=normalize(n);
        float key=max(0.,dot(N,normalize(vec3(-.24,.52,.86))));
        float softbox=pow(max(0.,dot(N,normalize(vec3(-.46,-.31,.81)))),9.);
        float edge=pow(max(0.,dot(N,normalize(vec3(-.31,.29,.92)))),38.);
        float band=.055*sin(q.z*3.9+q.x*3.3+q.y*.8);
        float ao=.14*exp(-8.*(.5-q.y+q.z));
        float light=.52+.24*key+.11*softbox+.18*edge+band-ao;
        gl_FragColor=vec4(vec3(.993,1.01,1.035)*light,1.);
      }`,
  })
}

// Sample both skins and the two side edges along a constant-length neutral
// arc. The straight flanges remain rigid and tangent to the arc as it bends.
function sheet(parent, part, data, scale) {
  const { W, t, radius, arc, final, wings } = data
  const flex = group(parent)
  flex.scale.setScalar(scale)
  const material = finish(0xbabcc1, 'brush', 0.38)
  const leaves = wings.map((w) => add(flex, extrude(w.line, w.holes, t), material))
  const count = 32
  const strip = new T.BufferGeometry()
  const points = new T.BufferAttribute(new Float32Array((count + 1) * 8 * 3), 3)
  const tri = []
  for (let j = 0; j < count; j++)
    for (let face = 0; face < 4; face++) {
      const i = j * 8 + face * 2
      tri.push(i, i + 8, i + 1, i + 1, i + 8, i + 9)
    }
  strip.setAttribute('position', points)
  strip.setIndex(tri)
  add(flex, strip, material).frustumCulled = false

  // Rigidly orient the original evaluated mesh for the final inspection.
  const folded = new T.BufferGeometry()
  folded.setAttribute('position', new T.Float32BufferAttribute(final, 3))
  folded.setAttribute('sheetPosition', new T.BufferAttribute(final, 3))
  folded.setIndex(Array.from(part.indices))
  folded.computeVertexNormals()
  const tangent = radius - (radius - t / 2) * Math.SQRT1_2
  const shift = data.D / 2 - tangent
  folded.rotateZ(-Math.PI / 2)
  folded.translate(-shift, 0, -tangent)
  folded.rotateY(Math.PI / 4)
  folded.scale(scale, scale, scale)
  const result = add(parent, folded, inspectionFinish(data))
  function bend(a, done) {
    result.visible = done
    flex.visible = !done
    if (done) return
    const r = a > 0 ? arc / (2 * a) : 0
    for (let i = 0; i <= count; i++) {
      const fraction = i / count - 0.5,
        angle = fraction * 2 * a
      const coords = (j, y, h) => {
        const x = a ? (r - h) * Math.sin(angle) : arc * fraction
        const z = a ? 2 * r * Math.sin(angle / 2) ** 2 + h * Math.cos(angle) : h
        points.setXYZ(i * 8 + j, x, y, z)
      }
      const y = W / 2,
        h = t / 2
      coords(0, -y, h)
      coords(1, y, h)
      coords(2, y, -h)
      coords(3, -y, -h)
      coords(4, -y, -h)
      coords(5, -y, h)
      coords(6, y, h)
      coords(7, y, -h)
    }
    points.needsUpdate = true
    strip.computeVertexNormals()
    for (const [i, leaf] of leaves.entries()) {
      const s = wings[i].s
      leaf.rotation.y = -s * a
      leaf.position.set(s * (a ? r * Math.sin(a) : arc / 2), 0, 2 * r * Math.sin(a / 2) ** 2)
    }
  }
  return { bend, tangent, shift }
}

function mount(host, part, data) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setClearColor(0x0a0a0a)
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab'
  canvas.setAttribute('aria-label', 'Press brake preview. Drag to orbit, right-drag to pan, scroll to zoom.')
  host.append(canvas)
  const scene = new T.Scene(),
    world = group(scene),
    stage = group(world),
    work = group(stage)
  const mat = metalKit()
  const scale = Math.min(118 / (data.D + data.H), 76 / data.W)
  const flatLength = data.blank.bounds[1][0] - data.blank.bounds[0][0]
  const laserScale = Math.min(
    195 / Math.max(flatLength, data.W),
    140 / Math.min(flatLength, data.W),
    12 / data.t,
  )
  const [W, D, H, t] = [data.W, data.D, data.H, data.t].map((n) => n * scale)
  const block = press(stage, mat, W, t, (data.radius - data.t) * scale)
  const metal = sheet(work, part, data, scale)
  const station = group(world)
  const shadow = tray(station, mat, W, D)
  const camera = new T.OrthographicCamera(-114, 114, 80, -80, 0.1, 1700)
  camera.up.set(0, 0, 1)
  camera.position.set(315, -450, 316)
  const controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.35
  controls.maxZoom = 8
  controls.zoomToCursor = true
  controls.update()
  const draw = () => renderer.render(scene, camera)
  controls.addEventListener('change', draw)
  let width = 1,
    height = 1,
    phase = 0
  function display(p, force = false) {
    if (!force && p >= 0.665 && p <= 0.935 && phase >= 0.665 && phase <= 0.935) return
    phase = p
    const bring = smoothstep(p, 0.4, 0.451)
    const lower = smoothstep(p, 0.435, 0.502)
    const a = (smoothstep(p, 0.502, 0.594) * Math.PI) / 4
    const retract = smoothstep(p, 0.598, 0.63)
    const remove = smoothstep(p, 0.624, 0.653)
    const turn = smoothstep(p, 0.626, 0.665)
    const move = smoothstep(p, 0.935, 0.979)
    const follow = smoothstep(p, 0.941, 0.996)
    const lift = smoothstep(p, 0.935, 0.951) - smoothstep(p, 0.966, 0.992)
    const r = a ? (data.arc * scale) / (2 * a) : 0
    const drop = block.opening * Math.tan(a) - (r + t / 2) * (1 / Math.cos(a) - 1)
    const entry = smoothstep(p, 0.32, 0.4)
    const angle = lerp(lerp(data.W > flatLength ? Math.PI / 2 : 0, 0.414 * bring, entry), Math.PI / 2, turn)
    stage.rotation.z = angle
    block.root.visible = bring > 0 && remove < 1
    block.root.position.y = 202 * (1 - bring + remove)
    block.head.position.z = t / 2 + (1 - lower + retract) * 74 - drop
    metal.bend(a, p >= 0.623)
    work.rotation.y = (-Math.PI / 4) * turn
    work.position.x = lerp(((D - H) / 2) * (1 - bring), metal.shift * scale, turn)
    work.position.z =
      lerp(-drop, metal.tangent * scale - H / 2, turn) + lift * 21 + 11 * Math.sin(Math.PI * turn)
    const trayX = lerp(lerp((297 * scale) / laserScale, 145, entry), 109, turn),
      trayY = lerp(26, 18, turn)
    station.position.set(trayX, trayY, lerp(-32, -H / 2 - 0.12, turn))
    shadow.opacity = 0.29 * smoothstep(p, 0.968, 0.992)
    stage.position.set(trayX * move, trayY * move, 0)
    world.position.set(-trayX * follow, -trayY * follow, 0)
    const aspect = width / height
    const laserSpan = (Math.max(347, 464 / aspect) * scale) / laserScale
    const span =
      lerp(laserSpan, lerp(Math.max(169, 238 / aspect), Math.max(145, 206 / aspect), bring - turn), entry) *
      (1 + 0.245 * follow + 0.12 * lift)
    const laserX = 0.5 - (width > 890 ? Math.min(213 / width, 0.166) : width > 660 ? 0.14 : 0)
    const cx = lerp(lerp(laserX, width > 890 ? 0.343 : width > 650 ? 0.384 : 0.5, entry), 0.49, follow)
    const cy = 0.461 + 0.021 * bring - 0.074 * turn + 0.044 * follow
    camera.left = (-span * aspect) / 2
    camera.right = -camera.left
    camera.top = span / 2
    camera.bottom = -camera.top
    camera.setViewOffset(width, height, width * (0.5 - cx), height * (0.5 - cy), width, height)
    draw()
  }
  function resize() {
    width = host.clientWidth || 1
    height = host.clientHeight || 1
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setSize(width, height, false)
    display(phase, true)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  return {
    display,
    dispose() {
      observer.disconnect()
      controls.dispose()
      const items = new Set(Object.values(mat))
      scene.traverse((node) => {
        if (node.material) items.add(node.material)
        if (node.geometry) items.add(node.geometry)
      })
      for (const item of items) item.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}

export default function BendScene({ part, prepared, progress }) {
  const host = useRef(),
    app = useRef()
  useLayoutEffect(() => {
    if (!prepared) return
    const current = mount(host.current, part, prepared)
    app.current = current
    return () => {
      current.dispose()
      app.current = null
    }
  }, [prepared, part.indices])
  useLayoutEffect(() => app.current?.display(progress), [progress, prepared, part.indices])
  return <div className="bend-scene" style={{ position: 'absolute', inset: 0 }} ref={host} />
}
