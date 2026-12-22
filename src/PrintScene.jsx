import { useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createPrinter } from './printer/machine.js'
import { printedBody, follow } from './printer/layers.js'
import { arrange } from './bed.js'

const { clamp, lerp, smoothstep } = T.MathUtils
const v = (...a) => new T.Vector3(...a)
function baseGeometry(p) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p.positions, 3))
  geo.setIndex(p.indices)
  if (p.normals?.length === p.positions.length)
    geo.setAttribute('normal', new T.Float32BufferAttribute(p.normals, 3))
  else geo.computeVertexNormals()
  return geo
}
function mat(world) {
  const root = new T.Group()
  root.position.set(233, -15, -25)
  world.add(root)
  const slab = (w, d, h, z, color) => {
    const obj = new T.Mesh(new T.BoxGeometry(w, d, h), new T.MeshStandardMaterial({ color }))
    obj.position.z = z
    obj.receiveShadow = true
    root.add(obj)
    return obj
  }
  const plank = slab(178, 145, 7, -4, 0xe7b979)
  const wood = document.createElement('canvas')
  wood.width = 512
  wood.height = 384
  const ctx = wood.getContext('2d')
  ctx.fillStyle = '#f6f1e6'
  ctx.fillRect(0, 0, 512, 384)
  for (let y = 0; y < 384; y++) {
    ctx.strokeStyle = 'rgba(100,60,20,' + (0.025 + 0.06 * (1 + Math.sin(y * 81))) + ')'
    ctx.beginPath()
    for (let x = 0; x < 520; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.025 + y * 0.02) * 1.75)
    ctx.stroke()
  }
  plank.material.map = new T.CanvasTexture(wood)
  slab(164, 131, 1, -0.5, 0x7c9187)
  const lines = []
  for (let x = -80; x <= 80; x += 16) lines.push(x, -64, 0.04, x, 64, 0.04)
  for (let y = -64; y <= 64; y += 16) lines.push(-80, y, 0.04, 80, y, 0.04)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  root.add(
    new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 })),
  )
  return root
}
function create(host, parts) {
  const renderer = new T.WebGLRenderer({ antialias: true, stencil: true })
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab'
  canvas.setAttribute('aria-label', 'Filament printing preview. Drag to orbit and scroll to zoom.')
  host.append(canvas)
  renderer.localClippingEnabled = true
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-200, 200, 200, -200, 1, 4000)
  scene.background = new T.Color(0x0a0a0a)
  camera.up.set(0, 0, 1)
  const light = new T.DirectionalLight(0xfff6eb, 2.05)
  light.position.set(25, -205, 530)
  light.castShadow = true
  Object.assign(light.shadow.camera, { left: -310, right: 365, bottom: -235, top: 235, near: 2, far: 1000 })
  light.shadow.mapSize.set(1536, 1536)
  light.shadow.normalBias = 0.22
  light.shadow.bias = -0.00018
  const rim = new T.DirectionalLight(0xf4f8ff, 1.2)
  rim.position.set(120, 130, 180)
  const sky = new T.HemisphereLight(0xf5f7ff, 0xafa99f, 1.85)
  sky.position.set(0, 0, 1)
  scene.add(light, sky, rim)
  const world = new T.Group()
  scene.add(world)
  const printer = createPrinter(T, world)
  const board = mat(world)
  const bounds = new T.Box3()
  for (const p of parts) for (const pt of p.bounds) bounds.expandByPoint(v(...pt))
  const center = bounds.getCenter(v()),
    ext = bounds.getSize(v())
  const finalScale = Math.min(134 / ext.x, 103 / ext.y, 120 / ext.z)
  // Use actual mesh coordinates, scaled only for the machine illustration.
  // The export system keeps the original project dimensions and poses.
  let side = Math.max(20, ...parts.map((p) => Math.max(...p.bounds[1].map((n, i) => n - p.bounds[0][i]))))
  let layout
  for (let attempts = 0; attempts < 10 && !layout; attempts++) {
    try {
      layout = arrange(parts, [Math.min(3000, side * 2.2), Math.min(3000, side * 1.8)])
    } catch {
      side *= 1.45
    }
  }
  if (!layout) layout = parts
  const min = [0, 1, 2].map((i) => Math.min(...layout.map((p) => p.bounds[0][i])))
  const max = [0, 1, 2].map((i) => Math.max(...layout.map((p) => p.bounds[1][i])))
  const scale = Math.min(184 / (max[0] - min[0]), 144 / (max[1] - min[1]), 85 / (max[2] - min[2]))
  const printGroup = new T.Group()
  world.add(printGroup)
  const assembly = [],
    bodies = []
  for (const [i, p] of parts.entries()) {
    const tone = /lid|cover/i.test(p.name) ? 0x656871 : i === 0 ? 0xd8dadd : p.color
    const finalGeo = baseGeometry(p)
      .translate(-center.x, -center.y, -bounds.min.z)
      .scale(finalScale, finalScale, finalScale)
    const object = new T.Mesh(finalGeo, new T.MeshStandardMaterial({ color: tone, roughness: 0.66 }))
    object.castShadow = object.receiveShadow = true
    board.add(object)
    assembly.push(object)
    const geo = baseGeometry(layout[i])
      .translate(-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -layout[i].bounds[0][2])
      .scale(scale, scale, scale)
    bodies.push(printedBody(printGroup, geo, tone, i))
  }
  const height = Math.max(...bodies.map((p) => p.height))
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = true
  controls.minZoom = 0.35
  controls.maxZoom = 5
  camera.position.set(580, -815, 570)
  controls.update()
  let width = 1,
    h = 1,
    progress = 0,
    manual = false
  const draw = () => renderer.render(scene, camera)
  controls.addEventListener('change', draw)
  controls.addEventListener('start', () => {
    manual = true
  })
  function display(t) {
    progress = t
    const zoom = smoothstep(t, 0.04, 0.16),
      finish = smoothstep(t, 0.885, 0.986)
    const trace = clamp((t - 0.115) / 0.207, 0, 1),
      build = clamp((t - 0.322) / 0.45, 0, 1)
    const z = height * build ** 1.8
    const cycle = t * 41
    const active = bodies.filter((b) => b.height >= z)
    let point
    bodies.forEach((body, i) => {
      const fraction = clamp(trace * bodies.length - i, 0, 1)
      body.draw(z > body.height ? body.height + 0.1 : z, fraction)
      if (t < 0.322 && i === Math.min(Math.floor(trace * bodies.length), bodies.length - 1))
        point = follow(body.initial, fraction)
    })
    if (t >= 0.322) {
      const f = cycle % 1
      point = active[Math.floor(cycle) % active.length]?.nozzle(z, f) ?? [0, 0]
    }
    const rise = smoothstep(t, 0.774, 0.87)
    const entry = smoothstep(t, 0.018, 0.115)
    const [x, y] = point || [0, 0]
    printer.update(
      lerp(lerp(36, x, entry), 60, rise),
      lerp(lerp(62, y, entry), 71, rise),
      Math.min(135, z + 0.35 + (1 - entry) * 18 + rise * 46),
      t,
    )
    if (printer.frame) printer.frame.visible = zoom < 0.5
    const transfer = smoothstep(t, 0.89, 0.958)
    printer.machine.visible = t < 0.965
    printGroup.visible = t < 0.947
    printGroup.position.set(0, 0, 0.05 + transfer * 8)
    assembly.forEach((obj, i) => {
      obj.visible = t >= 0.947
      obj.position.z = (1 - smoothstep(t, 0.947 + (i * 0.015) / parts.length, 0.997)) * (i ? 35 : 6)
    })
    if (!manual) {
      const aspect = width / h
      const span = lerp(
        lerp(Math.max(416, 608 / aspect), Math.max(202, 331 / aspect), zoom),
        Math.max(254, 332 / aspect),
        finish,
      )
      const shift = (width > 875 ? Math.min(208, width * 0.17) : 0) * (1 - finish)
      camera.left = (-span * aspect) / 2
      camera.right = -camera.left
      camera.top = span / 2
      camera.bottom = -span / 2
      camera.setViewOffset(width, h, shift, h * (0.045 - 0.045 * finish), width, h)
      const f = v(0, 0, lerp(60, 5, zoom)).lerp(board.position, finish)
      f.z += finish * 15
      camera.position.copy(f).add(v(580, -815, 570))
      controls.target.copy(f)
      camera.lookAt(f)
    }
    draw()
  }
  const resize = () => {
    width = Math.max(1, host.clientWidth)
    h = Math.max(1, host.clientHeight)
    renderer.setPixelRatio(Math.min(1.6, devicePixelRatio))
    renderer.setSize(width, h, false)
    manual = false
    display(progress)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  return {
    display,
    dispose() {
      observer.disconnect()
      controls.dispose()
      scene.traverse((obj) => {
        obj.material?.map?.dispose()
        obj.geometry?.dispose()
        obj.material?.dispose()
        if (obj.isInstancedMesh) obj.dispose()
      })
      printer.dispose?.()
      renderer.dispose()
      canvas.remove()
    },
  }
}
export default function PrintScene({ parts, progress }) {
  const node = useRef(),
    scene = useRef()
  useLayoutEffect(() => {
    const current = create(node.current, parts)
    scene.current = current
    return () => {
      current.dispose()
      scene.current = null
    }
  }, [parts])
  useLayoutEffect(() => scene.current?.display(progress), [parts, progress])
  return <div ref={node} className="print-scene" style={{ position: 'absolute', inset: 0 }} />
}
