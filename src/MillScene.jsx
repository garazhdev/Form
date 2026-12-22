import React, { useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { metalKit } from './mill/materials.js'
import { group, fixture, tray, spindle } from './mill/machine.js'
import { stock, ease } from './mill/stock.js'

// Deterministic swarf lets the playhead seek backward as well as forward.
function swarf(machine, work) {
  const count = 890
  const chip = new T.TorusGeometry(0.52, 0.23, 4, 6, 2.12)
  chip.scale(1, 1, 1.7)
  const chips = new T.InstancedMesh(chip, new T.MeshMatcapMaterial({ color: 0xf2f5fb }), count)
  chips.frustumCulled = false
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage)
  machine.add(chips)
  const obj = new T.Object3D()
  let seed = 16421
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const records = []
  for (let i = 0; i < count; i++) {
    const start = (0.86 * i) / count,
      p = work.pose(start)
    if (!p.cut) continue
    const a = random() * Math.PI * 2,
      speed = 36 + random() * 79
    const dir = new T.Vector3(Math.cos(a), Math.sin(a), 0)
    const origin = new T.Vector3(p.x, p.y, work.H / 2 + 1).addScaledVector(dir, p.tool || 15)
    const velocity = dir.multiplyScalar(speed)
    velocity.z = 47 + random() * 47
    records.push({ start, origin, velocity, size: 0.75 + random() * 0.97, spin: random() * 24 + 5 })
  }
  const { W, D, H } = work
  return (t) => {
    let i = 0
    for (const { start, origin, velocity, size, spin } of records) {
      const s = (t - start) * 17
      if (s < 0) break
      const dt = Math.min(s, 0.78)
      obj.position.copy(origin).addScaledVector(velocity, dt)
      obj.position.z -= 224 * dt * dt
      const { x, y } = obj.position
      if (Math.abs(x) > 112 || Math.abs(y) > D / 2 + 28) continue
      let floor = -H / 2 - 22.5
      if (Math.abs(x) < W * 0.4) floor = -H / 2 + (Math.abs(y) > D / 2 + 21 ? -9 : 1)
      const landed = obj.position.z < floor
      if (landed && Math.abs(x) < W / 2 + 1 && Math.abs(y) < D / 2 + 1) continue
      if (landed) obj.position.z = floor
      obj.scale.set(size, size, size * 1.5)
      obj.rotation.set(landed ? 0.3 : s * spin, landed ? 0.9 : s * 18, dt * spin)
      obj.updateMatrix()
      chips.setMatrixAt(i++, obj.matrix)
    }
    chips.count = i
    chips.instanceMatrix.needsUpdate = true
  }
}

function mount(host, part) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.setClearColor(0x0b0b0b)
  const canvas = renderer.domElement
  Object.assign(canvas.style, {
    display: 'block',
    width: '100%',
    height: '100%',
    touchAction: 'none',
    cursor: 'grab',
  })
  canvas.setAttribute('aria-label', 'Machining preview. Drag to orbit, right-drag to pan, scroll to zoom.')
  host.append(canvas)
  const scene = new T.Scene(),
    world = group(scene),
    machine = group(world)
  const mat = metalKit(),
    work = stock(world, mat, part)
  const { W, D, H, holder } = work
  const station = group(world, 270, 22, -H / 2)
  const shadow = tray(station, mat, W, D)
  const tool = spindle(machine, mat)
  fixture(machine, mat, W, D, H)
  const chips = swarf(machine, work)
  const camera = new T.OrthographicCamera(-120, 120, 85, -85, 0.1, 1700)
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
  function display(progress) {
    phase = progress
    const p = work.pose(progress)
    work.update(progress, p)
    const release = ease((progress - 0.86) / 0.035)
    const carry = ease((progress - 0.88) / 0.08)
    const settle = ease((progress - 0.94) / 0.037)
    tool.head.position.set(p.x, p.y, p.z + release * 68)
    tool.chuck.rotation.z = -progress * 17 * 32
    tool.face.visible = !p.tool
    tool.bit.visible = !!p.tool
    tool.bit.scale.set(p.tool || 1, p.tool || 1, 1)
    holder.position.set(station.position.x * carry, station.position.y * carry, 20 * (release - settle))
    shadow.opacity = settle * 0.29
    chips(progress)
    const follow = ease((progress - 0.874) / 0.1)
    machine.position.x = -158 * ease((progress - 0.898) / 0.076)
    machine.visible = follow < 0.999
    world.position.set(-station.position.x * follow, -station.position.y * follow, 0)
    const aspect = width / height
    const sidePanel = width > 900 ? 0.342 : width > 650 ? 0.38 : 0.5
    const span = Math.max(168, 247 / aspect) * (1 + 0.51 * follow)
    const cx = width * (sidePanel + (0.49 - sidePanel) * follow)
    const turnover = ease((progress - 0.622) / 0.03) - ease((progress - 0.656) / 0.032)
    const cy = height * (0.46 + follow * 0.052 + turnover * 0.077)
    camera.left = (-span * aspect) / 2
    camera.right = -camera.left
    camera.top = span / 2
    camera.bottom = -camera.top
    camera.setViewOffset(width, height, width / 2 - cx, height / 2 - cy, width, height)
    draw()
  }
  function resize() {
    width = Math.max(1, host.clientWidth)
    height = Math.max(1, host.clientHeight)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setSize(width, height, false)
    display(phase)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  return {
    display,
    dispose() {
      observer.disconnect()
      controls.dispose()
      const geo = new Set(),
        materials = new Set(Object.values(mat))
      scene.traverse((node) => {
        if (node.geometry) geo.add(node.geometry)
        if (node.material) materials.add(node.material)
        if (node.isInstancedMesh) node.dispose()
      })
      for (const item of [...geo, ...materials]) item.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}

export default function MillScene({ part, progress = 0 }) {
  const host = useRef(),
    app = useRef()
  useLayoutEffect(() => {
    const current = mount(host.current, part)
    app.current = current
    return () => {
      current.dispose()
      app.current = null
    }
  }, [part.positions, part.indices])
  useLayoutEffect(() => app.current?.display(progress), [progress, part.positions, part.indices])
  return (
    <div
      ref={host}
      className="mill-scene"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#0b0b0b' }}
    />
  )
}
